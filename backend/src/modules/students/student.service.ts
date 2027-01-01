import { HttpStatus, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { MongoServerError, ObjectId, type ClientSession } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { IstCalendar } from '../../core/clock/ist-calendar';
import { AppError } from '../../core/errors/app-error';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { ContentRepository } from '../content/content.repository';
import { POLICY_TYPES, type ContentPolicyType } from '../content/content.service';
import { IdentityService } from '../identity/identity.service';
import type { VerifiedIdentity } from '../identity/verified-identity';
import { StudentRepository } from './student.repository';
import type { StudentAccount, StudentGender, StudentStatus } from './student.types';

const REQUIRED_POLICY_TYPES = ['terms', 'privacy', 'refund', 'health_disclaimer'] as const;
const GENDERS = ['female', 'male', 'other'] as const;

type AcceptedPolicy = { type: string; version: number };
type RegistrationInput = {
  idToken: string;
  deviceId: string;
  deviceName?: string;
  fullName: string;
  email: string;
  dateOfBirth: string;
  gender: string;
  acceptedPolicies: AcceptedPolicy[];
  parentalConsent?: { version: number; accepted: boolean };
};
type ProfileInput = Partial<Pick<RegistrationInput, 'fullName' | 'email' | 'dateOfBirth' | 'gender'>> & {
  parentalConsent?: { version: number; accepted: boolean };
};

function cleanText(value: string): string {
  return [...value]
    .filter((character) => {
      const code = character.charCodeAt(0);
      return !(code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127);
    })
    .join('');
}

function tokenHash(token: string) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function sessionToken() {
  return randomBytes(32).toString('base64url');
}

function duplicate(error: unknown): never {
  if (error instanceof MongoServerError && error.code === 11000)
    throw new AppError('STUDENT_ALREADY_REGISTERED', 'Student is already registered', HttpStatus.CONFLICT);
  throw error;
}

@Injectable()
export class StudentService {
  constructor(
    private readonly repository: StudentRepository,
    private readonly content: ContentRepository,
    private readonly identity: IdentityService,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly calendar: IstCalendar,
  ) {}

  async signIn(idToken: string, deviceId: string, deviceName?: string) {
    this.validateDevice(deviceId, deviceName);
    return this.transaction.run(async (session) => {
      const identity = await this.identity.verifyForExchange(idToken, 'student-session', session);
      this.assertPhoneIdentity(identity);
      const account = await this.repository.findByFirebaseUid(identity.uid, session);
      if (!account)
        throw new AppError('STUDENT_NOT_REGISTERED', 'Student is not registered', HttpStatus.NOT_FOUND);
      this.assertAccountAllowed(account.status, account.purgeAfter);
      // TODO(Phase0): retried sign-in
      // TODO(Task 24): revoke playback sessions
      return this.createSession(account, deviceId, deviceName, session);
    });
  }

  async requestDeletion(accountId: string, principalUid: string, idToken: string, confirmation: string) {
    if (confirmation !== 'DELETE MY ACCOUNT')
      throw new AppError('VALIDATION_FAILED', 'Invalid deletion confirmation', HttpStatus.BAD_REQUEST);
    return this.transaction.run(async (session) => {
      const identity = await this.identity.verifyForExchange(idToken, 'student-sensitive', session);
      this.assertPhoneIdentity(identity);
      if (identity.uid !== principalUid)
        throw new AppError('STUDENT_ACCESS_DENIED', 'Student access is denied', HttpStatus.FORBIDDEN);
      const id = new ObjectId(accountId);
      const account = await this.repository.findById(id, session);
      if (!account || account.firebaseUid !== principalUid)
        throw new AppError('STUDENT_ACCESS_DENIED', 'Student access is denied', HttpStatus.FORBIDDEN);
      if (account.status !== 'active')
        throw new AppError('INVALID_STATE', 'Student state transition is invalid', HttpStatus.CONFLICT);
      const now = this.clock.now();
      const purgeAfter = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const updated = await this.repository.updateDeletion(id, now, purgeAfter, session);
      if (updated.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'Student changed during deletion', HttpStatus.CONFLICT);
      const deleted = await this.repository.deleteSessionForAccount(id, session);
      if (deleted.deletedCount !== 1)
        throw new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
      // TODO(Task 28): subscription periods are untouched by deletion and purge (FR-010)
      return { status: 'pending_deletion' as const, purgeAfter: purgeAfter.toISOString() };
    });
  }

  async recover(idToken: string, deviceId: string, deviceName: string | undefined, confirmation: string) {
    this.validateDevice(deviceId, deviceName);
    if (confirmation !== 'RESTORE MY ACCOUNT')
      throw new AppError('VALIDATION_FAILED', 'Invalid recovery confirmation', HttpStatus.BAD_REQUEST);
    return this.transaction.run(async (session) => {
      const identity = await this.identity.verifyForExchange(idToken, 'student-session', session);
      this.assertPhoneIdentity(identity);
      const account = await this.repository.findByFirebaseUid(identity.uid, session);
      if (!account || account.status !== 'pending_deletion')
        throw new AppError('RECOVERY_NOT_AVAILABLE', 'Recovery is not available', HttpStatus.CONFLICT);
      const now = this.clock.now();
      if (!account.purgeAfter || now.getTime() >= account.purgeAfter.getTime())
        throw new AppError('RECOVERY_WINDOW_CLOSED', 'Recovery window is closed', HttpStatus.GONE);
      const updated = await this.repository.updateRecovery(account._id, now, session);
      if (updated.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'Student changed during recovery', HttpStatus.CONFLICT);
      return this.createSession({ ...account, status: 'active' }, deviceId, deviceName, session);
    });
  }

  async register(input: RegistrationInput) {
    const normalized = this.validateRegistrationInput(input);
    return this.transaction
      .run(async (session) => {
        const identity = await this.identity.verifyForExchange(input.idToken, 'student-session', session);
        this.assertPhoneIdentity(identity);
        const existingUid = await this.repository.findByFirebaseUid(identity.uid, session);
        const existingPhone = await this.repository.findByPhoneNumber(identity.phoneNumber!, session);
        if (existingUid || existingPhone)
          throw new AppError(
            'STUDENT_ALREADY_REGISTERED',
            'Student is already registered',
            HttpStatus.CONFLICT,
          );
        const policies = await this.currentPolicies(session);
        this.assertAcceptedPolicies(normalized.acceptedPolicies, policies);
        const age = this.ageOn(normalized.dateOfBirth);
        const acceptances = this.acceptances(normalized, policies, age);
        const now = this.clock.now();
        const account = await this.repository.insertAccount(
          {
            firebaseUid: identity.uid,
            phoneNumber: identity.phoneNumber!,
            fullName: normalized.fullName,
            email: normalized.email,
            dateOfBirth: normalized.dateOfBirth,
            gender: normalized.gender,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        await this.repository.insertAcceptances(
          acceptances.map((acceptance) => ({
            ...acceptance,
            accountId: account._id,
            acceptedAt: now,
            source: 'registration' as const,
          })),
          session,
        );
        const rawToken = sessionToken();
        const storedSession = await this.repository.replaceSession(
          account._id,
          tokenHash(rawToken),
          normalized.deviceId,
          normalized.deviceName,
          now,
          session,
        );
        if (!storedSession)
          throw new AppError('INVALID_STATE', 'Student session could not be created', HttpStatus.CONFLICT);
        return this.response(rawToken, account, storedSession.generation);
      })
      .catch(duplicate);
  }

  async requirements() {
    const policies = await this.currentPolicies();
    return {
      policies: REQUIRED_POLICY_TYPES.map((type) => {
        const policy = policies.get(type)!;
        return { type, version: policy.version, title: policy.title };
      }),
      parentalConsent: {
        version: policies.get('parental_consent')!.version,
        title: policies.get('parental_consent')!.title,
      },
      genders: [...GENDERS],
      minimumAgeWithoutConsent: 18 as const,
    };
  }

  async profile(accountId: string) {
    const account = await this.repository.findById(new ObjectId(accountId));
    if (!account)
      throw new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
    return this.profileResponse(account);
  }

  async updateProfile(accountId: string, input: ProfileInput) {
    const normalized = this.validateProfileInput(input);
    return this.transaction.run(async (session) => {
      const id = new ObjectId(accountId);
      const account = await this.repository.findById(id, session);
      if (!account)
        throw new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
      this.assertAccountAllowed(account.status);
      const update = Object.fromEntries(
        Object.entries(normalized).filter(([key, value]) => key !== 'parentalConsent' && value !== undefined),
      ) as Partial<Pick<StudentAccount, 'fullName' | 'email' | 'dateOfBirth' | 'gender'>>;
      const changed = Object.entries(update).some(
        ([key, value]) => account[key as keyof StudentAccount] !== value,
      );
      if (!changed) {
        if (normalized.parentalConsent !== undefined && this.ageOn(account.dateOfBirth) >= 18)
          throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
        return this.profileResponse(account);
      }
      const resultingDob = update.dateOfBirth ?? account.dateOfBirth;
      const age = this.ageOn(resultingDob);
      let acceptance;
      if (age < 18 && !(await this.hasAcceptance(accountId, 'parental_consent', session))) {
        const parentalPolicy = await this.content.findCurrentPolicy('parental_consent', session);
        if (!parentalPolicy)
          throw new AppError(
            'POLICIES_UNAVAILABLE',
            'Required policies are unavailable',
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        const currentVersion = parentalPolicy.version;
        if (!normalized.parentalConsent || normalized.parentalConsent.accepted !== true)
          throw new AppError(
            'PARENTAL_CONSENT_REQUIRED',
            'Parental consent is required',
            HttpStatus.BAD_REQUEST,
          );
        if (normalized.parentalConsent.version !== currentVersion)
          throw new AppError(
            'POLICY_VERSION_STALE',
            'Required policy versions are stale',
            HttpStatus.CONFLICT,
            {
              current: [{ type: 'parental_consent', version: currentVersion }],
            },
          );
        acceptance = { type: 'parental_consent', version: currentVersion };
      } else if (normalized.parentalConsent !== undefined && age >= 18) {
        throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
      }
      const now = this.clock.now();
      const result = await this.repository.updateProfile(id, update, now, session);
      if (result.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'Student changed during profile update', HttpStatus.CONFLICT);
      if (acceptance)
        await this.repository.insertAcceptances(
          [{ ...acceptance, accountId: id, acceptedAt: now, source: 'profile_update' }],
          session,
        );
      return this.profileResponse({ ...account, ...update, updatedAt: now });
    });
  }

  async changePhone(accountId: string, idToken: string) {
    return this.transaction.run(async (session) => {
      const id = new ObjectId(accountId);
      const account = await this.repository.findById(id, session);
      if (!account)
        throw new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
      this.assertAccountAllowed(account.status);
      const identity = await this.identity.verifyForExchange(idToken, 'student-sensitive', session);
      this.assertPhoneIdentity(identity);
      if (identity.uid !== account.firebaseUid)
        throw new AppError('STUDENT_ACCESS_DENIED', 'Student access is denied', HttpStatus.FORBIDDEN);
      const phoneNumber = identity.phoneNumber!;
      if (phoneNumber === account.phoneNumber)
        throw new AppError('PHONE_UNCHANGED', 'Phone number is unchanged', HttpStatus.CONFLICT);
      if (await this.repository.findByPhoneNumber(phoneNumber, session))
        throw new AppError('PHONE_IN_USE', 'Phone number is already in use', HttpStatus.CONFLICT);
      try {
        const result = await this.repository.updatePhone(id, phoneNumber, this.clock.now(), session);
        if (result.matchedCount !== 1)
          throw new AppError('INVALID_STATE', 'Student changed during phone change', HttpStatus.CONFLICT);
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          throw new AppError('PHONE_IN_USE', 'Phone number is already in use', HttpStatus.CONFLICT);
        throw error;
      }
      return this.profileResponse({ ...account, phoneNumber });
    });
  }

  async logout(accountId: string, sessionTokenHash: string) {
    return this.transaction.run(async (session) => {
      const result = await this.repository.deleteSession(new ObjectId(accountId), sessionTokenHash, session);
      if (result.deletedCount !== 1)
        throw new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
    });
  }

  private async currentPolicies(session?: ClientSession) {
    const policies = new Map<
      ContentPolicyType,
      Awaited<ReturnType<ContentRepository['findCurrentPolicy']>>
    >();
    for (const type of POLICY_TYPES) {
      const policy = await this.content.findCurrentPolicy(type, session);
      if (!policy) {
        if (
          REQUIRED_POLICY_TYPES.includes(type as (typeof REQUIRED_POLICY_TYPES)[number]) ||
          type === 'parental_consent'
        )
          throw new AppError(
            'POLICIES_UNAVAILABLE',
            'Required policies are unavailable',
            HttpStatus.SERVICE_UNAVAILABLE,
          );
      } else {
        policies.set(type, policy);
      }
    }
    return policies as Map<
      ContentPolicyType,
      NonNullable<Awaited<ReturnType<ContentRepository['findCurrentPolicy']>>>
    >;
  }

  private async hasAcceptance(accountId: string, type: string, session: ClientSession) {
    return Boolean(await this.repository.findAcceptance(new ObjectId(accountId), type, session));
  }

  private assertAcceptedPolicies(
    accepted: AcceptedPolicy[],
    policies: Map<ContentPolicyType, { version: number }>,
  ) {
    const current = REQUIRED_POLICY_TYPES.map((type) => ({ type, version: policies.get(type)!.version }));
    const valid =
      accepted.length === current.length &&
      new Set(accepted.map((item) => item.type)).size === current.length &&
      accepted.every((item) =>
        current.some((expected) => expected.type === item.type && expected.version === item.version),
      );
    if (!valid)
      throw new AppError('POLICY_VERSION_STALE', 'Required policy versions are stale', HttpStatus.CONFLICT, {
        current,
      });
  }

  private acceptances(
    input: ReturnType<StudentService['validateRegistrationInput']>,
    policies: Map<ContentPolicyType, { version: number }>,
    age: number,
  ) {
    const accepted = input.acceptedPolicies.map((policy) => ({ type: policy.type, version: policy.version }));
    const parental = input.parentalConsent;
    const currentParent = policies.get('parental_consent')!.version;
    if (age < 18) {
      if (!parental || parental.accepted !== true)
        throw new AppError(
          'PARENTAL_CONSENT_REQUIRED',
          'Parental consent is required',
          HttpStatus.BAD_REQUEST,
        );
      if (parental.version !== currentParent)
        throw new AppError(
          'POLICY_VERSION_STALE',
          'Required policy versions are stale',
          HttpStatus.CONFLICT,
          { current: [{ type: 'parental_consent', version: currentParent }] },
        );
      accepted.push({ type: 'parental_consent', version: parental.version });
    } else if (parental !== undefined) {
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    }
    return accepted;
  }

  private ageOn(dateOfBirth: string) {
    const today = this.calendar.istDayOf(this.clock.now());
    const [year, month, day] = dateOfBirth.split('-').map(Number) as [number, number, number];
    const [todayYear, todayMonth, todayDay] = today.split('-').map(Number) as [number, number, number];
    return todayYear - year - (todayMonth < month || (todayMonth === month && todayDay < day) ? 1 : 0);
  }

  private validateRegistrationInput(input: RegistrationInput) {
    const fullName = cleanText(input.fullName).trim();
    const email = input.email.trim().toLowerCase();
    const deviceName = input.deviceName === undefined ? undefined : cleanText(input.deviceName).trim();
    if (fullName.length < 2 || fullName.length > 100 || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth))
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    try {
      this.calendar.parseIstDay(input.dateOfBirth);
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    }
    const today = this.calendar.istDayOf(this.clock.now());
    if (input.dateOfBirth > today || input.dateOfBirth < '1900-01-01')
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    if (
      !GENDERS.includes(input.gender as StudentGender) ||
      !/^[A-Za-z0-9._-]{8,128}$/.test(input.deviceId) ||
      (deviceName !== undefined && deviceName.length > 80)
    )
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
    return { ...input, fullName, email, deviceName, gender: input.gender as StudentGender };
  }

  private validateDevice(deviceId: string, deviceName?: string) {
    const cleaned = deviceName === undefined ? undefined : cleanText(deviceName).trim();
    if (!/^[A-Za-z0-9._-]{8,128}$/.test(deviceId) || (cleaned !== undefined && cleaned.length > 80))
      throw new AppError('VALIDATION_FAILED', 'Invalid registration data', HttpStatus.BAD_REQUEST);
  }

  private validateProfileInput(input: ProfileInput) {
    const fullName = input.fullName === undefined ? undefined : cleanText(input.fullName).trim();
    const email = input.email === undefined ? undefined : input.email.trim().toLowerCase();
    const deviceName = undefined;
    if (
      (fullName !== undefined && (fullName.length < 2 || fullName.length > 100)) ||
      (email !== undefined && (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)))
    )
      throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
    if (input.dateOfBirth !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth))
        throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
      try {
        this.calendar.parseIstDay(input.dateOfBirth);
      } catch {
        throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
      }
      const today = this.calendar.istDayOf(this.clock.now());
      if (input.dateOfBirth > today || input.dateOfBirth < '1900-01-01')
        throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
    }
    if (input.gender !== undefined && !GENDERS.includes(input.gender as StudentGender))
      throw new AppError('VALIDATION_FAILED', 'Invalid profile data', HttpStatus.BAD_REQUEST);
    return { ...input, fullName, email, deviceName, gender: input.gender as StudentGender | undefined };
  }

  private assertPhoneIdentity(identity: VerifiedIdentity) {
    if (identity.signInProvider !== 'phone' || !identity.phoneNumber)
      throw new AppError(
        'STUDENT_SIGN_IN_METHOD_NOT_ALLOWED',
        'Phone sign-in is required',
        HttpStatus.FORBIDDEN,
      );
  }

  private assertAccountAllowed(status: StudentStatus, purgeAfter?: Date) {
    if (status === 'pending_deletion')
      throw new AppError(
        'STUDENT_PENDING_DELETION',
        'Student access is pending deletion',
        HttpStatus.FORBIDDEN,
        purgeAfter ? { purgeAfter: purgeAfter.toISOString() } : undefined,
      );
    if (status === 'suspended' || status === 'blocked' || status === 'purged')
      throw new AppError('STUDENT_ACCESS_DENIED', 'Student access is denied', HttpStatus.FORBIDDEN);
  }

  private async createSession(
    account: StudentAccount,
    deviceId: string,
    deviceName: string | undefined,
    session: ClientSession,
  ) {
    const rawToken = sessionToken();
    const now = this.clock.now();
    const storedSession = await this.repository.replaceSession(
      account._id,
      tokenHash(rawToken),
      deviceId,
      deviceName,
      now,
      session,
    );
    if (!storedSession)
      throw new AppError('INVALID_STATE', 'Student session could not be created', HttpStatus.CONFLICT);
    const updated = await this.repository.updateLastSignIn(account._id, now, session);
    if (updated.matchedCount !== 1)
      throw new AppError('INVALID_STATE', 'Student changed during sign-in', HttpStatus.CONFLICT);
    // TODO(Phase0): retried sign-in
    // TODO(Task 24): revoke playback sessions
    return this.response(rawToken, account, storedSession.generation);
  }

  private response(rawToken: string, account: StudentAccount, generation: number) {
    return {
      sessionToken: rawToken,
      student: { id: account._id.toHexString(), fullName: account.fullName, status: account.status },
      sessionGeneration: generation,
    };
  }

  private profileResponse(account: StudentAccount) {
    return {
      id: account._id.toHexString(),
      phoneNumber: account.phoneNumber,
      fullName: account.fullName,
      email: account.email,
      dateOfBirth: account.dateOfBirth,
      gender: account.gender,
      status: account.status,
      createdAt: account.createdAt.toISOString(),
    };
  }
}

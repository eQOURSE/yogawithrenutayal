import 'reflect-metadata';
import type { UserRecord } from 'firebase-admin/auth';
import { ObjectId, type ClientSession } from 'mongodb';
import { SystemClock } from '../core/clock/clock';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { loadConfig } from '../core/config/config.schema';
import { createMongoClient } from '../core/database/mongo-client';
import { TransactionRunner } from '../core/database/transaction-runner';
import { AuditRepository } from '../modules/audit/audit.repository';
import { AuditService } from '../modules/audit/audit.service';
import { FirebaseUserAdmin, FirebaseUserAdminImpl } from '../platform/firebase/firebase-user-admin';
import { parseCliArgs } from './cli-args';
import { formatCliFailure } from './cli-error';

export interface BootstrapInput {
  phone: string;
  email: string;
  name: string;
}

export interface BootstrapAccounts {
  countDocuments(filter: Record<string, unknown>, options?: { session?: ClientSession }): Promise<number>;
  findOne(
    filter: Record<string, unknown>,
    options?: { session?: ClientSession },
  ): Promise<{ _id: ObjectId } | null>;
  updateOne(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    options: { upsert: true; session?: ClientSession },
  ): Promise<unknown>;
}

export interface BootstrapDeps {
  auth: Pick<FirebaseUserAdmin, 'getUserByEmail' | 'getUserByPhoneNumber' | 'createUser' | 'updateUser'>;
  accounts: BootstrapAccounts;
  transaction: Pick<TransactionRunner, 'run'>;
  audit: Pick<AuditService, 'record'>;
  now?: Date;
}

const PHONE = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function args(argv: string[]): { phone: string; email: string; name: string } {
  const parsed = parseCliArgs(argv, {
    script: 'staff:bootstrap',
    required: ['phone', 'email', 'name'],
    usage:
      'Usage: staff:bootstrap --phone <E.164> --email <email> --name <name>\nThe email must be an inbox the owner controls (password reset and verification links are sent there).',
  });
  const phone = parsed.phone as string;
  const email = parsed.email as string;
  const name = (parsed.name as string).trim();
  if (!PHONE.test(phone) || !EMAIL.test(email) || !name)
    throw new Error(
      'Invalid phone, email or name.\nUsage: staff:bootstrap --phone <E.164> --email <email> --name <name>\nThe email must be an inbox the owner controls (password reset and verification links are sent there).',
    );
  return { phone, email: email.toLowerCase(), name };
}

async function find(
  auth: Pick<FirebaseUserAdmin, 'getUserByEmail' | 'getUserByPhoneNumber'>,
  kind: 'email' | 'phone',
  value: string,
): Promise<UserRecord | undefined> {
  try {
    return kind === 'email' ? await auth.getUserByEmail(value) : await auth.getUserByPhoneNumber(value);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'auth/user-not-found'
    )
      return undefined;
    throw error;
  }
}

export async function bootstrapStaff(argv: string[]): Promise<string> {
  const input = args(argv);
  loadLocalEnvFile();
  const config = loadConfig(process.env);
  if (!config.FIREBASE_CREDENTIALS_JSON) throw new Error('FIREBASE_CREDENTIALS_JSON is required');
  const client = createMongoClient(config, 'yoga-staff-bootstrap');
  try {
    const accounts = client.db(config.MONGODB_DB).collection('staff_accounts');
    if ((await accounts.countDocuments({ isSuperAdmin: true })) > 0)
      throw new Error('A Super Admin already exists');
    const auth = new FirebaseUserAdminImpl(config, 'yoga-staff-bootstrap');
    const transaction = new TransactionRunner(client);
    const audit = new AuditService(new AuditRepository(client.db(config.MONGODB_DB)), new SystemClock());
    return await bootstrapStaffWithDeps(input, { auth, accounts, transaction, audit });
  } finally {
    await client.close();
  }
}

export async function bootstrapStaffWithDeps(input: BootstrapInput, deps: BootstrapDeps): Promise<string> {
  if ((await deps.accounts.countDocuments({ isSuperAdmin: true })) > 0)
    throw new Error('A Super Admin already exists');
  const emailUser = await find(deps.auth, 'email', input.email);
  const phoneUser = await find(deps.auth, 'phone', input.phone);
  if (emailUser && phoneUser && emailUser.uid !== phoneUser.uid)
    throw new Error('Email and phone belong to different Firebase users');
  const user =
    emailUser ??
    phoneUser ??
    (await deps.auth.createUser({
      email: input.email,
      phoneNumber: input.phone,
      displayName: input.name,
      emailVerified: false,
    }));
  if (user.email !== input.email || user.phoneNumber !== input.phone)
    await deps.auth.updateUser(user.uid, {
      email: input.email,
      phoneNumber: input.phone,
      displayName: input.name,
    });
  const now = deps.now ?? new SystemClock().now();
  return deps.transaction.run(async (session) => {
    if ((await deps.accounts.countDocuments({ isSuperAdmin: true }, { session })) > 0)
      throw new Error('A Super Admin already exists');
    const existing = await deps.accounts.findOne({ firebaseUid: user.uid }, { session });
    const id = existing?._id ?? new ObjectId();
    await deps.accounts.updateOne(
      { _id: id },
      {
        $set: {
          firebaseUid: user.uid,
          phoneNumber: input.phone,
          email: input.email,
          displayName: input.name,
          status: 'active',
          isSuperAdmin: true,
          isOwner: true,
          roleIds: [],
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true, session },
    );
    await deps.audit.record(
      {
        action: 'staff.bootstrap',
        actor: { type: 'cli' },
        target: { type: 'staff', id: id.toHexString() },
        metadata: { isSuperAdmin: true, isOwner: true },
      },
      session,
    );
    return id.toHexString();
  });
}

if (require.main === module)
  bootstrapStaff(process.argv.slice(2)).then(
    (id) => {
      process.stdout.write(`Super Admin created: ${id}\n`);
    },
    (error: unknown) => {
      process.stderr.write(formatCliFailure('Bootstrap failed', error));
      process.exitCode = 2;
    },
  );

import 'reflect-metadata';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth, type UserRecord } from 'firebase-admin/auth';
import { ObjectId } from 'mongodb';
import { SystemClock } from '../core/clock/clock';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { loadConfig } from '../core/config/config.schema';
import { createMongoClient } from '../core/database/mongo-client';

const PHONE = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function usage(): never {
  throw new Error('Usage: staff:bootstrap --phone <E.164> --email <email> --name <name>');
}
function args(argv: string[]): { phone: string; email: string; name: string } {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key?.startsWith('--') || !value) usage();
    values[key.slice(2)] = value;
  }
  const phone = values.phone ?? '';
  const email = values.email ?? '';
  const name = values.name?.trim() ?? '';
  if (!PHONE.test(phone) || !EMAIL.test(email) || !name) usage();
  return { phone, email: email.toLowerCase(), name };
}

async function find(auth: Auth, kind: 'email' | 'phone', value: string): Promise<UserRecord | undefined> {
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
  const credentials = JSON.parse(config.FIREBASE_CREDENTIALS_JSON) as {
    project_id: string;
    client_email: string;
    private_key: string;
  };
  const app =
    getApps().find((item) => item.name === 'yoga-staff-bootstrap') ??
    initializeApp(
      {
        projectId: config.FIREBASE_PROJECT_ID,
        credential: cert({
          projectId: credentials.project_id,
          clientEmail: credentials.client_email,
          privateKey: credentials.private_key,
        }),
      },
      'yoga-staff-bootstrap',
    );
  const auth = getAuth(app);
  const emailUser = await find(auth, 'email', input.email);
  const phoneUser = await find(auth, 'phone', input.phone);
  if (emailUser && phoneUser && emailUser.uid !== phoneUser.uid)
    throw new Error('Email and phone belong to different Firebase users');
  const user =
    emailUser ??
    phoneUser ??
    (await auth.createUser({
      email: input.email,
      phoneNumber: input.phone,
      displayName: input.name,
      emailVerified: false,
    }));
  if (user.email !== input.email || user.phoneNumber !== input.phone)
    await auth.updateUser(user.uid, {
      email: input.email,
      phoneNumber: input.phone,
      displayName: input.name,
    });
  const client = createMongoClient(config, 'yoga-staff-bootstrap');
  try {
    const db = client.db(config.MONGODB_DB);
    const accounts = db.collection('staff_accounts');
    if ((await accounts.countDocuments({ isSuperAdmin: true })) > 0)
      throw new Error('A Super Admin already exists');
    const now = new SystemClock().now();
    const existing = await accounts.findOne({ firebaseUid: user.uid });
    const id = existing?._id ?? new ObjectId();
    await accounts.updateOne(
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
      { upsert: true },
    );
    return id.toHexString();
  } finally {
    await client.close();
  }
}

if (require.main === module)
  bootstrapStaff(process.argv.slice(2)).then(
    (id) => {
      process.stdout.write(`Super Admin created: ${id}\n`);
    },
    (error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : 'Bootstrap failed'}\n`);
      process.exitCode = 2;
    },
  );

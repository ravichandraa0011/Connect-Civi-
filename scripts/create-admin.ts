import 'dotenv/config';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { hashPassword } from '../src/lib/auth-server.ts';
import { validatePasswordForEmail } from '../src/lib/domain.ts';

async function main(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_FULL_NAME?.trim() || 'Directory Administrator';

  if (!email || !password) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables before running.');
    process.exit(1);
  }

  const pwdError = validatePasswordForEmail(password, email);
  if (pwdError) {
    console.error(pwdError);
    process.exit(1);
  }

  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) {
    console.error('An account with this email already exists.');
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const now = new Date();
  const id = crypto.randomUUID();
  await db.insert(users).values({
    id,
    uid: `local_${id}`,
    email,
    passwordHash,
    role: 'ADMIN',
    fullName,
    termsAcceptedAt: now,
    emailVerifiedAt: now,
    isDemo: false,
  });

  console.log(`Admin account created for ${email}.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Failed to create admin account:', err);
    process.exit(1);
  });

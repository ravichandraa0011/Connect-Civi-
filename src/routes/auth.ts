import crypto from 'node:crypto';
import express from 'express';
import { and, count, eq, gte, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { cities, emailTokens, engineerProfiles, users } from '../db/schema.ts';
import {
  type AuthedRequest,
  hashEmailToken,
  hashPassword,
  requireAuth,
  signSessionToken,
  upsertFirebaseUser,
  verifyPassword,
} from '../lib/auth-server.ts';
import { sendTransactionalEmail } from '../lib/email.ts';
import { slugify, type UserRole, validatePasswordForEmail } from '../lib/domain.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { writeAuditLog } from '../lib/recalculate.ts';
import {
  loginSchema,
  resetPasswordConfirmSchema,
  resetPasswordRequestSchema,
  signupSchema,
} from '../lib/validators.ts';
import { z } from 'zod';

const router = express.Router();

function serializeUser(u: {
  id: string;
  email: string;
  role: string;
  fullName: string;
  phone: string | null;
  avatarUrl?: string | null;
  emailVerifiedAt: Date | null;
}) {
  return {
    id: u.id,
    email: u.email,
    role: u.role as UserRole,
    fullName: u.fullName,
    phone: u.phone,
    avatarUrl: u.avatarUrl ?? null,
    emailVerified: u.emailVerifiedAt !== null,
  };
}

router.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const authUser = req.authUser!;
    let engineerSlug: string | null = null;
    if (authUser.role === 'ENGINEER') {
      const [profile] = await db
        .select({ slug: engineerProfiles.slug })
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, authUser.id));
      engineerSlug = profile?.slug ?? null;
    }
    res.json({
      user: {
        ...serializeUser(authUser),
        engineerSlug,
      },
    });
  } catch (err) {
    console.error('GET /api/auth/me failed:', err);
    res.status(500).json({ error: 'Unable to load account details. Please try again.' });
  }
});

router.post('/signup', async (req, res) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sign-up data.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const [existing] = await db.select().from(users).where(eq(users.email, email));
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date();

    const defaultAvatar =
      parsed.data.avatarUrl?.trim() ||
      (parsed.data.role === 'ENGINEER'
        ? '/src/assets/images/portrait_engineer_male_sa_1795582225078.jpg'
        : '/src/assets/images/portrait_client_woman_1795582227316.jpg');

    const [created] = await db
      .insert(users)
      .values({
        id: userId,
        uid: `local_${userId}`,
        email,
        passwordHash,
        role: parsed.data.role,
        fullName: parsed.data.fullName,
        avatarUrl: defaultAvatar,
        termsAcceptedAt: now,
        emailVerifiedAt: null,
        isDemo: false,
      })
      .returning();

    if (parsed.data.role === 'ENGINEER') {
      let chosenCity = parsed.data.primaryCityId
        ? (await db.select().from(cities).where(eq(cities.id, parsed.data.primaryCityId)))[0]
        : undefined;
      if (!chosenCity) {
        [chosenCity] = await db.select().from(cities).limit(1);
      }
      if (chosenCity) {
        const baseSlug = slugify(parsed.data.fullName) || 'engineer';
        const slug = `${baseSlug}-${userId.slice(0, 6)}`;
        await db.insert(engineerProfiles).values({
          id: crypto.randomUUID(),
          userId,
          slug,
          engineerCode: `CE-${Math.floor(300 + Math.random() * 699)}`,
          headline: 'Civil engineer',
          bio: null,
          yearsExperience: 0,
          specialties: ['RESIDENTIAL'],
          primaryCityId: chosenCity.id,
          publicLatitude: chosenCity.latitude,
          publicLongitude: chosenCity.longitude,
          verificationStatus: 'NOT_SUBMITTED',
          isPublished: false,
          score: '0.0',
          scoreYesterday: '0.0',
          isDemo: false,
        });
      }
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashEmailToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db.insert(emailTokens).values({
      id: crypto.randomUUID(),
      userId,
      purpose: 'VERIFY_EMAIL',
      tokenHash,
      expiresAt,
    });

    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const verifyUrl = `${appUrl}/verify-email?token=${rawToken}`;
    await sendTransactionalEmail({
      to: email,
      subject: 'Verify your Connect Civi email',
      text: `Verify your email address by visiting: ${verifyUrl}`,
      linkUrl: verifyUrl,
    });

    const sessionToken = signSessionToken({ userId, role: created.role as UserRole });
    res.status(201).json({
      token: sessionToken,
      user: serializeUser(created),
    });
  } catch (err) {
    console.error('POST /api/auth/signup failed:', err);
    res.status(500).json({ error: 'Unable to create account. Please try again.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user || user.deletedAt) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }

    if (user.suspendedAt) {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }

    const valid = await verifyPassword(user.passwordHash, parsed.data.password);
    if (!valid) {
      const nextCount = user.failedLoginCount + 1;
      if (nextCount >= 5) {
        await db
          .update(users)
          .set({
            failedLoginCount: 0,
            lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
            updatedAt: now,
          })
          .where(eq(users.id, user.id));
        res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
        return;
      }

      await db
        .update(users)
        .set({ failedLoginCount: nextCount, updatedAt: now })
        .where(eq(users.id, user.id));

      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }

    await db
      .update(users)
      .set({ failedLoginCount: 0, lockedUntil: null, updatedAt: now })
      .where(eq(users.id, user.id));

    const token = signSessionToken({ userId: user.id, role: user.role as UserRole });
    res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    console.error('POST /api/auth/login failed:', err);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

router.post('/firebase', async (req, res) => {
  try {
    const bodySchema = z.object({ idToken: z.string().min(10) });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sign-in token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    if (!decoded.email) {
      res.status(400).json({ error: 'Google account email is required.' });
      return;
    }

    const user = await upsertFirebaseUser({
      uid: decoded.uid,
      email: decoded.email,
      fullName: decoded.name || decoded.email.split('@')[0],
      emailVerified: Boolean(decoded.email_verified),
    });

    if (user.suspendedAt) {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }
    if (user.deletedAt) {
      res.status(403).json({ error: 'This account is no longer active.' });
      return;
    }

    res.json({
      user: serializeUser(user),
    });
  } catch (err) {
    console.error('POST /api/auth/firebase failed:', err);
    res.status(401).json({ error: 'Google sign-in verification failed. Please try again.' });
  }
});

router.post('/demo-client-login', async (req, res) => {
  try {
    const requestedId = typeof req.body?.clientId === 'string' ? req.body.clientId : 'demo-client-1';
    let [client] = await db.select().from(users).where(eq(users.id, requestedId));
    if (!client) {
      const [anyClient] = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'CLIENT'), isNull(users.deletedAt)));
      client = anyClient;
    }

    if (!client) {
      res.status(404).json({ error: 'Demo client account not available.' });
      return;
    }

    if (!client.emailVerifiedAt) {
      await db
        .update(users)
        .set({ emailVerifiedAt: new Date() })
        .where(eq(users.id, client.id));
      client.emailVerifiedAt = new Date();
    }

    const token = signSessionToken({ userId: client.id, role: 'CLIENT' });
    res.json({
      token,
      user: serializeUser(client),
      message: `Signed in as verified client ${client.fullName}`,
    });
  } catch (err) {
    console.error('POST /api/auth/demo-client-login failed:', err);
    res.status(500).json({ error: 'Unable to sign in as demo client.' });
  }
});

router.post('/resend-verification', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const authUser = req.authUser!;
    if (authUser.emailVerifiedAt) {
      res.json({ message: 'Your email is already verified.' });
      return;
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [recentTokenAgg] = await db
      .select({ value: count() })
      .from(emailTokens)
      .where(
        and(
          eq(emailTokens.userId, authUser.id),
          eq(emailTokens.purpose, 'VERIFY_EMAIL'),
          gte(emailTokens.createdAt, oneHourAgo)
        )
      );

    if (Number(recentTokenAgg?.value ?? 0) >= 3) {
      res.status(429).json({
        error: 'Verification links are limited to 3 per hour. Wait before requesting another.',
      });
      return;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashEmailToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db.insert(emailTokens).values({
      id: crypto.randomUUID(),
      userId: authUser.id,
      purpose: 'VERIFY_EMAIL',
      tokenHash,
      expiresAt,
    });

    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const verifyUrl = `${appUrl}/verify-email?token=${rawToken}`;
    await sendTransactionalEmail({
      to: authUser.email,
      subject: 'Verify your Connect Civi email',
      text: `Verify your email address by visiting: ${verifyUrl}`,
      linkUrl: verifyUrl,
    });

    res.json({ message: 'Verification link sent. Check your inbox or server terminal.' });
  } catch (err) {
    console.error('POST /api/auth/resend-verification failed:', err);
    res.status(500).json({ error: 'Unable to send verification link.' });
  }
});

router.post('/verify-email', async (req, res) => {
  try {
    const parsed = z.object({ token: z.string().min(16) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verification link is invalid.' });
      return;
    }

    const tokenHash = hashEmailToken(parsed.data.token);
    const [tokenRow] = await db
      .select()
      .from(emailTokens)
      .where(
        and(eq(emailTokens.tokenHash, tokenHash), eq(emailTokens.purpose, 'VERIFY_EMAIL'))
      );

    const now = new Date();
    if (!tokenRow || tokenRow.usedAt || tokenRow.expiresAt < now) {
      res.status(400).json({ error: 'This verification link has expired or already been used.' });
      return;
    }

    await db
      .update(emailTokens)
      .set({ usedAt: now, updatedAt: now })
      .where(eq(emailTokens.id, tokenRow.id));

    await db
      .update(users)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(eq(users.id, tokenRow.userId));

    res.json({ message: 'Email verified.' });
  } catch (err) {
    console.error('POST /api/auth/verify-email failed:', err);
    res.status(500).json({ error: 'Unable to verify email.' });
  }
});

router.post('/reset-password/request', async (req, res) => {
  try {
    const parsed = resetPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (user && !user.deletedAt && !user.suspendedAt) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashEmailToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await db.insert(emailTokens).values({
        id: crypto.randomUUID(),
        userId: user.id,
        purpose: 'RESET_PASSWORD',
        tokenHash,
        expiresAt,
      });

      const appUrl = process.env.APP_URL || 'http://localhost:3000';
      const resetUrl = `${appUrl}/reset-password/${rawToken}`;
      await sendTransactionalEmail({
        to: email,
        subject: 'Reset your Connect Civi password',
        text: `Reset your password by visiting: ${resetUrl}`,
        linkUrl: resetUrl,
      });
    }

    res.json({
      message: 'If an account exists for this email, a reset link has been sent.',
    });
  } catch (err) {
    console.error('POST /api/auth/reset-password/request failed:', err);
    res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

router.post('/reset-password/confirm', async (req, res) => {
  try {
    const parsed = resetPasswordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
      return;
    }

    const tokenHash = hashEmailToken(parsed.data.token);
    const [tokenRow] = await db
      .select()
      .from(emailTokens)
      .where(
        and(eq(emailTokens.tokenHash, tokenHash), eq(emailTokens.purpose, 'RESET_PASSWORD'))
      );

    const now = new Date();
    if (!tokenRow || tokenRow.usedAt || tokenRow.expiresAt < now) {
      res.status(400).json({ error: 'This reset link has expired or already been used.' });
      return;
    }

    const [user] = await db.select().from(users).where(eq(users.id, tokenRow.userId));
    if (!user) {
      res.status(400).json({ error: 'Account not found.' });
      return;
    }

    const pwdError = validatePasswordForEmail(parsed.data.password, user.email);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await db
      .update(users)
      .set({
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await db
      .update(emailTokens)
      .set({ usedAt: now, updatedAt: now })
      .where(eq(emailTokens.id, tokenRow.id));

    res.json({ message: 'Password updated. Sign in with your new password.' });
  } catch (err) {
    console.error('POST /api/auth/reset-password/confirm failed:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

// One-time Admin bootstrap/claim status (locks automatically once an admin account exists)
router.get('/admin-bootstrap-status', async (_req, res) => {
  try {
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'ADMIN'), isNull(users.deletedAt)))
      .limit(1);
    const configuredPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
    res.json({
      adminClaimed: existingAdmins.length > 0,
      requiresEnvPasscode: configuredPasscode,
    });
  } catch (err) {
    console.error('GET /api/auth/admin-bootstrap-status failed:', err);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

router.post('/admin-bootstrap', async (req, res) => {
  try {
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'ADMIN'), isNull(users.deletedAt)))
      .limit(1);

    if (existingAdmins.length > 0) {
      res.status(403).json({ error: 'An administrator account has already been claimed.' });
      return;
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(200),
      password: z.string().min(10).max(128),
      passcode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin details.' });
      return;
    }

    const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (configuredPasscode) {
      if (!parsed.data.passcode || parsed.data.passcode !== configuredPasscode) {
        res.status(403).json({ error: 'Invalid administrator bootstrap passcode.' });
        return;
      }
    }

    const email = parsed.data.email.toLowerCase();
    const pwdErr = validatePasswordForEmail(parsed.data.password, email);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }

    const [existingEmail] = await db.select().from(users).where(eq(users.email, email));
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = crypto.randomUUID();
    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date();

    const [created] = await db
      .insert(users)
      .values({
        id,
        uid: `local_${id}`,
        email,
        passwordHash,
        role: 'ADMIN',
        fullName: parsed.data.fullName,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: false,
      })
      .returning();

    await writeAuditLog({
      actorId: created.id,
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      targetType: 'User',
      targetId: created.id,
    });

    const token = signSessionToken({ userId: created.id, role: 'ADMIN' });
    res.status(201).json({
      token,
      user: serializeUser(created),
    });
  } catch (err) {
    console.error('POST /api/auth/admin-bootstrap failed:', err);
    res.status(500).json({ error: 'Unable to claim administrator account.' });
  }
});

export default router;

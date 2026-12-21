import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from './firebase-admin.ts';
import type { UserRole } from './domain.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export interface SessionUser {
  id: string;
  uid: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  emailVerifiedAt: Date | null;
  suspendedAt: Date | null;
  deletedAt: Date | null;
}

export interface AuthedRequest extends Request {
  authUser?: SessionUser;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function hashEmailToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function signSessionToken(payload: { userId: string; role: UserRole }): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const data = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `local.${data}.${sig}`;
}

export function verifyLocalSessionToken(
  token: string
): { userId: string; role: UserRole; exp: number } | null {
  if (!token.startsWith('local.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, data, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as {
      userId: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.userId || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
}): Promise<SessionUser> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const [existingByEmail] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail));

  if (existingByEmail) {
    if (existingByEmail.deletedAt || existingByEmail.suspendedAt) {
      return {
        id: existingByEmail.id,
        uid: existingByEmail.uid,
        email: existingByEmail.email,
        role: existingByEmail.role as UserRole,
        fullName: existingByEmail.fullName,
        phone: existingByEmail.phone,
        avatarUrl: existingByEmail.avatarUrl,
        emailVerifiedAt: existingByEmail.emailVerifiedAt,
        suspendedAt: existingByEmail.suspendedAt,
        deletedAt: existingByEmail.deletedAt,
      };
    }

    const [updated] = await db
      .update(users)
      .set({
        uid: params.uid,
        emailVerifiedAt:
          existingByEmail.emailVerifiedAt ?? (params.emailVerified ? new Date() : null),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail.id))
      .returning();

    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      role: updated.role as UserRole,
      fullName: updated.fullName,
      phone: updated.phone,
      avatarUrl: updated.avatarUrl,
      emailVerifiedAt: updated.emailVerifiedAt,
      suspendedAt: updated.suspendedAt,
      deletedAt: updated.deletedAt,
    };
  }

  const newId = crypto.randomUUID();
  const [inserted] = await db
    .insert(users)
    .values({
      id: newId,
      uid: params.uid,
      email: normalizedEmail,
      passwordHash: null,
      role: 'CLIENT',
      fullName: params.fullName || normalizedEmail.split('@')[0],
      termsAcceptedAt: new Date(),
      emailVerifiedAt: params.emailVerified ? new Date() : null,
      isDemo: false,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        updatedAt: new Date(),
      },
    })
    .returning();

  return {
    id: inserted.id,
    uid: inserted.uid,
    email: inserted.email,
    role: inserted.role as UserRole,
    fullName: inserted.fullName,
    phone: inserted.phone,
    avatarUrl: inserted.avatarUrl,
    emailVerifiedAt: inserted.emailVerifiedAt,
    suspendedAt: inserted.suspendedAt,
    deletedAt: inserted.deletedAt,
  };
}

async function resolveAuthUserFromHeader(authHeader?: string): Promise<SessionUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const localPayload = verifyLocalSessionToken(token);
  if (localPayload) {
    const [user] = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        emailVerifiedAt: users.emailVerifiedAt,
        suspendedAt: users.suspendedAt,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, localPayload.userId));
    if (!user || user.deletedAt || user.suspendedAt) {
      return null;
    }
    return {
      id: user.id,
      uid: user.uid,
      email: user.email,
      role: user.role as UserRole,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      emailVerifiedAt: user.emailVerifiedAt,
      suspendedAt: user.suspendedAt,
      deletedAt: user.deletedAt,
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) return null;
    const user = await upsertFirebaseUser({
      uid: decoded.uid,
      email: decoded.email,
      fullName: decoded.name || decoded.email.split('@')[0],
      emailVerified: Boolean(decoded.email_verified),
    });
    if (user.deletedAt || user.suspendedAt) return null;
    return user;
  } catch {
    return null;
  }
}

export async function optionalAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  req.authUser = (await resolveAuthUserFromHeader(req.headers.authorization)) ?? undefined;
  next();
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = await resolveAuthUserFromHeader(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireVerifiedEmail(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (!req.authUser.emailVerifiedAt) {
    res.status(403).json({ error: 'Verify your email to continue.' });
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have access to this page.' });
      return;
    }
    next();
  };
}

export async function hasActiveAdminAccount(): Promise<boolean> {
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'ADMIN'), isNull(users.deletedAt)))
    .limit(1);
  return Boolean(admin);
}

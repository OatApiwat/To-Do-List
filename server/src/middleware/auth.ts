import type { Role } from '@prisma/client';
import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../db.js';
import { HttpError } from './errorHandler.js';

export type AuthUser = {
  id: number;
  username: string;
  displayName: string | null;
  role: Role;
  mustChangePassword: boolean;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

type TokenPayload = { sub: string; pv?: string; sv?: number };

/** Short fingerprint of the password hash: changing the password invalidates older tokens. */
const passwordVersion = (passwordHash: string) => createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);

/**
 * Sign-ins never expire (Oat's choice): a token stays valid until the user logs out, their password
 * changes (pv no longer matches), they sign out everywhere (sv is bumped) or their account is deactivated.
 */
export function signToken(user: { id: number; passwordHash: string; sessionVersion: number }): string {
  return jwt.sign({ pv: passwordVersion(user.passwordHash), sv: user.sessionVersion }, env.jwtSecret, { subject: String(user.id) });
}

/**
 * Verifies the Bearer token and loads the user. Users who still have to change their
 * password are rejected unless `allowMustChangePassword` is set (used by the auth routes).
 */
export function requireAuth(options: { allowMustChangePassword?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) return next(new HttpError(401, 'notAuthenticated'));

    let payload: TokenPayload;
    try {
      payload = jwt.verify(token, env.jwtSecret) as TokenPayload;
    } catch {
      return next(new HttpError(401, 'sessionExpired'));
    }

    prisma.user
      .findUnique({ where: { id: Number(payload.sub) } })
      .then((user) => {
        if (!user || !user.isActive) throw new HttpError(401, 'accountInactive');
        if (payload.pv !== passwordVersion(user.passwordHash)) throw new HttpError(401, 'sessionExpired');
        if ((payload.sv ?? 0) !== user.sessionVersion) throw new HttpError(401, 'sessionExpired');
        if (user.mustChangePassword && !options.allowMustChangePassword) {
          throw new HttpError(403, 'passwordChangeRequired');
        }
        req.user = toAuthUser(user);
        next();
      })
      .catch(next);
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'notAuthenticated'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'permissionDenied'));
    next();
  };
}

/** Executives are read-only: every non-GET request is refused. */
export const blockReadOnly: RequestHandler = (req, _res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.user?.role === 'EXECUTIVE') return next(new HttpError(403, 'readOnlyRole'));
  next();
};

export function toAuthUser(user: AuthUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
}

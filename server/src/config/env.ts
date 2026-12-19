import 'dotenv/config';
import { fileURLToPath } from 'node:url';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

// The placeholder from .env.example would let anyone forge a login token.
const PLACEHOLDER_SECRET = 'change-me-to-a-long-random-string';
function jwtSecret(): string {
  const secret = required('JWT_SECRET');
  if (secret === PLACEHOLDER_SECRET || secret.length < 32) {
    const message = 'JWT_SECRET must be a random string of at least 32 characters (not the example value).';
    if (process.env.NODE_ENV === 'production') throw new Error(message);
    console.warn(`WARNING: ${message} This is only acceptable for local development.`);
  }
  return secret;
}

export const env = {
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: jwtSecret(),
  port: Number(process.env.PORT ?? 4000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  /** Where files attached to tasks are kept (server\uploads unless set); backup.bat copies it too. */
  uploadDir: process.env.UPLOAD_DIR || fileURLToPath(new URL('../../uploads', import.meta.url)),
};

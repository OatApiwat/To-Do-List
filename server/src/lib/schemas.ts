import { z } from 'zod';

export const idParam = z.coerce.number().int().positive();

// A real calendar date (rejects 2026-02-31) within a sane range, so day loops stay small.
export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'invalidDate')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    const year = Number(value.slice(0, 4));
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && year >= 2000 && year <= 2100;
  }, 'invalidDate');

// Any length (Oat): just not empty.
export const passwordSchema = z.string().min(1, 'passwordTooShort');

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'usernameTooShort')
  .max(50)
  .regex(/^[a-zA-Z0-9._-]+$/, 'usernameChars');

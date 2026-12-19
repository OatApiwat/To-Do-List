import type { z } from 'zod';
import { isMessageKey } from '../lib/i18n.js';
import { HttpError } from './errorHandler.js';

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    // Our schemas use message keys; zod's built-in English messages become a translated generic one.
    if (isMessageKey(issue.message)) throw new HttpError(400, issue.message);
    throw new HttpError(400, 'invalidInput', { field: issue.path.join('.') || '-' });
  }
  return result.data;
}

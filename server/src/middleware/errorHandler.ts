import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler } from 'express';
import { requestLang, translate, type MessageKey } from '../lib/i18n.js';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: MessageKey | (string & {}),
    public params: Record<string, string | number> = {},
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const lang = requestLang(req);
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // P2025: record to update/delete not found. P2003: foreign key still referenced.
    if (err.code === 'P2025') return res.status(404).json({ error: translate('notFound', lang), code: 'notFound' });
    if (err.code === 'P2003') {
      // On delete the row is still referenced; on create/update a referenced id does not exist.
      const deleting = req.method === 'DELETE';
      const code = deleting ? 'inUse' : 'invalidReference';
      return res.status(deleting ? 409 : 400).json({ error: translate(code, lang), code });
    }
    if (err.code === 'P2002') return res.status(409).json({ error: translate('duplicate', lang), code: 'duplicate' });
  }
  // body-parser marks its own errors (bad JSON, body too large) with a 4xx status.
  const parserStatus = !(err instanceof HttpError) && err?.expose && Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? (err.status as number) : null;
  const status = err instanceof HttpError ? err.status : (parserStatus ?? 500);
  if (status === 500) console.error(err);
  const message = status === 500 ? 'serverError' : parserStatus ? (parserStatus === 413 ? 'bodyTooLarge' : 'badRequest') : err.message;
  // `code` is the untranslated key so the client can react to specific errors.
  res.status(status).json({ error: translate(message, lang, err instanceof HttpError ? err.params : {}), code: message });
};

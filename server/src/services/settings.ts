import { prisma } from '../db.js';

/** App-wide settings with their defaults; stored rows in app_settings override them. */
export const defaultSettings = {
  /** Anyone can create their own (USER) account from the sign-in page. Off until an admin opens it. */
  allowRegistration: false,
};
export type AppSettings = typeof defaultSettings;

export async function getSettings(): Promise<AppSettings> {
  const rows = await prisma.appSetting.findMany();
  const settings = { ...defaultSettings };
  for (const row of rows) {
    if (row.key in settings && typeof row.value === typeof settings[row.key as keyof AppSettings]) {
      (settings as Record<string, unknown>)[row.key] = row.value;
    }
  }
  return settings;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  await prisma.$transaction(
    Object.entries(patch).map(([key, value]) =>
      prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } }),
    ),
  );
  return getSettings();
}

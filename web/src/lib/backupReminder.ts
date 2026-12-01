/**
 * Напоминание о резервной копии.
 *
 * Проекты живут только в IndexedDB этого браузера, а пароль единственного администратора восстановить нельзя.
 * Поэтому, если после последних правок проект давно не выгружался в JSON, на странице проектов
 * показывается напоминание со ссылками на скачивание копии.
 */

export const BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

const LAST_CHANGE_KEY = 'va-last-change-at';
const SNOOZE_KEY = 'va-backup-snooze-until';
export const backupKey = (projectId: number) => `va-backup-${projectId}`;

export interface ReminderInput {
  now: number;
  /** Время последней сохранённой правки в любом проекте (0 — правок не было). */
  lastChangeAt: number;
  /** До какого момента пользователь отложил напоминание. */
  snoozeUntil: number;
  projects: { id: number; name: string; createdAt: number; backupAt: number | null }[];
}

/**
 * Проекты, которым нужна копия: после последней копии были правки, и с последней копии
 * (или с создания проекта, если копии не было) прошло больше недели.
 */
export function projectsNeedingBackup({ now, lastChangeAt, snoozeUntil, projects }: ReminderInput) {
  if (now < snoozeUntil || lastChangeAt === 0) return [];
  return projects.filter((p) => {
    const since = p.backupAt ?? p.createdAt;
    return (p.backupAt ?? 0) < lastChangeAt && now - since > BACKUP_INTERVAL_MS;
  });
}

const readNumber = (key: string): number | null => {
  try {
    const v = localStorage.getItem(key);
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: number) => {
  try { localStorage.setItem(key, String(value)); } catch { /* хранилище недоступно — напоминание просто не запомнится */ }
};

export const markChanged = (now = Date.now()) => write(LAST_CHANGE_KEY, now);
export const snoozeBackupReminder = (now = Date.now()) => write(SNOOZE_KEY, now + SNOOZE_MS);
export const readBackupAt = (projectId: number) => readNumber(backupKey(projectId));
export const readReminderState = () => ({ lastChangeAt: readNumber(LAST_CHANGE_KEY) ?? 0, snoozeUntil: readNumber(SNOOZE_KEY) ?? 0 });

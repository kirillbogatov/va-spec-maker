import { describe, expect, it } from 'vitest';
import { BACKUP_INTERVAL_MS, projectsNeedingBackup } from './backupReminder';

const DAY = 24 * 60 * 60 * 1000;
const now = 100 * DAY;
const base = { now, snoozeUntil: 0 };

describe('projectsNeedingBackup', () => {
  it('asks for a copy when there were edits after the last copy more than a week ago', () => {
    const projects = [
      { id: 1, name: 'Старая копия', createdAt: 0, backupAt: now - 10 * DAY },
      { id: 2, name: 'Свежая копия', createdAt: 0, backupAt: now - 2 * DAY },
      { id: 3, name: 'Без копии', createdAt: 0, backupAt: null },
    ];
    expect(projectsNeedingBackup({ ...base, lastChangeAt: now - DAY, projects }).map((p) => p.id)).toEqual([1, 3]);
  });

  it('stays silent without edits, after a copy newer than the edits, for new projects and while snoozed', () => {
    const old = { id: 1, name: 'P', createdAt: 0, backupAt: now - 10 * DAY };
    expect(projectsNeedingBackup({ ...base, lastChangeAt: 0, projects: [old] })).toEqual([]);
    expect(projectsNeedingBackup({ ...base, lastChangeAt: now - 11 * DAY, projects: [old] })).toEqual([]);
    const fresh = { id: 2, name: 'Новый', createdAt: now - BACKUP_INTERVAL_MS + DAY, backupAt: null };
    expect(projectsNeedingBackup({ ...base, lastChangeAt: now - 1000, projects: [fresh] })).toEqual([]);
    expect(projectsNeedingBackup({ now, snoozeUntil: now + DAY, lastChangeAt: now - DAY, projects: [old] })).toEqual([]);
  });
});

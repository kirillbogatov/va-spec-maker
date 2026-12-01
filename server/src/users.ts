import path from 'node:path';
import type { UserRecord, UserStore } from '@va/core';
import { createQueue, readIfExists, writeAtomic } from './files.ts';

/**
 * Учётные записи сервера — отдельный файл users.json рядом с базой проектов.
 * В файле только хеши паролей и сессий. Если потерян пароль единственного администратора,
 * достаточно остановить сервер и удалить users.json: проекты останутся, вход настроится заново.
 */
export async function openUserStore(dataDir: string): Promise<UserStore> {
  const file = path.join(dataDir, 'users.json');
  const raw = await readIfExists(file);
  let users: UserRecord[] = raw ? (JSON.parse(new TextDecoder().decode(raw)) as UserRecord[]) : [];
  const queue = createQueue();
  // Новый список строится внутри очереди: две правки подряд не затирают друг друга.
  const save = (change: (current: UserRecord[]) => UserRecord[]) => queue(async () => {
    const next = change(users);
    await writeAtomic(file, JSON.stringify(next, null, 2));
    users = next;
  });
  return {
    all: async () => users.map((u) => ({ ...u })),
    put: (u) => save((current) => [...current.filter((x) => x.id !== u.id), u]),
    remove: (id) => save((current) => current.filter((x) => x.id !== id)),
  };
}

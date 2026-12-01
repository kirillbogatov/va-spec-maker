import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createApp, openDb, seedDemo, type App, type AppResponse, type Db } from '@va/core';
import { createQueue, readIfExists, writeAtomic } from './files.ts';

export interface ProjectStoreOptions {
  dataDir: string;
  /** Сколько суточных копий базы хранить в data/backups (0 — не делать копии). */
  backupKeep?: number;
}

export interface CallOptions { expected?: unknown }

const DB_FILE = 'projects.sqlite';
const DAY = 24 * 60 * 60 * 1000;

const totalChanges = (db: Db): number => Number(db.prepare('SELECT total_changes() AS n').get()?.n ?? 0);

/**
 * База проектов на сервере: тот же SQLite ядра, что и в браузере, но файл лежит на диске.
 * Запросы выполняются по одному. Изменение записывается в файл до ответа клиенту;
 * если запрос завершился ошибкой, частичные правки в памяти откатываются к записанной версии.
 */
export async function openProjectStore({ dataDir, backupKeep = 14 }: ProjectStoreOptions) {
  const file = path.join(dataDir, DB_FILE);
  const backupDir = path.join(dataDir, 'backups');
  const queue = createQueue();

  let saved = await readIfExists(file);
  let db = await openDb({ data: saved });
  let app: App = createApp(db);

  const reopen = async () => {
    db.close();
    db = await openDb({ data: saved });
    app = createApp(db);
  };

  /** Раз в сутки перед записью сохраняет копию текущего файла; старые копии сверх лимита удаляются. */
  const backup = async () => {
    if (backupKeep <= 0 || !saved) return;
    await fs.mkdir(backupDir, { recursive: true });
    const names = (await fs.readdir(backupDir)).filter((n) => n.endsWith('.sqlite')).sort();
    const last = names.at(-1);
    const lastTime = last ? (await fs.stat(path.join(backupDir, last))).mtimeMs : 0;
    if (Date.now() - lastTime < DAY) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await writeAtomic(path.join(backupDir, `projects-${stamp}.sqlite`), saved);
    const all = (await fs.readdir(backupDir)).filter((n) => n.endsWith('.sqlite')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - backupKeep))) await fs.rm(path.join(backupDir, old), { force: true });
  };

  const persist = async () => {
    const bytes = db.serialize();
    await backup();
    await writeAtomic(file, bytes);
    saved = bytes;
  };

  // Новая база (или база после миграций схемы) записывается сразу.
  if (!saved) await persist();

  return {
    file,

    /** Выполняет запрос к API ядра. Для правок с expected сначала сверяет текущую версию ресурса. */
    call(method: string, url: string, body: unknown, options: CallOptions = {}): Promise<AppResponse> {
      return queue(async () => {
        if ('expected' in options) {
          const current = await app.handle({ method: 'GET', url });
          if (current.status >= 400 || JSON.stringify(current.body) !== JSON.stringify(options.expected)) {
            return {
              status: 409, headers: {}, body: {
                error: 'edit_conflict', message: 'Сценарий изменён другим пользователем или в другой вкладке. Ваш черновик сохранён в редакторе. Выберите, какую версию оставить.',
                details: { current: current.status < 400 ? current.body : null },
              },
            };
          }
        }
        const before = totalChanges(db);
        let response: AppResponse;
        try {
          response = await app.handle({ method, url, body });
        } catch (e) {
          await reopen();
          throw e;
        }
        if (totalChanges(db) === before) return response;
        if (method !== 'GET' && response.status < 400) {
          try {
            await persist();
          } catch (e) {
            // Не удалось записать: в памяти не должно остаться правки, которой нет на диске.
            await reopen();
            throw e;
          }
        } else {
          await reopen();
        }
        return response;
      });
    },

    /** Добавляет демо-проект; возвращает его id. */
    addDemo(): Promise<number> {
      return queue(async () => {
        try {
          const id = await seedDemo(app);
          await persist();
          return id;
        } catch (e) {
          await reopen();
          throw e;
        }
      });
    },

    close(): Promise<void> {
      return queue(async () => db.close());
    },
  };
}

export type ProjectStore = Awaited<ReturnType<typeof openProjectStore>>;

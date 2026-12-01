import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openProjectStore } from './projects.ts';
import { createVaServer } from './server.ts';
import { openUserStore } from './users.ts';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const env = process.env;

const port = Number(env.PORT ?? 8080);
const host = env.HOST ?? '0.0.0.0';
const dataDir = path.resolve(env.DATA_DIR ?? path.join(repo, 'data'));
const staticDir = path.resolve(env.STATIC_DIR ?? path.join(repo, 'web/dist-server'));
const backupKeep = Number(env.BACKUP_KEEP ?? 14);
const secureCookie = env.COOKIE_SECURE === '1' ? true : env.COOKIE_SECURE === '0' ? false : 'auto';

const projects = await openProjectStore({ dataDir, backupKeep });
const users = await openUserStore(dataDir);
const server = createVaServer({ projects, users, staticDir, secureCookie });

server.listen(port, host, () => {
  console.log(`VA Spec Maker: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  console.log(`Данные: ${dataDir}`);
  fs.access(path.join(staticDir, 'index.html')).catch(() => console.warn(`Клиент не найден в ${staticDir}: выполните npm run build:server`));
});

// Остановка: новые запросы не принимаются, начатая запись в файл завершается.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void projects.close().then(() => process.exit(0));
  });
}

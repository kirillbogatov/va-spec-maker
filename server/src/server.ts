import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AuthError, createAuth, type AppResponse, type Role, type Session, type UserStore } from '@va/core';
import type { ProjectStore } from './projects.ts';

export interface ServerOptions {
  projects: ProjectStore;
  users: UserStore;
  /** Каталог собранного клиента (npm run build:server). Без него сервер отдаёт только API. */
  staticDir?: string;
  /** Ставить ли куке флаг Secure: true, false или 'auto' (по протоколу запроса и X-Forwarded-Proto). */
  secureCookie?: boolean | 'auto';
  /** Ограничение размера тела запроса в байтах. */
  maxBody?: number;
  /** Параметры входа (для тестов можно ускорить хеширование). */
  authOptions?: { iterations?: number; failDelayMs?: number };
}

const COOKIE = 'va_session';
const SESSION_DAYS = 30;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;

/** Ответ с понятной пользователю ошибкой в том же формате, что у ядра. */
class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
};

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function readSession(req: IncomingMessage): Session | null {
  const raw = parseCookies(req.headers.cookie)[COOKIE];
  if (!raw) return null;
  try {
    const value = decodeURIComponent(raw);
    const i = value.indexOf(':');
    return i > 0 ? { userId: value.slice(0, i), token: value.slice(i + 1) } : null;
  } catch {
    return null;
  }
}

function isHttps(req: IncomingMessage): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  return forwarded === 'https' || Boolean((req.socket as { encrypted?: boolean }).encrypted);
}

async function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'too_large', 'Слишком большой запрос');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'bad_json', 'Тело запроса должно быть JSON');
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}): void {
  res.writeHead(status, { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * Ответ ядра переносится в HTTP без потерь: заголовок X-VA-Body говорит клиенту,
 * как восстановить тело — JSON-значение, строка как есть или двоичный файл.
 */
async function sendApp(res: ServerResponse, r: AppResponse, extra: Record<string, string | string[]>): Promise<void> {
  const headers: Record<string, string | string[]> = { ...r.headers, ...extra, 'cache-control': 'no-store' };
  const body = r.body;
  if (r.status === 204 || body === undefined) {
    res.writeHead(r.status, { ...headers, 'x-va-body': 'empty' });
    res.end();
  } else if (body instanceof Blob) {
    res.writeHead(r.status, { 'content-type': body.type || 'application/octet-stream', ...headers, 'x-va-body': 'blob' });
    res.end(Buffer.from(await body.arrayBuffer()));
  } else if (body instanceof Uint8Array) {
    res.writeHead(r.status, { 'content-type': 'application/octet-stream', ...headers, 'x-va-body': 'blob' });
    res.end(Buffer.from(body));
  } else if (typeof body === 'string' && r.headers['content-type']) {
    res.writeHead(r.status, { ...headers, 'x-va-body': 'text' });
    res.end(body);
  } else {
    res.writeHead(r.status, { ...headers, 'content-type': 'application/json; charset=utf-8', 'x-va-body': 'json' });
    res.end(JSON.stringify(body));
  }
}

export function createVaServer({ projects, users, staticDir, secureCookie = 'auto', maxBody = 64 * 1024 * 1024, authOptions = {} }: ServerOptions): Server {
  const failures = new Map<string, { count: number; since: number }>();

  const limited = (key: string) => {
    const f = failures.get(key);
    if (!f) return false;
    if (Date.now() - f.since > LOGIN_WINDOW_MS) {
      failures.delete(key);
      return false;
    }
    return f.count >= LOGIN_MAX_FAILS;
  };
  const fail = (key: string) => {
    const f = failures.get(key);
    if (!f || Date.now() - f.since > LOGIN_WINDOW_MS) failures.set(key, { count: 1, since: Date.now() });
    else f.count++;
  };

  /** Вход в рамках одного запроса: сессия берётся из куки, новая сессия записывается в Set-Cookie. */
  function authFor(req: IncomingMessage) {
    const cookies: string[] = [];
    const secure = secureCookie === 'auto' ? isHttps(req) : secureCookie;
    const attrs = `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
    const auth = createAuth({
      users,
      ...authOptions,
      session: {
        get: () => readSession(req),
        set: (s) => {
          cookies.push(s
            ? `${COOKIE}=${encodeURIComponent(`${s.userId}:${s.token}`)}; ${attrs}; Max-Age=${SESSION_DAYS * 24 * 3600}`
            : `${COOKIE}=; ${attrs}; Max-Age=0`);
        },
      },
    });
    return { auth, cookies };
  }

  async function handleAuth(req: IncomingMessage, res: ServerResponse, sub: string, ip: string): Promise<void> {
    const { auth, cookies } = authFor(req);
    const method = req.method ?? 'GET';
    const body = (method === 'GET' ? undefined : await readBody(req, maxBody)) as Record<string, string> | undefined;
    const reply = (status: number, value: unknown) => sendJson(res, status, value, cookies.length ? { 'set-cookie': cookies } : {});
    const userMatch = /^users\/([^/]+)(\/password)?$/.exec(sub);

    if (method === 'GET' && sub === 'state') return reply(200, { user: await auth.restoreSession(), hasUsers: await auth.hasUsers() });
    if (method === 'POST' && sub === 'setup') return reply(200, await auth.createFirstAdmin(String(body?.login ?? ''), String(body?.password ?? '')));
    if (method === 'POST' && sub === 'login') {
      // Счётчик по адресу и логину: за общим прокси один подбирающий пароль не блокирует вход остальным.
      const key = `${ip}|${String(body?.login ?? '').trim().toLowerCase()}`;
      if (limited(key)) throw new HttpError(429, 'too_many_attempts', 'Слишком много неудачных попыток входа. Попробуйте через 15 минут.');
      try {
        return reply(200, await auth.login(String(body?.login ?? ''), String(body?.password ?? '')));
      } catch (e) {
        if (e instanceof AuthError) fail(key);
        throw e;
      }
    }
    if (method === 'POST' && sub === 'logout') {
      await auth.logout();
      return reply(200, { ok: true });
    }
    if (method === 'PATCH' && sub === 'profile') return reply(200, await auth.updateProfile(String(body?.login ?? ''), String(body?.email ?? '')));
    if (method === 'POST' && sub === 'password') {
      await auth.changePassword(String(body?.oldPassword ?? ''), String(body?.newPassword ?? ''));
      return reply(200, { ok: true });
    }
    if (method === 'GET' && sub === 'users') return reply(200, await auth.listUsers());
    if (method === 'POST' && sub === 'users') {
      return reply(200, await auth.addUser(String(body?.login ?? ''), String(body?.password ?? ''), (body?.role === 'admin' ? 'admin' : 'user') as Role));
    }
    if (userMatch) {
      const id = decodeURIComponent(userMatch[1]);
      if (method === 'PUT' && userMatch[2]) {
        await auth.resetPassword(id, String(body?.password ?? ''));
        return reply(200, { ok: true });
      }
      if (method === 'PATCH' && !userMatch[2]) {
        await auth.setRole(id, body?.role === 'admin' ? 'admin' : 'user');
        return reply(200, { ok: true });
      }
      if (method === 'DELETE' && !userMatch[2]) {
        await auth.deleteUser(id);
        return reply(200, { ok: true });
      }
    }
    throw new HttpError(404, 'not_found', 'Ресурс не найден');
  }

  async function handleApi(req: IncomingMessage, res: ServerResponse, url: string): Promise<void> {
    const { auth, cookies } = authFor(req);
    if (!(await auth.restoreSession())) throw new HttpError(401, 'unauthorized', 'Сессия истекла, войдите заново');
    const method = req.method ?? 'GET';
    const extra: Record<string, string[]> = cookies.length ? { 'set-cookie': cookies } : {};

    if (method === 'POST' && url === '/api/demo-project') {
      return sendJson(res, 200, { id: await projects.addDemo() }, extra);
    }
    let body = method === 'GET' ? undefined : await readBody(req, maxBody);
    let options = {};
    // Правка с проверкой версии: клиент присылает и тело, и версию, из которой построен черновик.
    if (req.headers['x-va-expected'] === '1' && body && typeof body === 'object') {
      const envelope = body as { body?: unknown; expected?: unknown };
      options = { expected: envelope.expected };
      body = envelope.body;
    }
    await sendApp(res, await projects.call(method, url, body, options), extra);
  }

  async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    if (!staticDir) throw new HttpError(404, 'not_found', 'Клиент не собран: выполните npm run build:server');
    const root = path.resolve(staticDir);
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      throw new HttpError(400, 'bad_path', 'Некорректный путь');
    }
    const target = path.resolve(root, '.' + rel);
    const inside = target === root || target.startsWith(root + path.sep);
    let file = inside ? target : path.join(root, 'index.html');
    let stat = await fs.stat(file).catch(() => null);
    // Адреса страниц приложения (/projects/1/...) отдаются как index.html: маршруты разбирает клиент.
    if (!stat || stat.isDirectory()) {
      file = path.join(root, 'index.html');
      stat = await fs.stat(file).catch(() => null);
      if (!stat) throw new HttpError(404, 'not_found', 'Клиент не собран: выполните npm run build:server');
    }
    const ext = path.extname(file).toLowerCase();
    const immutable = rel.startsWith('/assets/');
    res.writeHead(200, {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'content-length': stat.size,
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(await fs.readFile(file));
  }

  return createServer((req, res) => {
    const url = req.url ?? '/';
    const pathname = url.split('?')[0];
    const ip = req.socket.remoteAddress ?? '';
    const method = req.method ?? 'GET';
    (async () => {
      if (pathname === '/api/health') return sendJson(res, 200, { ok: true });
      if (pathname.startsWith('/api/')) {
        // Правки только из своего клиента: чужая страница не может добавить этот заголовок без CORS.
        if (method !== 'GET' && method !== 'HEAD' && req.headers['x-va-client'] !== '1') {
          throw new HttpError(403, 'forbidden', 'Запрос отклонён');
        }
        if (pathname.startsWith('/api/auth/')) return handleAuth(req, res, pathname.slice('/api/auth/'.length), ip);
        return handleApi(req, res, url);
      }
      if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');
      return serveStatic(req, res, pathname);
    })().catch((e: unknown) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (e instanceof HttpError) return sendJson(res, e.status, { error: e.code, message: e.message });
      if (e instanceof AuthError) {
        const status = e.message.startsWith('Сессия') ? 401 : e.message.startsWith('Нужны права') ? 403 : 400;
        return sendJson(res, status, { error: status === 401 ? 'unauthorized' : 'auth', message: e.message });
      }
      console.error(e);
      sendJson(res, 500, { error: 'internal', message: 'Внутренняя ошибка сервера' });
    });
  });
}

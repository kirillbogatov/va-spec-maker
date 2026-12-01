import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openProjectStore, type ProjectStore } from '../src/projects.ts';
import { createVaServer } from '../src/server.ts';
import { openUserStore } from '../src/users.ts';

let dataDir: string;
let staticDir: string;
let server: Server;
let projects: ProjectStore;
let base: string;

async function start() {
  projects = await openProjectStore({ dataDir, backupKeep: 2 });
  const users = await openUserStore(dataDir);
  server = createVaServer({ projects, users, staticDir, authOptions: { iterations: 1000, failDelayMs: 0 } });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function stop() {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await projects.close();
}

/** Простой клиент с кукой, как у браузера. */
function client() {
  let cookie = '';
  const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'x-va-client': '1', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.getSetCookie()[0];
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return r;
  };
  return { call, json: async (method: string, url: string, body?: unknown) => (await call(method, url, body)).json() };
}

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'va-server-'));
  staticDir = path.join(dataDir, 'static');
  await mkdir(path.join(staticDir, 'assets'), { recursive: true });
  await writeFile(path.join(staticDir, 'index.html'), '<!doctype html><title>VA</title>');
  await writeFile(path.join(staticDir, 'assets', 'app.js'), 'console.log(1)');
  await start();
});

afterEach(async () => {
  await stop();
  await rm(dataDir, { recursive: true, force: true });
});

describe('server mode', () => {
  it('requires a session for project API and lets the first user become admin', async () => {
    const c = client();
    expect((await c.call('GET', '/api/projects')).status).toBe(401);
    expect(await c.json('GET', '/api/auth/state')).toEqual({ user: null, hasUsers: false });
    const admin = await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    expect(admin).toMatchObject({ login: 'admin', role: 'admin' });
    expect((await c.call('GET', '/api/projects')).status).toBe(200);
    expect((await client().call('POST', '/api/auth/setup', { login: 'other', password: 'password1' })).status).toBe(400);
  });

  it('rejects writes without the client header', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const r = await c.call('POST', '/api/projects', { name: 'X' }, { 'x-va-client': '' });
    expect(r.status).toBe(403);
  });

  it('keeps projects in a file that survives a restart', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const created = await c.json('POST', '/api/projects', { name: 'Сервер', description: '' });
    expect(created.name).toBe('Сервер');

    await stop();
    await start();
    const list = await c.json('GET', '/api/projects');
    expect(list.map((p: { name: string }) => p.name)).toContain('Сервер');
    expect((await readdir(dataDir)).sort()).toEqual(expect.arrayContaining(['projects.sqlite', 'users.json']));
    expect(await readFile(path.join(dataDir, 'users.json'), 'utf8')).not.toContain('password1');
  });

  it('shares data between users and lets admin manage them', async () => {
    const admin = client();
    await admin.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    await admin.json('POST', '/api/projects', { name: 'Общий' });
    const added = await admin.json('POST', '/api/auth/users', { login: 'anna', password: 'password2', role: 'user' });

    const anna = client();
    expect((await anna.call('POST', '/api/auth/login', { login: 'anna', password: 'wrong-pass' })).status).toBe(400);
    expect(await anna.json('POST', '/api/auth/login', { login: 'anna', password: 'password2' })).toMatchObject({ login: 'anna', role: 'user' });
    expect((await anna.json('GET', '/api/projects')).map((p: { name: string }) => p.name)).toContain('Общий');
    expect((await anna.call('GET', '/api/auth/users')).status).toBe(403);

    expect((await admin.call('DELETE', `/api/auth/users/${added.id}`)).status).toBe(200);
    expect((await anna.call('GET', '/api/projects')).status).toBe(401);
  });

  it('logs out and clears the cookie', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    await c.call('POST', '/api/auth/logout');
    expect((await c.call('GET', '/api/projects')).status).toBe(401);
    expect(await c.json('GET', '/api/auth/state')).toEqual({ user: null, hasUsers: true });
  });

  it('limits repeated failed logins', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const other = client();
    for (let i = 0; i < 10; i++) await other.call('POST', '/api/auth/login', { login: 'admin', password: 'bad-password' });
    expect((await other.call('POST', '/api/auth/login', { login: 'admin', password: 'password1' })).status).toBe(429);
  });

  it('answers a stale scenario edit with 409 and keeps the stored version', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const { id: pid } = await c.json('POST', '/api/projects', { name: 'P' });
    const scenario = await c.json('POST', `/api/projects/${pid}/scenarios`, { name: 'S' });
    const url = `/api/scenarios/${scenario.id}/changelog`;
    const current = await c.json('GET', url);
    const ok = await c.call('PUT', url, { body: { rows: current }, expected: current }, { 'x-va-expected': '1' });
    expect(ok.status).toBe(200);
    const stale = await c.call('PUT', url, { body: { rows: [] }, expected: [{ id: -1 }] }, { 'x-va-expected': '1' });
    expect(stale.status).toBe(409);
    expect((await stale.json()).error).toBe('edit_conflict');
  });

  it('rolls back a failed write instead of saving half of it', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const { id: pid } = await c.json('POST', '/api/projects', { name: 'Один' });
    const file = path.join(dataDir, 'projects.sqlite');
    const before = await readFile(file);
    const bad = await c.call('POST', `/api/projects/${pid}/scenarios`, { name: 'S', template_id: 999 });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(Buffer.compare(before, await readFile(file))).toBe(0);
    expect(await c.json('GET', `/api/projects/${pid}/scenarios`)).toEqual([]);
  });

  it('passes exports through as files and adds the demo project', async () => {
    const c = client();
    await c.json('POST', '/api/auth/setup', { login: 'admin', password: 'password1' });
    const { id } = await c.json('POST', '/api/demo-project');
    expect(id).toBeGreaterThan(0);
    const docx = await c.call('GET', `/api/projects/${id}/export?format=docx`);
    expect(docx.status).toBe(200);
    expect(docx.headers.get('x-va-body')).toBe('blob');
    expect(docx.headers.get('content-disposition')).toContain("filename*=UTF-8''");
    const bytes = new Uint8Array(await docx.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]); // ZIP
    const md = await c.call('GET', `/api/projects/${id}/export?format=md`);
    expect(md.headers.get('x-va-body')).toBe('text');
  });

  it('serves the client with SPA fallback and blocks path traversal', async () => {
    expect(await (await fetch(base + '/projects/1/intents')).text()).toContain('<title>VA</title>');
    const asset = await fetch(base + '/assets/app.js');
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect(await (await fetch(base + '/..%2F..%2Fetc%2Fpasswd')).text()).toContain('<title>VA</title>');
  });
});

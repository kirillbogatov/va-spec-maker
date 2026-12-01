import { AuthError, type PublicUser, type Role } from '@/lib/auth';
import { serverFetch } from '@/lib/storageMode';

/** Вход через сервер: те же методы, что у локального createAuth, но проверка паролей и сессии — на сервере. */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await serverFetch(method, `/api/auth/${path}`, body);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new AuthError((data as { message?: string }).message ?? 'Сервер недоступен');
  return data as T;
}

let state: Promise<{ user: PublicUser | null; hasUsers: boolean }> | undefined;
const readState = () => (state ??= call<{ user: PublicUser | null; hasUsers: boolean }>('GET', 'state').finally(() => { state = undefined; }));

export const remoteAuth = {
  hasUsers: async () => (await readState()).hasUsers,
  restoreSession: async () => (await readState()).user,
  createFirstAdmin: (login: string, password: string) => call<PublicUser>('POST', 'setup', { login, password }),
  login: (login: string, password: string) => call<PublicUser>('POST', 'login', { login, password }),
  updateProfile: (login: string, email: string) => call<PublicUser>('PATCH', 'profile', { login, email }),
  logout: async () => { await call('POST', 'logout'); },
  changePassword: async (oldPassword: string, newPassword: string) => { await call('POST', 'password', { oldPassword, newPassword }); },
  listUsers: () => call<PublicUser[]>('GET', 'users'),
  addUser: (login: string, password: string, role: Role = 'user') => call<PublicUser>('POST', 'users', { login, password, role }),
  resetPassword: async (userId: string, newPassword: string) => { await call('PUT', `users/${encodeURIComponent(userId)}/password`, { password: newPassword }); },
  setRole: async (userId: string, role: Role) => { await call('PATCH', `users/${encodeURIComponent(userId)}`, { role }); },
  deleteUser: async (userId: string) => { await call('DELETE', `users/${encodeURIComponent(userId)}`); },
};

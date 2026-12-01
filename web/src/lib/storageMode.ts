/**
 * Где хранятся данные. Сборка по умолчанию держит всё в браузере (IndexedDB).
 * Сборка `npm run build:server` (режим Vite `server`) работает через сервер `server/`:
 * проекты и учётные записи лежат в файлах на сервере и общие для всех пользователей.
 */
export const SERVER = import.meta.env.MODE === 'server' || import.meta.env.VITE_STORAGE === 'server';

/** Событие: сервер ответил, что сессии больше нет (вышли в другой вкладке, удалили пользователя). */
export const SESSION_EXPIRED = 'va-session-expired';

/** Адрес API с учётом BASE_PATH сборки. */
export const apiUrl = (url: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + url;

/** Запрос к серверу; заголовок X-VA-Client обязателен для изменений (защита от подделки запросов с чужих страниц). */
export async function serverFetch(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const r = await fetch(apiUrl(url), {
    method,
    credentials: 'same-origin',
    headers: { 'x-va-client': '1', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
  return r;
}

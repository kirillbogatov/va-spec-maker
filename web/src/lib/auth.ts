// Логика входа общая для браузера и сервера, поэтому живёт в ядре.
export { AuthError, createAuth, memorySessionStore, memoryUserStore } from '@va/core';
export type { Auth, PublicUser, Role, Session, SessionStore, UserRecord, UserStore } from '@va/core';

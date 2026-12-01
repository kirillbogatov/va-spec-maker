export { createApp } from './app';
export { normalizeTaskLinks, parseTextLinks } from './text-links';
export type { App, AppRequest, AppResponse } from './app';
export { openDb } from './db';
export type { Db } from './sqlite';
export { seedDemo, DEMO_NAME, ensureDemoBranches, retainSingleDemoChange } from './demo';
export { dumpProject, importProject } from './project-dump';
export { stem, normalizeText, phraseKey, findSlotMatches, findSlots } from './stem';
export type { SlotMatch } from './stem';
export { matchKeywords } from './keywords';
import type { TableDef as DocxTableDef } from './export/tables';
/** Библиотека docx грузится отдельным чанком только при выгрузке в Word. */
export const renderTableDocx = async (title: string, table: DocxTableDef): Promise<Blob> => (await import('./export/docx')).renderTableDocx(title, table);
export type { Cell, TableDef } from './export/tables';
export type { KeywordDef } from './keywords';

export { convertScenarioDocument } from './document-import';
export { AuthError, createAuth, memorySessionStore, memoryUserStore } from './auth';
export type { Auth, PublicUser, Role, Session, SessionStore, UserRecord, UserStore } from './auth';

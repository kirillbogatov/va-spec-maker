import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { openDb } from '../src/db';
import { seedDemo } from '../src/demo';
import { jsonTransition, SPEC_JSON_FORMAT, SPEC_JSON_VERSION } from '../src/export/json';

async function demo() {
  const db = await openDb();
  const app = createApp(db);
  const pid = await seedDemo(app);
  const get = async (url: string) => {
    const r = await app.handle({ method: 'GET', url });
    expect(r.status, url).toBe(200);
    return r;
  };
  return { db, app, pid, get };
}

describe('машиночитаемая спецификация (FR-68)', () => {
  it('выгружает проект: версия формата, словари и вкладки сценариев', async () => {
    const { pid, get } = await demo();
    const r = await get(`/api/projects/${pid}/export?format=json`);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(r.headers['content-disposition']).toMatch(/\.spec\.json$/);
    const spec = JSON.parse(r.body as string);
    expect(spec).toMatchObject({ format: SPEC_JSON_FORMAT, version: SPEC_JSON_VERSION, kind: 'project', lang: 'ru' });
    expect(Number.isNaN(Date.parse(spec.generatedAt))).toBe(false);
    expect(spec.intents.length).toBeGreaterThan(0);
    expect(spec.prompts.length).toBeGreaterThan(0);
    expect(spec.parts.length).toBeGreaterThan(0);
    expect(spec.parts.every((p: { scenario?: string }) => typeof p.scenario === 'string')).toBe(true);
    const transitions = spec.parts.flatMap((p: { transitions: unknown[] }) => p.transitions);
    expect(transitions.length).toBeGreaterThan(0);
    for (const t of transitions) {
      expect(typeof t.from).toBe('string');
      expect(Array.isArray(t.to)).toBe(true);
      expect(['all', 'any']).toContain(t.conditionMode);
    }
    // В этой версии глобальных переходов нет: поле есть, но пустое — формат общий с ATOM.
    expect(spec.parts.every((p: { globalTransitions: unknown[] }) => p.globalTransitions.length === 0)).toBe(true);
    // Каждый интент перехода есть в словаре выгрузки.
    const intentNames = new Set(spec.intents.map((i: { name: string }) => i.name));
    for (const t of transitions) if (t.intent) expect(intentNames.has(t.intent), t.intent).toBe(true);
  });

  it('выгружает сценарий с названием проекта и общей информацией сценария', async () => {
    const { db, pid, get } = await demo();
    const sc = db.prepare('SELECT id, name FROM scenarios WHERE project_id = ? AND is_template = 0 ORDER BY id').get(pid) as { id: number; name: string };
    const project = db.prepare('SELECT name FROM projects WHERE id = ?').get(pid) as { name: string };
    const r = await get(`/api/scenarios/${sc.id}/export?format=json&lang=en`);
    expect(r.headers['content-disposition']).toContain(encodeURIComponent(`${sc.name}.spec.json`));
    const spec = JSON.parse(r.body as string);
    expect(spec).toMatchObject({ kind: 'scenario', lang: 'en', project: { name: project.name }, scenario: { name: sc.name } });
    expect(Array.isArray(spec.scenario.customSections)).toBe(true);
    expect(spec.parts.length).toBeGreaterThan(0);
  });

  it('раскладывает строку перехода: любой интент, «Любое из», несколько состояний и ответов', () => {
    expect(jsonTransition({
      state: 'ST_A', intent: 'Любой интент', request_params: 'p1\n p2 ', condition: 'Любое из:\n[DEP] = 1\nЕсть концепт [ON]',
      prompt: 'PRM_A\nPRM_B', system_action: '', next_states: 'ST_B, ST_C',
    })).toEqual({
      from: 'ST_A', intent: null, anyIntent: true, requestParams: ['p1', 'p2'], conditionMode: 'any',
      conditions: ['[DEP] = 1', 'Есть концепт [ON]'], to: ['ST_B', 'ST_C'], prompts: ['PRM_A', 'PRM_B'], systemActions: [], resultCodes: [],
    });
    expect(jsonTransition({ state: '', intent: 'INT_STOP', request_params: '', condition: '', prompt: null, system_action: 'stop()', next_states: 'END' }, true))
      .toMatchObject({ from: null, intent: 'INT_STOP', anyIntent: false, conditionMode: 'all', conditions: [], to: ['END'], systemActions: ['stop()'] });
  });

  it('отклоняет неизвестный формат с понятной ошибкой', async () => {
    const { app, pid } = await demo();
    const r = await app.handle({ method: 'GET', url: `/api/projects/${pid}/export?format=xml` });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('md, docx или json');
  });
});

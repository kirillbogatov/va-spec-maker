import { STRINGS, type SpecLang } from './i18n';
import type { ProjectSpec, ScenarioDoc, SpecPart, TransitionRow } from './model';

type ChangelogRow = NonNullable<ProjectSpec['changelog']>[number];
type CustomSection = ScenarioDoc['custom_sections'][number];

/**
 * Машиночитаемая выгрузка спецификации (FR-68).
 *
 * Тот же состав, что у DOCX/MD, но без вёрстки: списки — массивами, ссылки на объекты — по названиям,
 * «любой интент» и режим условий — отдельными полями. Схема: docs/spec-json.schema.json.
 * Формат версионируется: несовместимые изменения увеличивают SPEC_JSON_VERSION.
 * Формат общий с ATOM VA Spec Maker; полей, которых в этой версии нет (глобальные переходы, коды результатов,
 * сущности сценария, режим работы), выгрузка содержит пустыми, а ключевые слова интентов — в поле keywords.
 */
export const SPEC_JSON_FORMAT = 'va-spec-maker/spec';
export const SPEC_JSON_VERSION = 1;

export interface JsonTransition {
  /** Исходное состояние; у глобального перехода — null. */
  from: string | null;
  /** Интент-триггер; null вместе с anyIntent: true — «любой интент сценария». */
  intent: string | null;
  anyIntent: boolean;
  requestParams: string[];
  conditionMode: 'all' | 'any';
  conditions: string[];
  to: string[];
  /** Ответы, действия и коды результата берутся из состояния-назначения. */
  prompts: string[];
  systemActions: string[];
  resultCodes: string[];
}

export interface JsonPart {
  scenario?: string;
  title: string;
  description: string;
  preconditionMode: 'all' | 'any';
  preconditions: string[];
  precondition: string;
  transitions: JsonTransition[];
  globalTransitions: JsonTransition[];
}

export interface JsonSpecBody {
  intents: { name: string; phrases: string[]; patterns: string[]; sourcePhrases: string[]; keywords?: string[][]; entities: { name: string; required: boolean }[] }[];
  entities: { name: string; type: string; rangeMin: string; rangeMax: string; multipleValues: boolean; values: { value: string; synonyms: string[] }[] }[];
  scenarioEntities: { scenario: string; entity: string; followupPrompt: string; required: boolean; isArray: boolean }[];
  prompts: { name: string; fullAnswers: string[]; shortAnswers: string[] }[];
  dependencies: { scenario: string; name: string; type: string; values: string[]; description: string }[];
  changelog: { scenario?: string; date: string; task: string; author: string; description: string }[];
  parts: JsonPart[];
}

export interface JsonScenarioSpec extends JsonSpecBody {
  format: typeof SPEC_JSON_FORMAT;
  version: typeof SPEC_JSON_VERSION;
  kind: 'scenario';
  lang: SpecLang;
  generatedAt: string;
  project: { name: string };
  scenario: { name: string; description: string; mode: string; diagramUrl: string; customSections: CustomSection[] };
}

export interface JsonProjectSpec extends JsonSpecBody {
  format: typeof SPEC_JSON_FORMAT;
  version: typeof SPEC_JSON_VERSION;
  kind: 'project';
  lang: SpecLang;
  generatedAt: string;
  project: { name: string; description: string };
}

const lines = (s: string | null | undefined): string[] => (s ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
/** Те же разделители следующих состояний, что при разборе переходов в model.ts. */
const states = (s: string): string[] => s.split(/[\s,;|]+|->|→/).map((x) => x.trim()).filter(Boolean);
const anyIntentLabels = new Set(Object.values(STRINGS).map((t) => t.anyIntent));
const anyOfLabels = new Set(Object.values(STRINGS).map((t) => t.anyOf));

export function jsonTransition(row: TransitionRow, global = false): JsonTransition {
  const conditions = lines(row.condition);
  const any = conditions.length > 0 && anyOfLabels.has(conditions[0]);
  const anyIntent = row.intent !== null && anyIntentLabels.has(row.intent);
  return {
    from: global ? null : row.state,
    intent: anyIntent ? null : row.intent,
    anyIntent,
    requestParams: lines(row.request_params),
    conditionMode: any ? 'any' : 'all',
    conditions: any ? conditions.slice(1) : conditions,
    to: states(row.next_states),
    prompts: lines(row.prompt),
    systemActions: lines(row.system_action),
    resultCodes: [],
  };
}

const jsonPart = (part: SpecPart): JsonPart => ({
  ...(part.scenario !== undefined ? { scenario: part.scenario } : {}),
  title: part.title,
  description: part.description,
  preconditionMode: part.precond_mode ?? 'all',
  preconditions: part.preconditions ?? [],
  precondition: part.precondition ?? '',
  transitions: part.transitions.map((t) => jsonTransition(t)),
  globalTransitions: [],
});

const changelog = (rows: ChangelogRow[] | undefined) =>
  (rows ?? []).map((c) => ({ ...(c.scenario !== undefined ? { scenario: c.scenario } : {}), date: c.date ?? '', task: c.task, author: c.author, description: c.description }));

function body(spec: ProjectSpec, parts: SpecPart[], log: ChangelogRow[] | undefined): JsonSpecBody {
  return {
    intents: spec.intents.map((i) => ({ name: i.name, phrases: i.phrases, patterns: i.patterns, sourcePhrases: [], ...(i.keywords ? { keywords: i.keywords } : {}), entities: i.entities })),
    entities: spec.entities.map((e) => ({ name: e.name, type: e.type, rangeMin: e.range_min, rangeMax: e.range_max, multipleValues: e.multiple_values, values: e.values })),
    scenarioEntities: [],
    prompts: spec.prompts.map((p) => ({ name: p.name, fullAnswers: p.full_answers, shortAnswers: p.short_answers ?? [] })),
    dependencies: spec.dependencies.map((d) => ({ scenario: d.scenario, name: d.name, type: d.type, values: d.values, description: d.description ?? '' })),
    changelog: changelog(log),
    parts: parts.map(jsonPart),
  };
}

export function renderJsonScenario(doc: ScenarioDoc, projectName: string, lang: SpecLang, now = new Date()): JsonScenarioSpec {
  return {
    format: SPEC_JSON_FORMAT, version: SPEC_JSON_VERSION, kind: 'scenario', lang, generatedAt: now.toISOString(),
    project: { name: projectName },
    scenario: {
      name: doc.spec.project.name, description: doc.spec.project.description,
      mode: '', diagramUrl: '', customSections: doc.custom_sections,
    },
    ...body(doc.spec, doc.parts, doc.changelog),
  };
}

export function renderJsonProject(spec: ProjectSpec, lang: SpecLang, now = new Date()): JsonProjectSpec {
  // У проекта переходы разложены по вкладкам сценариев (spec.parts); общий список используется, только если вкладок нет.
  const parts = spec.parts ?? [{ title: spec.project.name, description: '', transitions: spec.transitions }];
  return {
    format: SPEC_JSON_FORMAT, version: SPEC_JSON_VERSION, kind: 'project', lang, generatedAt: now.toISOString(),
    project: { name: spec.project.name, description: spec.project.description },
    ...body(spec, parts, spec.changelog),
  };
}

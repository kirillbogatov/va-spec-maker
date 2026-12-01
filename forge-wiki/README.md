# forge-wiki — VA Spec Maker

Spec-driven документация проекта: требования (БР) и реализация (BE/FE, контракты, схема БД, решения). Продукт работает в двух режимах: локальном (по умолчанию: ядро в браузере, «API» — запросы к локальному роутеру ядра, данные в IndexedDB) и серверном (то же ядро в Node-сервере, проекты в файле на сервере, AD-08).

Поверхности: `BR` — Бизнес требования, `GEN` — Общее, `ED` — Редактор. Трек: method. Режим конвейера: solo.

## Состав
- `planning/initiatives/01-va-spec-maker/` — [brief](planning/initiatives/01-va-spec-maker/brief.md), [feature-list](planning/initiatives/01-va-spec-maker/feature-list.md), [prd](planning/initiatives/01-va-spec-maker/prd.md), [spec](planning/initiatives/01-va-spec-maker/spec.md), [plan](planning/initiatives/01-va-spec-maker/plan.md), [discrepancies](planning/initiatives/01-va-spec-maker/discrepancies.md).
- `planning/architecture-spine/` — решения AD-01…AD-09; `planning/coding-guide.md`.
- `BR-Бизнес требования/` — UJ-1..8, CAP-1..14, FR-1..60, SM-1..13.
- `GEN-Общее/` — сквозная обработка запросов и ошибок; GEN-02 — изменения словарей, затрагивающие сценарий.
- `ED-Редактор/` — листы-запросы: `-BE` (алгоритм на запрос), `-FE` (экран); `-QA` создаёт forge-test-design.
  - ED-01 Проекты, ED-02 Интенты, ED-03 Сущности, ED-04 Промпты, ED-05 Зависимости, ED-06 Ключевые слова, ED-07 Сценарии, ED-08 Экспорт, ED-09 Клиентские модули (только FE: вход, настройки, поиск, CSV, SVG, демо), ED-10 История справочников.
- `openapi/app/` — 71 операция (по файлу), реестр ошибок `errors/`. Реестра прав нет: запросы ядра не авторизуются (AD-03); в серверном режиме запросы без входа отклоняет сервер (AD-09).
- `db/app/` — 23 таблицы, 4 enum, журнал миграций (06 — ветки, шаблоны, настройки промптов, журналы).
- `.forge/progress.json` — 78 фич; изменяемое состояние — `../.forge/progress/<id>.json` в корне репозитория.

## Как вести дальше
Новая функциональность: сначала БР (новые FR/UJ/CAP с продолжением нумерации, без перенумерации), затем BE/FE, openapi и db, затем код. Расхождения кода и спеки — в `discrepancies.md`.
Статус: 61 исходная фича прошла forge-test-design и forge-qa (done); 17 фич, добавленных сверкой 2026-12-01, и ED-07-14/15 после переписывания — implemented: QA-листы есть, forge-qa не запускался. E2E: `npm run e2e` (нужен Chromium; путь можно задать `PW_CHROMIUM`). Контрактный тест: `core/test/contract.test.ts`.

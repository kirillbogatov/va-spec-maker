# Синхронизация ATOM и публичной версии

ATOM VA Spec Maker (`gitlab.int.e-kama.com/automotive/atom-voice/l3-gen`) и публичный VA Spec Maker (`github.com/kirillbogatov/VA-Spec-Maker`) выросли из одного кода и развиваются отдельно. Общего пакета нет, поэтому правки переносятся вручную. Этот документ фиксирует, что считается общим, что специфично для каждой версии и как переносить изменения.

## Что где

| Область | ATOM | Публичная версия |
|---|---|---|
| Словарь условий | Концепты с синонимами и группами, `lexicon.txt` (`core/src/lexicon.ts`, `routes/concepts.ts`) | Ключевые слова и стеммер (`core/src/keywords.ts`, `stem.ts`, `routes/keywords.ts`) |
| Коды результатов | Есть (`routes/result-codes.ts`, `import/result-codes.txt`) | Нет |
| Импорт L3-документов | Конвертер `core/src/l3/convert.ts` | Только разбор `l3/parse.ts` |
| Настройки проекта | Таблица `project_settings`, входят в дамп (FR-67) | В браузере |
| Обмен словарями | Импорт/экспорт концептов и кодов результатов | CSV и DOCX словарей (`web/src/lib/dictionaryCsv.ts`, `dictionaryDoc.ts`, `dictionaryTransfer.ts`) |
| SVG схемы | `web/src/lib/stateSvg.ts` | `schemeSvg.ts` и встроенные шрифты `schemeFonts.ts` |
| Сборка | Windows и macOS (`scripts/build-*.mjs`), CI в GitLab (`.gitlab-ci.yml`) | GitHub Pages (`.github/workflows/pages.yml`) |
| Языки интерфейса спецификации | Русский | Русский и английский |
| Серверный режим | `server/` (демо с кодами результатов), CI в GitLab | `server/` (демо без кодов результатов), сборка `build:server` в GitHub Actions не публикуется |

Общими (на момент сверки совпадают или почти совпадают) считаются: `core/src/sqlite.ts`, `dependency-links.ts`, `part-preconditions.ts`, `scenario-copy.ts`, `template-objects.ts`, `prompt-settings.ts`, `routes/response-templates.ts`, `export/conditions.ts`, `export/proofing.ts`, `export/state-order.ts`; в `web/src/lib/`: `backend.ts` (кроме сидирования демо), `elkLayout.ts`, `saveStore.ts`, `svgPages.ts`, `panelVisibility.ts`, `optionHints.ts`, `dependencyEdits.ts`, `scenarioEdits.ts`, `theme.ts`, `utils.ts`, `backup.ts`, `storageMode.ts`, `remoteAuth.ts`, `authStores.ts`; логика входа `core/src/auth.ts`; сервер `server/` целиком; компоненты `web/src/components/ui/*` и токены `web/src/index.css`.

## Как переносить

1. Правка в общем файле делается отдельным коммитом с префиксом `[sync]` в заголовке, без смешивания со специфичными изменениями.
2. В описании коммита перечисляются затронутые общие файлы. Перенос в другую версию — `git format-patch -1 <коммит>` и `git am --3way` во втором репозитории.
3. Если в другой версии файл разошёлся, переносится смысл правки, а в журнал ниже добавляется строка.
4. После переноса в обеих версиях проходят `npm test`, `npm run build` и E2E по затронутым экранам.

## Журнал переноса

| Дата | Изменение | ATOM | Публичная |
|---|---|---|---|
| 2026-11-30 | Кэш открытой базы между запросами (`web/src/lib/dbCache.ts`, `backend.ts`), однократная инициализация sql.js (`core/src/sqlite.ts`) | сделано | перенесено 2026-11-30 |
| 2026-11-30 | Ленивые чанки: экран сценариев, ELK, docx; разделение vendor-чанков (`App.tsx`, `elkLayout.ts`, `routes/export.ts`, `vite.config.ts`) | сделано | перенесено 2026-11-30 |
| 2026-11-30 | Контраст WCAG AA: токены `--input`, `--faint`, `--success`, `--warning`, `--ent`, `--cnc`, `--primary-hover`; линии схемы; hover кнопки | сделано | перенесено 2026-11-30 (токена `--cnc` нет; `--kw` уже проходит 4,68:1) |
| 2026-11-30 | Напоминание о резервной копии (`web/src/lib/backupReminder.ts`) | сделано | перенесено 2026-11-30 |
| 2026-11-30 | Машиночитаемая спецификация `.spec.json`, общая схема `docs/spec-json.schema.json` | сделано | перенесено 2026-11-30 (поля без аналога — пустые, ключевые слова в `keywords`) |
| 2026-11-30 | Ожидание базы в `request()` до инициализации, повтор E2E в CI, `npm run typecheck` | сделано | перенесено 2026-11-30 |
| 2026-11-30 | Тест совместимости ищет соседнюю версию (`VA_PUBLIC_DIR` / `VA_ATOM_DIR`, соседние каталоги) и пропускается без неё | сделано | сделано |
| 2026-11-30 | Публичная версия: `renderTableDocx` и SVG-шрифты грузятся лениво, убрано предупреждение `INEFFECTIVE_DYNAMIC_IMPORT` для `schemeSvg` | — | сделано |
| 2026-11-30 | Демо: ветки v1.1/v1.2 достраиваются только при переходе старой сессии — удалённые ветки больше не возвращаются после перезагрузки (`web/src/lib/backend.ts`) | сделано | перенесено 2026-11-30 |
| 2026-11-30 | Серверный режим: `server/` (файл SQLite, `users.json`, суточные копии, вход на сервере), сборка `build:server`, переключение клиента (`storageMode.ts`, `remoteAuth.ts`, `backend.ts`, `authStores.ts`), `createAuth` перенесён в `core/src/auth.ts`, Docker, E2E `*.server.spec.ts` | сделано | перенесено 2026-11-30 (демо-проект без кодов результатов; обновление демо по версии — только в локальном режиме) |

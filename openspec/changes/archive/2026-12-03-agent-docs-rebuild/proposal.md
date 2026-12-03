# Proposal

## Why

Документация для агентов разрослась и разошлась с кодом: правила продублированы в `AGENTS.md`, `docs/engineering/agent-workflow.md`, `code-review.md`, README каждого слайса и `.claude/**`; часть описывает отменённый учёт задач в `docs/planning/`; правило трейлеров записано в трёх местах; у двух ADR один номер 0002. Агенту трудно понять, какой документ действует и что из него проверено по коду.

## What Changes

Перестройка идёт двумя Pull Request.

Первый Pull Request (этот):

- Новый `AGENTS.md`: только правила, нужные каждому изменению, и по одному указателю на руководство с условием чтения.
- Руководства в `docs/engineering/`: `architecture.md`, `state-and-data.md` (заменяет `reatom.md`), `forms-and-actions.md`, `money-and-dates.md`, `database.md`, `testing.md`, `change-flow.md`, `ci-wait.md`; правки `change-request.md` (определения scope, `style` убран из правила `Change: none`) и `protected-operations.md`. Утверждения руководств сверены с кодом; повторы правил между документами сокращаются до ссылок.
- Удаление устаревших документов: `docs/engineering/agent-workflow.md`, `code-review.md`, `adoption-audit.md`, `reatom.md`, `platform-settings.md`, `docs/context/PROJECT_BRIEF.md`, каталог `docs/planning/`.
- ADR `0002-account-email-delivery.md`, добавленный позже, получает номер 0007.
- Исправление `README.md`: убраны `db:generate` и описание `db:push` как способа менять схему, ссылки ведут на новые руководства.

Второй Pull Request:

- Удаление `src/**/README.md`, `docs/engineering/slice-readme.md`, `.claude/agents`, `.claude/prompts`, `claude/`, `scripts/generate.py`, `scripts/validate_task_tracker.py` и сервера puppeteer из `.mcp.json`.
- Правка `e2e/README.md` и ссылки в `scripts/ci/wait-for-check.mjs:4` (ведёт на удалённый `agent-workflow.md`, должна вести на `ci-wait.md`).

Правки защищённых файлов делает владелец:

- убрать `style` из типов `Change: none` в `scripts/commitlint/change-trailer-rule.cjs`, `.github/scripts/change-trailer.mjs` и `.github/pull_request_template.md`;
- обновить заголовок `.github/e2e-specs.txt`;
- убрать скрипт `db:generate` из `package.json`;
- решить судьбу `docs/context/OPEN_QUESTIONS.md` и ссылки на него в шаблоне Pull Request.

Вне рамок: код приложения, тесты, схема базы данных, зависимости, настройки репозитория.

Риски: до второго Pull Request `scripts/ci/wait-for-check.mjs:4`, `scripts/generate.py` и `scripts/validate_task_tracker.py` ссылаются на удалённые документы, а `docs/engineering/slice-readme.md` остаётся без указателя.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Наблюдаемое поведение приложения не меняется, поэтому изменение объявлено с `skip_specs: true` без spec delta.

## Impact

Затрагиваются `AGENTS.md`, `README.md`, `docs/`, а во втором Pull Request — `src/**/README.md`, `.claude/`, `claude/`, `.mcp.json`, `e2e/README.md`, `scripts/*.py` и `scripts/ci/wait-for-check.mjs`; владелец меняет `scripts/commitlint/`, `.github/` и `package.json`. Код приложения, схема базы данных, зависимости и секреты не меняются.

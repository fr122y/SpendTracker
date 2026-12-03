# Tasks

## 1. Первый Pull Request: правила и руководства

- [x] 1.1 Заменить `AGENTS.md` на правила для каждого изменения и указатели на руководства.
- [x] 1.2 Написать руководства `architecture.md`, `state-and-data.md`, `forms-and-actions.md`, `money-and-dates.md`, `database.md`, `testing.md`, `change-flow.md`, `ci-wait.md`, сверив каждое утверждение с кодом.
- [x] 1.3 Добавить определения scope в `change-request.md` и убрать `style` из правила `Change: none`.
- [x] 1.4 Удалить `agent-workflow.md`, `code-review.md`, `adoption-audit.md`, `reatom.md`, `platform-settings.md`, `docs/context/PROJECT_BRIEF.md` и `docs/planning/`.
- [x] 1.5 Перенумеровать ADR `0002-account-email-delivery.md` в 0007.
- [x] 1.6 Исправить `README.md`.
- [x] 1.7 Выполнить `npm run spec:check` и `npx prettier --check` по изменённым документам.

## 2. Второй Pull Request: удаление остатков

- [ ] 2.1 Удалить `src/**/README.md`, `docs/engineering/slice-readme.md`, `.claude/agents`, `.claude/prompts`, `claude/`, `scripts/generate.py`, `scripts/validate_task_tracker.py` и сервер puppeteer из `.mcp.json`.
- [ ] 2.2 Исправить `e2e/README.md` и ссылку в `scripts/ci/wait-for-check.mjs:4` на `ci-wait.md`.
- [ ] 2.3 Выполнить `npm run validate` и `npm run spec:check`.

## 3. Правки владельца

- [ ] 3.1 Убрать `style` из типов `Change: none` в `scripts/commitlint/change-trailer-rule.cjs`, `.github/scripts/change-trailer.mjs` и `.github/pull_request_template.md`.
- [ ] 3.2 Обновить заголовок `.github/e2e-specs.txt`.
- [ ] 3.3 Убрать скрипт `db:generate` из `package.json`.
- [ ] 3.4 Решить судьбу `docs/context/OPEN_QUESTIONS.md` и ссылки на него в `.github/pull_request_template.md`.

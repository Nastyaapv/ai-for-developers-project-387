# Календарь звонков

[![hexlet-check](https://github.com/Nastyaapv/ai-for-developers-project-387/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/Nastyaapv/ai-for-developers-project-387/actions)

Сервис для бронирования календаря. Учебный проект Хекслета: https://ru.hexlet.io/programs/ai-for-developers

## Стек

- **Контракт:** TypeSpec → OpenAPI 3.0 (`contract/` → `openapi/openapi.yaml`)
- **Бэкенд:** Go 1.27, `net/http`, сервер сгенерирован oapi-codegen (strict server)
- **Фронтенд:** TypeScript, React, Vite, Mantine; клиентский SDK сгенерирован `@hey-api/openapi-ts`
- **Тесты:** `go test`, Vitest и Playwright (браузерный E2E)
- **Линтеры:** golangci-lint, oxlint, Prettier
- **Окружение и задачи:** mise (версии, задачи, daemons, хуки), git-хуки — hk

## Установка

Нужен только [mise](https://mise.jdx.dev/). Он поставит Go, Node.js, линтеры и остальные инструменты нужных версий.

```bash
git clone https://github.com/Nastyaapv/ai-for-developers-project-387.git
cd ai-for-developers-project-387
mise run setup
```

`mise run setup` ставит зависимости, генерирует код из контракта и включает git-хуки.

## Использование

```bash
mise run dev
```

- Фронтенд: http://localhost:5173
- Бэкенд: http://localhost:8080/health

Vite проксирует `/api` и `/health` на бэкенд, поэтому фронтенд и API живут на одном origin.
Остановить фоновые процессы: `mise run stop`.

## Деплой

Публичная версия приложения из предыдущего проекта: **https://calendar-bookings-386.onrender.com**.

Проверено: `/health` отвечает `200 OK`. Сервис развёрнут в Render как Web Service на бесплатном плане (Docker, сборка из `Dockerfile`) в проекте `ai-for-developers-project-386`. Собственного деплоя этого репозитория пока нет. Первый запрос после простоя может занять до ~50 секунд: бесплатный инстанс засыпает без трафика.

Один контейнер отдаёт и фронтенд, и API:

- образ собирается в несколько стадий: Node собирает `frontend/dist`, Go — бинарник сервера, в рантайме остаются только бинарник, статика и `ca-certificates`;
- сервер слушает порт из переменной `PORT` (по умолчанию `8080`);
- `STATIC_DIR=/app/web` включает раздачу SPA с фолбэком на `index.html` для `/`, `/booking`, `/admin`;
- `/health` и `/api/*` уходят в Go-обработчик, SQLite лежит в `DATABASE_PATH=/app/data/calendar.db`;
- процесс запускается от непривилегированного пользователя `app`.

Локальная проверка образа:

```bash
docker build -t calendar-bookings .
docker run --rm -p 8080:8080 -e PORT=8080 calendar-bookings
# http://localhost:8080/health
```

### Сохраняются ли данные

**Нет, на бесплатном плане Render данные сбрасываются.** Файловая система контейнера эфемерна: SQLite-файл `/app/data/calendar.db` теряется при каждом рестарте, редеплое и засыпании сервиса (бесплатный инстанс засыпает после 15 минут без трафика). После пробуждения база снова содержит только начальные типы встреч. Для постоянного хранения нужно подключить persistent disk (доступен на платных планах) или внешнюю БД.

### MCP Render

В корне репозитория лежит `opencode.json` с remote MCP-сервером Render:

```json
{
  "mcp": {
    "servers": {
      "render": {
        "type": "remote",
        "url": "https://mcp.render.com/mcp"
      }
    }
  }
}
```

Авторизация проходит по OAuth и хранится вне репозитория:

```bash
opencode mcp auth render
opencode mcp list
```

Учётные данные и токены не коммитятся. `.env` игнорируется Git, в `.env.example` лежит только пустой плейсхолдер `RENDER_API_KEY=` для локального использования вне OAuth. Не добавляйте реальные ключи в `.env.example`, `opencode.json`, `render.yaml` и историю Git.

## Проверки

```bash
mise run check
```

Команда запускает проверку расхождения с контрактом, линтеры, проверку типов, `go test`, Vitest, тесты логики workflow (`test:workflow`), сборку, мутационную проверку правила пересечения и браузерный E2E на реальных backend и frontend с временной SQLite. Ту же команду запускает GitHub Actions на push и pull request (`.github/workflows/check.yml`).

Для pull request воркфлоу `check.yml` явно проверяет `github.event.pull_request.head.sha`, а не временный merge-коммит, записывает фактический `git rev-parse HEAD` и результат проверки в `verification/result.txt`. Playwright всегда пишет trace (`trace: 'on'`), поэтому успешный браузерный прогон тоже оставляет артефакт `browser-verification-<sha>` с trace, SHA и результатом. Перед мержем человек сверяет SHA из артефакта с текущим head PR.

Отдельные задачи:

- `mise run test:e2e` — браузерный сценарий Playwright: владелец создаёт тип встречи, гость выбирает день и слот, подтверждает бронь, владелец видит встречу в списке. Поднимает backend и frontend на отдельных портах с временной базой.
- `mise run test:workflow` — bash-тесты без сети на реальные `scripts/pr-run-budget.sh` и `scripts/agent-outcome-reason.sh`: подсчёт бюджета (завершённые попытки, `skipped`, `queued`/`in_progress`, отмены/тайм-ауты, текущий `run_attempt`, re-run, issue), причины отказа (`limit_exhausted`, `fork_rejected`, `timeout`, `infra`, `agent_failed`) и структурные права job `review`/`publish` в `.github/workflows/auto-review.yml`.
- `mise run mutation:booking` — временно ломает правило пересечения интервалов, запускает тест конфликта и требует его падения, затем восстанавливает код.
- `mise run lint`, `mise run test`, `mise run typecheck`, `mise run build`.

`mise run setup` также устанавливает Chromium для Playwright.

## Агент OpenCode в GitHub

Файл: `.github/workflows/opencode.yml`. События комментариев обрабатываются отдельно от событий изменения pull request: этот воркфлоу отвечает только на команды человека в обсуждениях.

- **Событие:** `issue_comment` и `pull_request_review_comment`, только `types: [created]`. Общий комментарий в PR и комментарий к строке diff приходят разными событиями; для построчного комментария агент получает файл, строку и diff из позиции комментария.
- **Команды:** `/opencode` и `/oc` в тексте комментария. Например: `/oc explain this issue`.
- **Кто может вызвать:** только авторы с ролью OWNER, MEMBER или COLLABORATOR. Комментарии ботов игнорируются. PR из fork отклоняется до запуска агента, проверь что head PR — ветка этого репозитория.
- **Модель:** `opencode/deepseek-v4.1-flash-free`. OpenCode CLI ставится на раннере в закреплённой версии после `actions/setup-node` (Node 24).
- **Назначение:** отвечает на команды человека и вносит правки в ветку PR. Авторевью и CI сами правки не запускают — между замечанием и исправлением есть команда человека `/oc`.
- **Предел запусков на PR:** `RUN_LIMIT = 3`. До вызова модели шаг `Check PR run budget before model call` читает историю запусков `opencode.yml` через `gh api` с `GITHUB_TOKEN` (право `actions: read`) и передаёт JSON в `scripts/pr-run-budget.sh`. Для текущего запуска учитывается `run_attempt - 1` (предыдущие попытки), а для остальных — только завершённые запуски (`.status == "completed"`) с `.conclusion != "skipped"`: их `run_attempt` включает отмены, тайм-ауты и повторы через Re-run. Другие queued/in_progress запуски лимит не расходуют. Токен агента не имеет права писать в Actions, поэтому счётчик нельзя переписать комментарием или изменением файла. Когда попытки исчерпаны, шаг публикует комментарий с причиной `limit_exhausted`, последним SHA, ссылкой на логи и статусом «нужен человек», а установка CLI/скиллов и вызов модели пропускаются. Неопределённую причину проверяют по логам; следующее действие выбирает человек.
- **Итог без модели:** отдельный шаг `Publish agent outcome without model` срабатывает после остановки агента, сбоя шага бюджета или отклонения PR из fork и выбирает причину через `scripts/agent-outcome-reason.sh`: `limit_exhausted`, `timeout` (файл `agent_reason` содержит `timeout`), `fork_rejected` (PR из fork запрещён, агент работает только с ветками этого репозитория), `infra` (сбой бюджета, конфигурации, checkout, Node, CLI, проверки/установки скиллов, отсутствие ключа или падение шага агента без явной причины) или `agent_failed` (только если `agent_reason` явно содержит `agent_failed`). Затем он публикует последний SHA, ссылку на логи и статус «нужен человек». Логика бюджета и выбора причины покрыта `mise run test:workflow`.
- **Результаты:** ответ появляется комментарием в issue или PR. Прогон виден во вкладке Actions, задание `opencode`.
- **Ограничения:** тайм-аут вызова агента 20 минут, запас у задания 35 минут, одна параллельная задача на номер issue или PR.
- **Права:** `contents: read`, `issues: write`, `pull-requests: write`, `actions: read`.
- **Секреты:** `OPENCODE_API_KEY` (ключ модели), `AGENT_GITHUB_TOKEN` (fine-grained PAT с правами Contents и Pull requests только для этого репозитория). Ветку и PR агент отправляет этим токеном, чтобы CI и авторевью стартовали на его PR.
- **Скиллы:** проектные скиллы из `.agents/skills/` доступны после checkout; глобальный набор `mattpocock/skills` дополнительно ставится на раннере в `~/.agents/skills`. Настройки трекера лежат в `docs/agents/`.

## Авторевью pull request

Файл: `.github/workflows/auto-review.yml`.

- **Событие:** `pull_request` типы `opened`, `synchronize`, `reopened`, `ready_for_review`. Обработка изменения PR отделена от событий комментариев. На каждый новый push в PR запускается новое ревью; `concurrency` с `cancel-in-progress: true` отменяет устаревшее ревью того же PR.
- **Кто получает ревью:** только нечерновые PR из ветки этого же репозитория от OWNER, MEMBER или COLLABORATOR. PR, созданный агентом от имени владельца, проходит этот фильтр: тип автора `Bot` не отфильтровывается. PR из недоверенных fork пропускается и не получает секрет модели; `pull_request_target` с запуском кода из PR не используется.
- **Критерии:** `REVIEW.md` с правилами календаря и API, а также исходное обращение, спецификация, тикеты, согласование человеком и результаты CI из описания PR. Ревьюер проверяет основной, негативный и соседний сценарии, контрактную цепочку TypeSpec и обоснованность риска/отката.
- **Два job:** `review` запускает OpenCode и сохраняет текст ревью артефактом `review-body` через `upload-artifact`; `publish` с `needs: review` скачивает артефакт и публикует комментарий через `gh pr comment` с `GITHUB_TOKEN`. Пока ревью не завершилось успешно, публикация не запускается.
- **Права агента:** job `review` получает только read-only права: `contents: read`, `issues: read`, `actions: read`, `checks: read`, `statuses: read`, `pull-requests: read`. Поэтому агент ревью работает с read-only токеном и физически не может комментировать PR или менять код. Дополнительно `OPENCODE_CONFIG_CONTENT` запрещает `edit` и почти все команды оболочки; разрешены только `gh pr view`, `gh pr diff`, `gh pr checks`, `gh issue view`, `gh run view`, чтение комментариев и ревью через `gh api`, а также `git diff`, `git log`, `git show`, `git status`. Для `gh api` запрещены методы и запись (`-X`, `--method`, `--method=`, `-X *`, `-f`, `-F`, `--field`, `--raw-field`, `--input` и их варианты). Команды без конвейеров — OpenCode проверяет составные команды по частям; основная гарантия защиты — read-only токен job `review`.
- **Публикация:** агент не публикует комментарий сам и не меняет код; он печатает текст ревью в `review-body.md`. Job `publish` с правами `pull-requests: write` и `actions: read` скачивает артефакт и публикует его командой `gh pr comment` с `GITHUB_TOKEN`. В комментарии указаны проверенный head SHA и ссылка на логи.
- **Права job:** `review` — `contents: read`, `issues: read`, `actions: read`, `checks: read`, `statuses: read`, `pull-requests: read`; `publish` — `pull-requests: write` (комментарий PR) и `actions: read` (скачивание артефакта).
- **Тайм-аут:** у job `review` `timeout-minutes: 20`, у шага ревью 15 минут; у job `publish` 10 минут. Модель может тратить на ревью несколько минут.

## Шаблон PR, риск и откат

Файл: `.github/pull_request_template.md`. В PR заполняются:

- связанные issues: исходное обращение, спецификация, тикеты, ссылка на согласование человеком, `Closes #N` для закрываемых задач;
- проверки: команды, ссылки на прогоны CI, проверенный SHA и браузерный артефакт;
- риск: какое поведение может сломаться, кого это затронет и почему глубина проверки достаточна (число строк риск не определяет);
- откат: как отменить изменение в Git и чем проверить восстановление поведения; если затронуты данные — достаточно ли отмены кода.

## Защита основной ветки и release-please

Для `main` включён обязательный успешный статус `check` и актуальность ветки (`strict: true`) в правиле branch protection: PR должен быть проверен на актуальном состоянии `main`. Если `main` изменилась после зелёного запуска, статус `check` устарел — перед мержем нужно обновить ветку PR (merge/rebase из `main`) или перезапустить проверки. Мерж выполняется человеком после успешных проверок.

В Settings → Actions → General → Workflow permissions включён флаг **Allow GitHub Actions to create and approve pull requests** — без него release-please с `GITHUB_TOKEN` создаёт ветку, но падает на создании PR. Решение о мерже release-PR остаётся за человеком. Если release-please упал из-за настройки, после её изменения неуспешный запуск повторяют.

## Автотриаж новых обращений

Файл: `.github/workflows/auto-triage.yml`.

- **Событие:** `issues`, типы `opened` и `reopened`. Инструкция для агента находится прямо в тексте запроса, который шаг передаёт команде `opencode run`; агент читает описание и обсуждение issue через `gh`.
- **Что делает:** делает предварительный разбор нового обращения по скиллу `triage`, проверяет, что уже умеет приложение, и оставляет конкретные уточняющие вопросы с меткой `needs-info`, когда данных не хватает. Код не меняет, спецификацию и тикеты сам не создаёт.
- **Кто запускает:** только доверенные авторы с ролью OWNER, MEMBER или COLLABORATOR.
- **Какие обращения пропускаются:** issues с метками `ready-for-agent`, `ready-for-human` или `wontfix` из `docs/agents/triage-labels.md`. Поэтому спецификация и тикеты, созданные `to-spec` и `to-tickets` (они получают `ready-for-agent`), повторно не разбираются.
- **Ограничения:** `timeout-minutes: 15`, одна параллельная задача на номер issue (`cancel-in-progress: false`).
- **Права и токен:** `contents: read`, `issues: write`; шаг с агентом получает `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`. Issues, созданные этим токеном (например, `to-spec` и `to-tickets` в задании агента), не запускают новый прогон автотриажа. В рабочем задании, где агент публикует спецификацию и тикеты, также нужен `issues: write` и `GH_TOKEN` из `GITHUB_TOKEN`.
- **Результаты:** комментарий и метки появляются в самом issue; прогон виден во вкладке Actions, задание `triage`.

## Аудит по расписанию

Файл: `.github/workflows/scheduled-audit.yml`. Воркфлоу собирает Lighthouse-отчёт по приложению из переменной репозитория `APP_URL`, сохраняет исходные данные артефактом и передаёт разобранный отчёт агенту OpenCode.

- **Запуск:** `schedule` с cron `17 3 * * *` и `timezone: Europe/Moscow` (один запуск в сутки) и `workflow_dispatch` с выбором `audit_mode`: `live` — реальный Lighthouse по `APP_URL`, `training` — явно обозначенный учебный отчёт с подготовленной находкой. Для сдачи достаточно ручного запуска из `main`.
- **Данные:** `APP_URL` задан в Settings → Variables как `https://calendar-bookings-386.onrender.com`. Скрипт `scripts/collect-audit-report.sh` сначала проверяет `/health`, затем запускает Lighthouse (`scripts/summarize-lighthouse.mjs` сворачивает отчёт в `report.json` с оценками категорий и списком находок). Если приложение недоступно или Lighthouse не собрал отчёт, получается `status: unavailable` — это отсутствие данных, а не подтверждение исправления.
- **Артефакт и хранение:** каталог отчёта создаётся в `$RUNNER_TEMP/audit-report` вне рабочего дерева; на всякий случай локальный `audit-reports/` добавлен в `.gitignore`. Артефакт `lighthouse-report-<run_id>` хранится 30 дней, отчёты в коммиты не попадают. Ссылка на прогон и ключ находки сохраняются в issue/журнале, чтобы результат не зависел от временного артефакта.
- **Агент:** инструкция передаётся в тексте запроса `opencode run`. Агент читает `report.json`, ищет или создаёт журнал аудита (`audit-log`), проверяет дубли по стабильному отпечатку `audit-fingerprint: <key>` во всех issues и публикует вывод через `gh` с `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`. Новый issue создаётся только по новой находке; при повторе добавляется запись в журнал со ссылкой на текущий прогон и существующий issue. Для `training=true` задача получает заголовок `[УЧЕБНЫЙ АУДИТ]`, метку `training` и дисклеймер, что это не подтверждённый дефект. Закрытый issue с тем же отпечатком трактуется как возможный регресс: агент создаёт новый issue со ссылкой на прежний и исправляющий PR/коммит, если его удалось найти.
- **Ограничения и права:** `timeout-minutes: 25` у job и 18 минут у шага агента; `concurrency: scheduled-audit` с `cancel-in-progress: false` не даёт параллельным аудитам пересекаться. Права: `contents: read` для checkout и `issues: write` для поиска, комментариев и создания issues; `AGENT_GITHUB_TOKEN` не используется, потому что аудит не меняет код и не создаёт PR. Метки `audit`, `audit-log`, `training` создаются шагом workflow.
- **Журнал:** [issue #13 «Журнал аудита Lighthouse»](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/13).

### Результаты ручных запусков

1. [Live-прогон 51140843949](https://github.com/Nastyaapv/ai-for-developers-project-387/actions/runs/51140843949) из `main`: отчёт `lighthouse-report-51140843949` сохранён артефактом, агент создал журнал #13 и три issue по реальным находкам: [#14 — контраст текста](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/14), [#15 — meta description](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/15), [#16 — main landmark](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/16). Итог опубликован [комментарием в журнале](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/13#issuecomment-7963472952).
2. [Повторный live-прогон 51141209032](https://github.com/Nastyaapv/ai-for-developers-project-387/actions/runs/51141209032) с теми же данными: новые issues не созданы, агент нашёл #14, #15 и #16 по отпечаткам и опубликовал [комментарий в журнале](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/13#issuecomment-7963518381) со статусом «дубли не созданы». Артефакт `lighthouse-report-51141209032` сохранён.
3. [Учебный прогон 51141497480](https://github.com/Nastyaapv/ai-for-developers-project-387/actions/runs/51141497480) (`audit_mode=training`): агент создал явно помеченную учебную задачу [#17](https://github.com/Nastyaapv/ai-for-developers-project-387/issues/17) с метками `audit` и `training`, артефакт `lighthouse-report-51141497480` сохранён.

### Личные выводы о работе агента

- Агенту нужно явно говорить, что временный артефакт — не место для постоянной ссылки, а отчёт — не повод коммитить файлы. Поэтому отчёты вынесены в `$RUNNER_TEMP`, а в issue попадают ссылка на прогон, имя артефакта и ключ находки.
- Без стабильного отпечатка агент ориентировался бы на формулировки заголовков, и повторный Lighthouse-прогон с чуть изменившейся оценкой производительности мог бы создать дубль. Пришлось зафиксировать `audit-fingerprint` в теле issue и требовать поиск по всем состояниям, а не только по открытым.
- Полезно отдельно описать состояние «нет данных»: недоступность приложения или сбой Lighthouse нельзя трактовать как «дефект исправлен». Агент теперь пишет в журнал «нет данных» и просит повторить проверку.
- Модель охотно создаёт отдельную задачу на каждую находку, поэтому в отчёт добавлен явный предел (`MAX_FINDINGS = 5`) и приоритет категорий, чтобы один запуск не порождал лавину задач. Для учебной демонстрации пришлось явно потребовать заголовок `[УЧЕБНЫЙ АУДИТ]`, метку `training` и дисклеймер.
- Технически первый push файла workflow через обычный OAuth-токен `gh` был отклонён из-за отсутствия scope `workflow`; файл добавлен через уже настроенный воркфлоу `opencode` с `AGENT_GITHUB_TOKEN`, после чего обычные изменения README отправлялись через `gh`. Настройка репозитория: добавлены `APP_URL`, метки `audit`, `audit-log`, `training`; `audit-reports/` добавлен в `.gitignore`.

## Устройство проекта

```
contract/     TypeSpec-контракт (источник истины)
openapi/      сгенерированный OpenAPI, коммитится
backend/      Go-сервер: cmd/server + internal/httpapi
frontend/     React + Vite + Mantine, src/client — сгенерированный SDK
```

Поток изменений: правим `contract/main.tsp` → `mise run gen` → OpenAPI, Go-сервер и клиентский SDK обновляются. Сгенерированные файлы (`openapi/`, `backend/internal/httpapi/api.gen.go`, `frontend/src/client/`) руками не редактируются; `mise run check` падает, если они разошлись с контрактом.

## Коммиты

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <summary>`, например `feat(booking): add slot selection`. Формат проверяется commit-msg хуком hk. Коммит реализации ссылается на тикет: `feat: запись на свободный слот (#12)`.

## Релизы

Релизы готовит [release-please](https://github.com/googleapis/release-please) по Conventional Commits. Workflow `.github/workflows/release-please.yml` запускается на push в `main`, обновляет `CHANGELOG.md`, поднимает версию и открывает release-PR. После merge release-PR создаётся тег `vX.Y.Z` и GitHub Release. Начальная версия — `1.0.0` (`release-please-config.json`, `.release-please-manifest.json`).

## Исходная спецификация и решения

Приложение перенесено из проекта [`Nastyaapv/ai-for-developers-project-386`](https://github.com/Nastyaapv/ai-for-developers-project-386). Исходные артефакты сохранены:

- [Карта решений #1](https://github.com/Nastyaapv/ai-for-developers-project-386/issues/1) — принятые решения и связи между ними.
- [Спецификация #14](https://github.com/Nastyaapv/ai-for-developers-project-386/issues/14) — требования к приложению бронирования.
- [Глоссарий](GLOSSARY.md) и [ADR](docs/adr/) — доменные термины и архитектурные решения.

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.

#!/usr/bin/env bash
set -euo pipefail

: "${APP_URL:?APP_URL is required}"
: "${REPORT_DIR:?REPORT_DIR is required}"
MODE="${AUDIT_MODE:-live}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COLLECTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

mkdir -p "$REPORT_DIR"

write_unavailable() {
  local reason="$1"
  jq -n \
    --arg url "$APP_URL" \
    --arg at "$COLLECTED_AT" \
    --arg error "$reason" \
    '{
      status: "unavailable",
      source: "lighthouse",
      training: false,
      url: $url,
      collected_at: $at,
      error: $error,
      categories: {},
      findings: []
    }' > "$REPORT_DIR/report.json"
  cat "$REPORT_DIR/report.json"
}

if [ "$MODE" = "training" ]; then
  jq -n \
    --arg url "$APP_URL" \
    --arg at "$COLLECTED_AT" \
    '{
      status: "ok",
      source: "training-fixture",
      training: true,
      url: $url,
      collected_at: $at,
      note: "Учебный отчёт с подготовленной находкой. Не является результатом проверки приложения и не подтверждает дефект.",
      categories: {
        performance: 0.95,
        accessibility: 0.88,
        "best-practices": 1,
        seo: 0.9
      },
      findings: [
        {
          key: "training/demo-meta-description",
          audit_id: "meta-description",
          category: "seo",
          severity: "medium",
          score: 0,
          title: "Учебная находка: отсутствует meta description на главной странице",
          description: "Подготовленная учебная находка для демонстрации автоматического создания задачи. Это не результат проверки приложения.",
          recommendation: "Добавить осмысленное описание страницы в meta description, если будет принято решение взять находку в работу; перед этим человеку нужно подтвердить, что задача учебная и не является дефектом приложения."
        }
      ],
      total_findings: 1,
      truncated: false
    }' > "$REPORT_DIR/report.json"
  exit 0
fi

if ! curl -fsS -L --retry 3 --retry-delay 5 --retry-all-errors --max-time 60 \
  "${APP_URL%/}/health" -o "$REPORT_DIR/health.txt"; then
  write_unavailable "Приложение недоступно: GET ${APP_URL%/}/health не вернул успешный ответ"
  exit 0
fi

if ! npx --yes lighthouse@13.9.1 "$APP_URL" \
  --output=json \
  --output-path="$REPORT_DIR/lighthouse.json" \
  --chrome-flags="--headless=new --no-sandbox --disable-dev-shm-usage" \
  --only-categories=performance,accessibility,best-practices,seo \
  --quiet; then
  write_unavailable "Lighthouse не смог собрать отчёт для $APP_URL"
  exit 0
fi

node "$SCRIPT_DIR/summarize-lighthouse.mjs" "$REPORT_DIR/lighthouse.json" "$APP_URL" > "$REPORT_DIR/report.json"

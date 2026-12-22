#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUDGET_SCRIPT="$ROOT_DIR/scripts/pr-run-budget.sh"
REASON_SCRIPT="$ROOT_DIR/scripts/agent-outcome-reason.sh"
AUTO_REVIEW="$ROOT_DIR/.github/workflows/auto-review.yml"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

failures=0

fail() {
  echo "FAIL: $*" >&2
  failures=$((failures + 1))
}

assert_eq() {
  local expected="$1"
  local actual="$2"
  local name="$3"
  if [ "$actual" != "$expected" ]; then
    fail "$name: ожидалось '$expected', получено '$actual'"
  fi
}

run_budget() {
  local file="$1"
  local current_id="${2:-999}"
  local current_attempt="${3:-1}"
  local prefix="${4:-opencode #11 }"
  local is_pr="${5:-true}"
  RUNS_JSON_FILE="$file" \
    CURRENT_RUN_ID="$current_id" \
    CURRENT_ATTEMPT="$current_attempt" \
    PREFIX="$prefix" \
    IS_PR="$is_pr" \
    bash "$BUDGET_SCRIPT"
}

run_reason() {
  local dir="$1"
  shift
  env -i PATH="$PATH" RUNNER_TEMP="$dir" "$@" bash "$REASON_SCRIPT"
}

# --- Бюджет запусков ---------------------------------------------------------

cat > "$TMP_DIR/two-completed.json" <<'JSON'
[{"workflow_runs":[
  {"id":1,"display_title":"opencode #11 comment 1","status":"completed","conclusion":"success","run_attempt":1},
  {"id":2,"display_title":"opencode #11 comment 2","status":"completed","conclusion":"success","run_attempt":1}
]}]
JSON
assert_eq "2" "$(run_budget "$TMP_DIR/two-completed.json")" "две завершённые попытки"

cat > "$TMP_DIR/skipped.json" <<'JSON'
[{"workflow_runs":[
  {"id":3,"display_title":"opencode #11 comment 3","status":"completed","conclusion":"skipped","run_attempt":1}
]}]
JSON
assert_eq "0" "$(run_budget "$TMP_DIR/skipped.json")" "skipped не считается"

cat > "$TMP_DIR/unfinished.json" <<'JSON'
[{"workflow_runs":[
  {"id":4,"display_title":"opencode #11 comment 4","status":"queued","conclusion":null,"run_attempt":1},
  {"id":5,"display_title":"opencode #11 comment 5","status":"in_progress","conclusion":null,"run_attempt":1}
]}]
JSON
assert_eq "0" "$(run_budget "$TMP_DIR/unfinished.json")" "queued/in_progress другого запуска не считаются"

cat > "$TMP_DIR/cancelled-timeout.json" <<'JSON'
[{"workflow_runs":[
  {"id":6,"display_title":"opencode #11 comment 6","status":"completed","conclusion":"cancelled","run_attempt":1},
  {"id":7,"display_title":"opencode #11 comment 7","status":"completed","conclusion":"timed_out","run_attempt":1}
]}]
JSON
assert_eq "2" "$(run_budget "$TMP_DIR/cancelled-timeout.json")" "cancelled/timed_out считаются"

cat > "$TMP_DIR/current-attempt.json" <<'JSON'
[{"workflow_runs":[
  {"id":100,"display_title":"opencode #11 comment 100","status":"in_progress","conclusion":null,"run_attempt":3}
]}]
JSON
assert_eq "2" "$(run_budget "$TMP_DIR/current-attempt.json" 100 3)" "текущий run при attempt=3 добавляет 2"

cat > "$TMP_DIR/three-completed.json" <<'JSON'
[{"workflow_runs":[
  {"id":10,"display_title":"opencode #11 comment 10","status":"completed","conclusion":"success","run_attempt":1},
  {"id":11,"display_title":"opencode #11 comment 11","status":"completed","conclusion":"failure","run_attempt":1},
  {"id":12,"display_title":"opencode #11 comment 12","status":"completed","conclusion":"cancelled","run_attempt":1}
]}]
JSON
used_three="$(run_budget "$TMP_DIR/three-completed.json")"
assert_eq "3" "$used_three" "три использованные попытки"
if [ "$used_three" -lt 3 ]; then
  fail "PR с used>=3 должен считаться исчерпанным"
fi

cat > "$TMP_DIR/issue.json" <<'JSON'
[{"workflow_runs":[
  {"id":13,"display_title":"opencode #11 comment 13","status":"completed","conclusion":"success","run_attempt":1},
  {"id":14,"display_title":"opencode #11 comment 14","status":"completed","conclusion":"success","run_attempt":2}
]}]
JSON
assert_eq "0" "$(run_budget "$TMP_DIR/issue.json" 999 1 "opencode #11 " false)" "issue не расходует бюджет"

cat > "$TMP_DIR/rerun.json" <<'JSON'
[{"workflow_runs":[
  {"id":15,"display_title":"opencode #11 comment 15","status":"completed","conclusion":"failure","run_attempt":2}
]}]
JSON
assert_eq "2" "$(run_budget "$TMP_DIR/rerun.json")" "re-run завершённого run учитывает run_attempt"

# --- Причины отказа -----------------------------------------------------------

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
assert_eq "limit_exhausted" "$(run_reason "$reason_dir" EXHAUSTED=true)" "exhausted -> limit_exhausted"

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
printf 'timeout\n' > "$reason_dir/agent_reason"
assert_eq "timeout" "$(run_reason "$reason_dir" AGENT_OUTCOME=failure)" "reason file timeout -> timeout"

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
printf 'agent_failed\n' > "$reason_dir/agent_reason"
assert_eq "agent_failed" "$(run_reason "$reason_dir" AGENT_OUTCOME=failure)" "reason file agent_failed -> agent_failed"

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
assert_eq "infra" "$(run_reason "$reason_dir" AGENT_OUTCOME=failure)" "agent failure без файла -> infra"

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
assert_eq "infra" "$(run_reason "$reason_dir" BUDGET_OUTCOME=failure)" "budget failure -> infra"

reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
assert_eq "fork_rejected" "$(run_reason "$reason_dir" FORK_OUTCOME=failure)" "fork failure -> fork_rejected"

for outcome_var in CONFIG_OUTCOME CHECKOUT_OUTCOME CLI_OUTCOME NODE_OUTCOME VERIFY_OUTCOME GLOBAL_SKILLS_OUTCOME; do
  reason_dir="$(mktemp -d "$TMP_DIR/reason.XXXXXX")"
  assert_eq "infra" "$(run_reason "$reason_dir" "$outcome_var=failure")" "$outcome_var failure -> infra"
done

# --- Структура auto-review.yml -----------------------------------------------

extract_job() {
  local job="$1"
  awk -v job="$job" '
    $0 ~ "^  " job ":$" { inside = 1; print; next }
    inside && /^  [A-Za-z0-9_-]+:$/ { inside = 0 }
    inside { print }
  ' "$AUTO_REVIEW"
}

review_job="$(extract_job review)"
publish_job="$(extract_job publish)"

if [ -z "$review_job" ]; then
  fail "в auto-review.yml не найден job review"
else
  if ! printf '%s\n' "$review_job" | grep -q 'pull-requests: read'; then
    fail "job review должен иметь pull-requests: read"
  fi
  if printf '%s\n' "$review_job" | grep -q 'pull-requests: write'; then
    fail "job review не должен иметь pull-requests: write"
  fi
fi

if [ -z "$publish_job" ]; then
  fail "в auto-review.yml не найден job publish"
else
  if ! printf '%s\n' "$publish_job" | grep -q 'needs: review'; then
    fail "job publish должен иметь needs: review"
  fi
  if ! printf '%s\n' "$publish_job" | grep -q 'pull-requests: write'; then
    fail "job publish должен иметь pull-requests: write"
  fi
fi

if grep -q 'pull_request_target' "$AUTO_REVIEW"; then
  fail "auto-review.yml не должен использовать pull_request_target"
fi

if [ "$failures" -ne 0 ]; then
  echo "Провалено проверок: $failures" >&2
  exit 1
fi

echo "Все проверки логики workflow пройдены."

#!/usr/bin/env bash
set -euo pipefail

if [ "${IS_PR:-false}" != "true" ]; then
  echo 0
  exit 0
fi

: "${RUNS_JSON_FILE:?RUNS_JSON_FILE is required}"
: "${CURRENT_RUN_ID:?CURRENT_RUN_ID is required}"
: "${CURRENT_ATTEMPT:?CURRENT_ATTEMPT is required}"
: "${PREFIX:?PREFIX is required}"

jq -r \
  --arg prefix "$PREFIX" \
  --arg current "$CURRENT_RUN_ID" \
  --argjson current_attempt "$CURRENT_ATTEMPT" '
  [.[].workflow_runs[]
   | select(.display_title | startswith($prefix))
   | if (.id | tostring) == $current then
       $current_attempt - 1
     else
       select(.status == "completed" and .conclusion != "skipped")
       | .run_attempt
     end
  ] | add // 0' "$RUNS_JSON_FILE"

#!/usr/bin/env bash
set -euo pipefail

if [ "${EXHAUSTED:-}" = "true" ]; then
  echo "limit_exhausted"
  exit 0
fi

file_reason=""
if [ -n "${RUNNER_TEMP:-}" ] && [ -f "$RUNNER_TEMP/agent_reason" ]; then
  file_reason="$(<"$RUNNER_TEMP/agent_reason")"
fi

case "$file_reason" in
  limit_exhausted|fork_rejected|timeout|infra|agent_failed)
    echo "$file_reason"
    exit 0
    ;;
esac

if [ "${FORK_OUTCOME:-}" = "failure" ]; then
  echo "fork_rejected"
  exit 0
fi

if [ "${BUDGET_OUTCOME:-}" = "failure" ] || \
   [ "${CONFIG_OUTCOME:-}" = "failure" ] || \
   [ "${CHECKOUT_OUTCOME:-}" = "failure" ] || \
   [ "${NODE_OUTCOME:-}" = "failure" ] || \
   [ "${CLI_OUTCOME:-}" = "failure" ] || \
   [ "${VERIFY_OUTCOME:-}" = "failure" ] || \
   [ "${GLOBAL_SKILLS_OUTCOME:-}" = "failure" ]; then
  echo "infra"
  exit 0
fi

if [ "${AGENT_OUTCOME:-}" = "failure" ]; then
  # A failed agent step without an explicit agent_reason file is an
  # infrastructure failure (for example, a failed PR checkout).
  if [ "$file_reason" = "agent_failed" ]; then
    echo "agent_failed"
  else
    echo "infra"
  fi
  exit 0
fi

echo "infra"

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .local-cluster/pids ]]; then echo 'No managed cluster recorded.'; exit 0; fi
while read -r managed_pid; do
  if [[ "$managed_pid" =~ ^[0-9]+$ ]] && ps -p "$managed_pid" -o args= 2>/dev/null | grep -Fq "$(pwd)/.local-cluster/storix-runtime.jar"; then kill "$managed_pid"; fi
done < .local-cluster/pids
rm .local-cluster/pids
echo 'Managed cluster stopped. Data preserved.'

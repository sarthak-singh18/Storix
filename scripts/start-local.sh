#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd)"
mkdir -p .local-cluster
if [[ -f .local-cluster/pids ]]; then echo 'Run scripts/stop-local.sh first.' >&2; exit 1; fi
if [[ "${1:-}" != '--skip-build' ]]; then
  (cd frontend && npm ci && npm run build)
  bash mvnw -q -DskipTests package
fi
cp "$root/target/storix-0.0.1-SNAPSHOT.jar" "$root/.local-cluster/storix-runtime.jar"
jar="$root/.local-cluster/storix-runtime.jar"
seeds=''
for i in 1 2 3 4; do
  id="stx-0$i"; port="$((8090+i))"
  nohup java -Xms32m -Xmx192m -jar "$jar" --server.address=127.0.0.1 --spring.profiles.active=node --server.port="$port" --storix.node-id="$id" --storix.node-dir="$root/data/$id" >".local-cluster/$id.log" 2>&1 &
  echo "$!" >> .local-cluster/pids
  seeds="${seeds}${seeds:+,}$id=http://localhost:$port"
done
nohup java -Xms64m -Xmx384m -jar "$jar" --server.address=127.0.0.1 --storix.nodes="$seeds" >.local-cluster/control-plane.log 2>&1 &
echo "$!" >> .local-cluster/pids
echo 'Storix is starting at http://localhost:8080. Logs: .local-cluster/'
echo 'Sign in: admin / storix-local-admin (unless overridden). Stop: bash scripts/stop-local.sh'

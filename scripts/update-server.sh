#!/usr/bin/env bash
# Pull the latest code and rebuild (data, files and secrets are kept). A backup is taken first.
set -euo pipefail
cd "${APP_DIR:-/opt/zaidly}"
C="docker compose -f docker-compose.yml -f docker/compose.single-host.yml"
$C exec -T app node_modules/.bin/tsx -e "import('./src/services/backup.service').then(m=>m.createBackup(null,'MANUAL')).then(()=>process.exit(0))" || echo "pre-update backup skipped"
GIT_SSH_COMMAND="ssh -i /root/.ssh/zaidly_deploy -o StrictHostKeyChecking=accept-new" git pull --ff-only
$C up -d --build

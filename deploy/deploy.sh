#!/bin/sh
# Bringt den aktuellen Stand des Spiels auf den Hetzner-Server.
# Aufruf im Projektordner: sh deploy/deploy.sh
# Den Eintrag im vorderen Caddy des Servers (/opt/specrun/caddy/Caddyfile) legt dieses Skript nicht an.
set -eu
SERVER="${DRIFT_SERVER:-root@2.29.223.205}"
ZIEL=/srv/drift-simulator
cd "$(dirname "$0")/.."

ssh "$SERVER" "mkdir -p $ZIEL/site.neu && rm -rf $ZIEL/site.neu/*"
# Nur das Spiel selbst: index.html, js/ und vendor/
COPYFILE_DISABLE=1 tar -czf - --exclude .DS_Store index.html js models vendor | ssh "$SERVER" "tar -xzf - -C $ZIEL/site.neu"
scp -q deploy/server/compose.yaml deploy/server/Caddyfile "$SERVER:$ZIEL/"
ssh "$SERVER" "set -e; cd $ZIEL
  chown -R root:root site.neu && chmod -R u=rwX,go=rX site.neu
  mkdir -p site && rm -rf site/* && cp -a site.neu/. site/ && rm -rf site.neu
  docker compose up -d --quiet-pull
  docker compose ps --format '{{.Name}}: {{.Status}}'"
echo "Fertig: https://drift-simulator.2-29-223-205.sslip.io/"

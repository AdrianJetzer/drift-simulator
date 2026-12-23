#!/bin/sh
# Bringt den aktuellen Stand des Spiels auf den Hetzner-Server.
# Aufruf im Projektordner: sh deploy/deploy.sh
# Den Eintrag im vorderen Caddy des Servers (/opt/specrun/caddy/Caddyfile) legt dieses Skript nicht an.
set -eu
SERVER="${DRIFT_SERVER:-root@2.29.223.205}"
ZIEL=/srv/drift-simulator
cd "$(dirname "$0")/.."

ssh "$SERVER" "mkdir -p $ZIEL/site.neu $ZIEL/relay && rm -rf $ZIEL/site.neu/*"
# Nur das Spiel selbst: index.html, admin/, js/, models/ und vendor/
COPYFILE_DISABLE=1 tar -czf - --exclude .DS_Store index.html admin js models vendor | ssh "$SERVER" "tar -xzf - -C $ZIEL/site.neu"

# Online-Dienst und Caddy nur neu starten, wenn sich ihre Datei geändert hat (ein Neustart trennt alle Fahrer kurz)
ALT=$(ssh "$SERVER" "for f in relay/relay.js Caddyfile; do sha256sum $ZIEL/\$f 2>/dev/null | cut -c1-16 || echo fehlt; done")
RELAY_ALT=$(echo "$ALT" | sed -n 1p); CADDY_ALT=$(echo "$ALT" | sed -n 2p)
RELAY_NEU=$(shasum -a 256 deploy/server/relay/relay.js | cut -c1-16)
CADDY_NEU=$(shasum -a 256 deploy/server/Caddyfile | cut -c1-16)
scp -q deploy/server/compose.yaml deploy/server/Caddyfile "$SERVER:$ZIEL/"
scp -q deploy/server/relay/relay.js "$SERVER:$ZIEL/relay/"

ssh "$SERVER" "set -e; cd $ZIEL
  chown -R root:root site.neu relay && chmod -R u=rwX,go=rX site.neu relay
  mkdir -p site && rm -rf site/* && cp -a site.neu/. site/ && rm -rf site.neu
  docker compose up -d --quiet-pull
  if [ '$RELAY_ALT' != '$RELAY_NEU' ]; then docker compose restart relay; fi
  if [ '$CADDY_ALT' != '$CADDY_NEU' ]; then
    docker compose exec -T web caddy validate --config /etc/caddy/Caddyfile >/dev/null
    docker compose restart web
  fi
  docker compose ps --format '{{.Name}}: {{.Status}}'"
echo "Fertig: https://drift-simulator.2-29-223-205.sslip.io/"

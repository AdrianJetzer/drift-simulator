#!/bin/sh
# Bringt den aktuellen Stand des Spiels auf den Hetzner-Server.
# Aufruf im Projektordner: sh deploy/deploy.sh
# Den Eintrag im vorderen Caddy des Servers (/opt/specrun/caddy/Caddyfile) legt dieses Skript nicht an.
set -eu
SERVER="${DRIFT_SERVER:-root@2.29.223.205}"
ZIEL=/srv/drift-simulator
cd "$(dirname "$0")/.."

ssh "$SERVER" "mkdir -p $ZIEL/site.neu $ZIEL/relay && rm -rf $ZIEL/site.neu/*"
# Nur das Spiel selbst: index.html, admin/, js/, models/, images/, music/ und vendor/
COPYFILE_DISABLE=1 tar -czf - --exclude .DS_Store index.html admin js models images music vendor | ssh "$SERVER" "tar -xzf - -C $ZIEL/site.neu"

# Online-Dienst und Caddy nur neu starten, wenn sich ihre Dateien geändert haben (ein Neustart trennt alle Fahrer kurz)
ALT=$(ssh "$SERVER" "cat $ZIEL/relay/relay.js $ZIEL/relay/room.js $ZIEL/relay/bots.js $ZIEL/relay/track.js 2>/dev/null | sha256sum | cut -c1-16; sha256sum $ZIEL/Caddyfile 2>/dev/null | cut -c1-16")
RELAY_ALT=$(echo "$ALT" | sed -n 1p); CADDY_ALT=$(echo "$ALT" | sed -n 2p)
# Raum und Computer-Gegner (js/room.js, js/bots.js) laufen auch im Spiel (Offline-Modus). Der Dienst braucht sie samt Strecken, darum liegen sie dort noch einmal
RELAY_NEU=$(cat deploy/server/relay/relay.js js/room.js js/bots.js js/track.js | shasum -a 256 | cut -c1-16)
CADDY_NEU=$(shasum -a 256 deploy/server/Caddyfile | cut -c1-16)
scp -q deploy/server/compose.yaml deploy/server/Caddyfile "$SERVER:$ZIEL/"
scp -q deploy/server/relay/relay.js js/room.js js/bots.js js/track.js "$SERVER:$ZIEL/relay/"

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

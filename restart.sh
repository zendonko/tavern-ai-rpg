#!/bin/sh
set -eu
cd "$(dirname "$0")"
test -s .env
docker image inspect tavern-rpg:local >/dev/null
docker stop tavern-rpg
docker rm tavern-rpg
docker run -d --restart unless-stopped --name tavern-rpg --env-file .env -e HOST=0.0.0.0 -v tavern-data:/app/data -p 127.0.0.1:3100:3100 tavern-rpg:local

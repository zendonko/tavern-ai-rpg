#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p backups
file=game-$(date -u +%Y%m%d-%H%M%S).sqlite
docker exec tavern-rpg node --input-type=module -e "import {DatabaseSync,backup} from 'node:sqlite'; const db=new DatabaseSync('data/game.sqlite');await backup(db,'/tmp/$file');const copy=new DatabaseSync('/tmp/$file');console.log(copy.prepare('PRAGMA integrity_check').get()); console.log(copy.prepare('SELECT count(*) AS rooms FROM rooms').get())"
docker cp tavern-rpg:/tmp/$file backups/$file
chmod 600 backups/$file
echo backups/$file

#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Pehle https://nodejs.org se Node.js (LTS) install karo."; exit 1; }
[ -d server/node_modules ] || (cd server && npm install)
[ -d client/node_modules ] || (cd client && npm install)
if [ ! -f server/.env ]; then
  cp server/.env.example server/.env
  K=$(LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | head -c 40)
  sed -i.bak "s/^JWT_SECRET=.*/JWT_SECRET=$K/" server/.env && rm -f server/.env.bak
fi
(cd server && npm start) &
(cd client && npm run dev) &
sleep 8; open http://localhost:5173
wait

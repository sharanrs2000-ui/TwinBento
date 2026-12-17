#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then
  echo "Health Chat needs Node.js 20 or newer. Install it from https://nodejs.org, then open this again."
  read -k 1; exit 1
fi
if curl -s -o /dev/null --max-time 1 http://localhost:4317/; then open http://localhost:4317; exit 0; fi
(sleep 1; open http://localhost:4317) &
exec node server.mjs

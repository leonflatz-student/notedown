#!/usr/bin/env bash
# Opens two Git Bash windows: the API (http://localhost:5070) and the frontend (http://localhost:5173).
# Ctrl+C in a window, or closing it, stops that app. A window stays open if its app fails.
set -e
cd "$(dirname "$0")"

[ -d frontend/node_modules ] || npm install --prefix frontend

open_window() { # title, command
  mintty --title "$1" --hold error -o ConfirmExit=no --exec bash -c "$2" &
}

open_window "Notedown API" "exec dotnet run --project api"
# The API takes longer to start, and open tabs would hit the proxy before it is up. Give up waiting after about a minute.
wait_for_api='echo "Waiting for the API..."; for _ in {1..120}; do (: < /dev/tcp/localhost/5070) 2> /dev/null && break; sleep 0.5; done'
# Run vite directly: stopping the npm wrapper on Windows can leave vite running.
open_window "Notedown frontend" "$wait_for_api; cd frontend && exec node node_modules/vite/bin/vite.js"

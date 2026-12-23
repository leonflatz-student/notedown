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
# Run vite directly: stopping the npm wrapper on Windows can leave vite running.
open_window "Notedown frontend" "cd frontend && exec node node_modules/vite/bin/vite.js"

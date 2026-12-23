# Notedown

Notedown is a collaborative Markdown note canvas that needs no account. Notes are colored cards on a shared,
infinite canvas that you can pan, zoom, drag and resize.

- A new note is local: it is private to your browser (identified by a random client id in `localStorage`)
  until an admin accepts it. Accepted notes are global and appear live for everyone.
- Editing or deleting a global note creates a proposal. The admin reviews it in a diff view and accepts or declines it.
  Declining never loses the author's text.
- A note is deleted after 30 days without a change (position, color, text or a proposal). Anyone who can see it can set
  another time, from 1 day to 1 year, in its right-click menu. The API checks at startup and then every hour.
- Undo and redo cover your own changes since the page was loaded.
- The optional email in the settings is stored for future notifications. Nothing is sent yet.

The backend is an ASP.NET Core Web API with EF Core on SQLite and SignalR (`api/`). The frontend is React and
TypeScript with Vite (`frontend/`).

## Run

Start both from Git Bash on Windows. Each app opens in its own window; press Ctrl+C there or close it to stop that app:

```
./dev.sh
```

Or start them separately.

API (http://localhost:5070). In Development the database is created and migrated automatically:

```
dotnet run --project api
```

Frontend (http://localhost:5173, proxies `/api` to the API):

```
cd frontend
npm install
npm run dev
```

## Admin

Open `/admin` in the frontend. The browser asks for credentials (HTTP Basic auth), which come from the
`Admin:Username` and `Admin:Password` settings. The development defaults are in `api/appsettings.Development.json`.
Set real ones with user-secrets or environment variables:

```
dotnet user-secrets init --project api   # once
dotnet user-secrets set "Admin:Username" "me" --project api
dotnet user-secrets set "Admin:Password" "a-long-password" --project api
# or: Admin__Username / Admin__Password
```

The queue updates live. If an author changes an item you have open, you have to load the new version before you can
decide on it.

Basic auth sends the password in every request, so use HTTPS anywhere outside local development.

## Checks

```
dotnet build
dotnet test
cd frontend && npm run build && npm run lint
```

`api/Notedown.Api.http` has sample requests for notes and the admin review endpoints.

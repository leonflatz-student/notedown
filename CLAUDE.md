

Notedown is a notes app: an ASP.NET Core Web API (`API/`) and a React frontend (`frontend/`).

## Stack
- **Backend:** .NET 10, ASP.NET Core with controllers, EF Core (code first) on SQLite. Solution file: `Notedown.slnx`.
- **Frontend:** React + TypeScript and Vite. Use plain `fetch` through `src/api.ts`; there's no state or UI library.

## Commands
- API: `dotnet run --project API`, which listens on http://localhost:5070
- Frontend: `cd frontend && npm run dev`, which serves http://localhost:5173 and proxies `/api` to the API
- Check before finishing: `dotnet build`, plus `npm run build && npm run lint` in `frontend/`
- Schema change: `dotnet ef migrations add <PascalCaseName> --project API`

## Backend conventions
- Namespaces match folders (`Notedown.Api.Models`, `.Data`, `.Dtos`, `.Controllers`), file-scoped.
- Entities live in `Models/` and are never returned directly. Map them to records in `Dtos/`.
- Routes are `api/[controller]` and plural (`/api/notes`). Use async EF calls everywhere.
- Inject dependencies through primary constructors. Nullable reference types stay enabled.
- Store all `DateTime` values in UTC (`DateTime.UtcNow`); `AppDbContext` marks values read from the database as UTC.
- Never edit a migration that has been committed. Add a new one instead.

## Frontend conventions
- Use function components and hooks, in strict TypeScript. Type API shapes in `src/api.ts` to mirror the backend DTOs (camelCase).
- All HTTP calls go through `src/api.ts`, using relative `/api/...` URLs. Never hard-code the API host.
- Style with plain CSS and the variables in `index.css`. Keep support for light and dark mode.

## General
- Keep changes small and focused, and don't add packages without a clear need.
- Don't commit `*.db` files, `bin/`, `obj/`, `node_modules/` or `dist/`.

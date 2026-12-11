# Notedown Canvas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the title/list notes app with a shared, live, infinite Markdown canvas. Drafts are private per browser, edits to public notes are proposals, and an admin reviews them with diffs.

**Architecture:** Controllers own all writes and visibility rules. After saving, they call `NoteBroadcaster`, which pushes events through a SignalR hub to everyone or to the `client:{id}` group of one browser. The React frontend keeps notes in one `useNotes` hook that loads over REST and merges hub events. The canvas, minimap and sidebar are hand-written components, and their viewport math lives in pure functions.

**Tech Stack:** .NET 10, ASP.NET Core controllers, EF Core on SQLite, SignalR. React 19, TypeScript, Vite. react-markdown, remark-gfm, diff (jsdiff), @microsoft/signalr. Tests: xUnit and Microsoft.AspNetCore.Mvc.Testing.

**Spec:** `docs/superpowers/specs/2026-12-11-notedown-canvas-design.md`. Read it before any task; it is the source of truth for the rules.

## Global Constraints

- Follow `CLAUDE.md`. Namespaces match folders (`Notedown.Api.*`) and are file-scoped. Use primary constructors, async EF everywhere, `DateTime.UtcNow`, and DTO records only (entities are never returned).
- Never edit `api/Migrations/20261211091548_InitialCreate*`. The only new migration is `CanvasNotes`.
- Frontend packages: only `react-markdown`, `remark-gfm`, `diff`, `@microsoft/signalr`. Backend test packages: only the ones `dotnet new xunit` adds, plus `Microsoft.AspNetCore.Mvc.Testing`. Nothing else.
- Every HTTP call goes through `frontend/src/api.ts` with relative `/api/...` or `/hubs/...` URLs. No `dangerouslySetInnerHTML`.
- Plain CSS with native nesting and `@layer reset, tokens, components;`, one `.css` file per component, and the variables in `index.css`. Light and dark mode both work.
- Note colors: `--note-red: #d99799`, `--note-orange: #d9ac8f`, `--note-yellow: #cbc394`, `--note-green: #82c78c`, `--note-blue: #94b4d9`. Text on notes is always dark.
- Limits: content ≤ 20,000 characters. Width is clamped to 160–2000 and height to 100–2000. `CreatorEmail` ≤ 320 characters. Zoom ranges from 0.2 to 3. The sidebar is 220–480 px wide. Content saves 400 ms after typing stops. A new note is 260×180 and yellow.
- Client id: `crypto.randomUUID()`, stored in `localStorage["notedown.clientId"]`. It is sent as the `X-Client-Id` header and as the hub query parameter `clientId`. The SignalR group is `client:{guid}`.
- Commits are short and pragmatic, one line, with **no `Co-Authored-By` or any other Claude attribution**. Commit after every task.
- Before finishing any task: `dotnet build` and `dotnet test` pass. For frontend tasks, `npm run build && npm run lint` in `frontend/` also pass.

## Review Focus

1. **Typing while your own echo arrives.** A hub `noteUpserted` or a PATCH response for a note you are typing in must not overwrite the textarea while your debounced save is still pending (Task 7).
2. **A second tab of the same browser.** It shares the client id, so it gets private events too. Its revision overlay must update from `revisionChanged` without a reload (Task 4 test, Task 7 merge).
3. **A global note deleted while someone is editing it.** `noteDeleted` removes it, and the pending debounced save for that id is cancelled, not sent as a 404 (Task 7).
4. **The admin accepts something that changed in the meantime.** A stale `submittedAt` gets `409`, and the page reloads the queue (Task 5 test, Task 10).
5. **Hub reconnect after the API restarts.** The client reloads `GET /api/notes` on `onreconnected`, so it doesn't show stale notes (Task 7).

---

## File Structure

Backend (`api/`):
- `Models/NoteEnums.cs`: `NoteColor`, `NoteState`, `ReviewStatus`, `RevisionKind`.
- `Models/Note.cs` (rewritten) and `Models/NoteRevision.cs`.
- `Models/NoteLimits.cs`: constants for the limits above.
- `Data/AppDbContext.cs`: adds `Revisions`, conversions, indexes.
- `Dtos/NoteDtos.cs`, `Dtos/NoteMapping.cs`, `Dtos/AdminDtos.cs`.
- `Http/ClientIdExtensions.cs`: `HttpRequest.GetClientId()`.
- `Http/AdminBasicAuthMiddleware.cs`.
- `Hubs/NotesHub.cs` and `Hubs/NoteBroadcaster.cs`.
- `Controllers/NotesController.cs` (rewritten) and `Controllers/AdminController.cs`.
- `Program.cs`: JSON enums, SignalR, the hub route, the admin middleware, and `public partial class Program;`.

Tests (`Notedown.Api.Tests/`, added to `Notedown.slnx`):
- `NotedownFactory.cs`: in-memory SQLite, admin credentials, a recording hub context.
- `RecordingHubContext.cs`.
- `TestClient.cs`: helpers.
- `NotesApiTests.cs`, `BroadcastTests.cs`, `AdminApiTests.cs`.

Frontend (`frontend/src/`):
- `api.ts`, `clientId.ts`.
- `App.tsx` (page switch), `index.css` (layers and tokens).
- `lib/viewport.ts`, `lib/noteDisplay.ts`.
- `lib/markdown/Markdown.tsx`, `lib/markdown/remarkTags.ts`, `lib/markdown/Markdown.css`.
- `hooks/useLocalStorage.ts`, `hooks/useNotes.ts`, `hooks/useViewport.ts`.
- `pages/CanvasPage/*`, `pages/AdminPage/*` (including `DiffView.tsx`).
- `components/Sidebar/*`, `components/Island/*`, `components/SearchIsland/*`, `components/Minimap/*`,
  `components/BottomBar/*`, `components/SettingsOverlay/*`, `components/Canvas/*`, `components/NoteCard/*`,
  `components/ContextMenu/*`.
- Each component folder holds `Name.tsx` and `Name.css`. Delete `App.css`.

---

### Task 1: Data model, migration, test harness

**Files:**
- Create: `api/Models/NoteEnums.cs`, `api/Models/NoteRevision.cs`, `api/Models/NoteLimits.cs`, `api/Migrations/*_CanvasNotes.cs` (generated)
- Modify: `api/Models/Note.cs`, `api/Data/AppDbContext.cs`, `api/Program.cs`, `Notedown.slnx`
- Create: `Notedown.Api.Tests/` (`dotnet new xunit`), `NotedownFactory.cs`, `RecordingHubContext.cs` (stub for now: see Task 4), `TestClient.cs`, `SchemaTests.cs`
- Temporarily: `api/Controllers/NotesController.cs` reduced to `GET` only (it doesn't compile against the new model; Task 2 rewrites it), and `api/Dtos/NoteDto.cs` deleted.

**Interfaces:**
- Produces:
  - `enum NoteColor { Red, Orange, Yellow, Green, Blue }`, `enum NoteState { Local, Global }`,
    `enum ReviewStatus { Pending, Declined }`, `enum RevisionKind { Edit, Delete }`.
  - `Note { Guid Id = Guid.CreateVersion7(); string Content = ""; NoteColor Color; double X, Y, Width, Height;
    NoteState State; ReviewStatus? ReviewStatus; Guid? Creator; string? CreatorEmail; DateTime CreatedAt, UpdatedAt;
    List<NoteRevision> Revisions }`.
  - `NoteRevision { Guid Id = Guid.CreateVersion7(); Guid NoteId; Note Note; RevisionKind Kind; string Content = "";
    ReviewStatus Status; Guid Creator; string? CreatorEmail; DateTime CreatedAt, UpdatedAt }`.
  - `static class NoteLimits { MaxContent = 20000, MinWidth = 160, MaxWidth = 2000, MinHeight = 100,
    MaxHeight = 2000, MaxEmail = 320 }`.
  - `AppDbContext.Revisions`.
  - `NotedownFactory : WebApplicationFactory<Program>` with environment `"Testing"`, a shared open
    `SqliteConnection("DataSource=:memory:")`, `EnsureCreated()`, and config `Admin:Username=admin`,
    `Admin:Password=secret`. It exposes `RecordingHubContext Hub` and `CreateClientFor(Guid? clientId)`, which returns
    an `HttpClient` with `X-Client-Id` set when the id is non-null.

- [ ] **Step 1:** Scaffold `dotnet new xunit -o Notedown.Api.Tests`. Add a project reference to `api/Notedown.Api.csproj`, add the `Microsoft.AspNetCore.Mvc.Testing` package, and add the project to `Notedown.slnx`.
- [ ] **Step 2: Write the failing test** `SchemaTests.Note_and_revision_round_trip`. It creates a `Note` with a `NoteRevision` through the factory's `AppDbContext` scope, reads it back, and asserts `Color == NoteColor.Blue`, `revision.Kind == RevisionKind.Delete`, `note.Id.Version == 7`, and `CreatedAt.Kind == DateTimeKind.Utc`. A second test, `Unique_revision_per_note_and_creator`, adds two revisions with the same `(NoteId, Creator)` and asserts `SaveChangesAsync` throws `DbUpdateException`.
- [ ] **Step 3: Run** `dotnet test`. Expected: a compile failure (the types don't exist yet).
- [ ] **Step 4: Implement the model.**
  - `AppDbContext` stores the enums as strings (`HasConversion<string>()`).
  - `Content` has max length `NoteLimits.MaxContent`, and `CreatorEmail` has max length `MaxEmail`.
  - `Note.HasMany(Revisions).WithOne(Note).OnDelete(Cascade)`.
  - Unique index on `NoteRevision(NoteId, Creator)`.
  - `Program.cs`: skip `Migrate()` unless the environment is Development, and add `public partial class Program;`.
  - Trim `NotesController` to a `GET` that compiles (`Ok()` stub) so the build stays green.
- [ ] **Step 5:** Generate the migration with `dotnet ef migrations add CanvasNotes --project api`. If EF emits an `AlterColumn` from `int` to `Guid` on `Id`, edit the **new** migration so it drops `Notes` and creates it fresh (spec: dev data is not preserved). Delete the local `api/notedown.db`, then run `dotnet run --project api` once and check that it starts and migrates.
- [ ] **Step 6: Run** `dotnet build && dotnet test`. Expected: both tests PASS.
- [ ] **Step 7: Commit** with the message `new note model, CanvasNotes migration, test project`.

### Task 2: Notes API: read, create, patch with visibility rules

**Files:**
- Create: `api/Http/ClientIdExtensions.cs`, `api/Dtos/NoteDtos.cs`, `api/Dtos/NoteMapping.cs`, `Notedown.Api.Tests/NotesApiTests.cs`
- Modify: `api/Controllers/NotesController.cs`, `api/Program.cs`, `Notedown.Api.Tests/TestClient.cs`, `api/Notedown.Api.http`

**Interfaces:**
- Consumes: the Task 1 model and `NoteLimits`.
- Produces:
  - `static Guid? GetClientId(this HttpRequest request)`, which parses `X-Client-Id`.
  - `record RevisionDto(RevisionKind Kind, string Content, ReviewStatus Status)`.
  - `record NoteDto(Guid Id, string Content, NoteColor Color, double X, double Y, double Width, double Height,
    NoteState State, ReviewStatus? ReviewStatus, RevisionDto? MyRevision, DateTime CreatedAt, DateTime UpdatedAt)`.
  - `record CreateNoteRequest(double X, double Y, double Width, double Height, NoteColor Color, string? Content)`.
  - `record PatchNoteRequest(double? X, double? Y, double? Width, double? Height, NoteColor? Color, string? Content)`.
  - `static NoteDto ToDto(this Note note, NoteRevision? mine)` and `static RevisionDto ToDto(this NoteRevision r)`.
  - JSON: enums as camelCase strings (`JsonStringEnumConverter(JsonNamingPolicy.CamelCase)`).
  - Test helpers in `TestClient`:
    - `Task<NoteDto> CreateNote(HttpClient c, string content = "")`
    - `Task<NoteDto> Patch(HttpClient c, Guid id, object body)`
    - `Task<List<NoteDto>> List(HttpClient c)`
    - `Task<NoteDto> MakeGlobal(NotedownFactory f, Guid owner, string content)`: sets the state directly in the
      DB for now; Task 5 may switch it to the admin endpoint.

- [ ] **Step 1: Write the failing tests** in `NotesApiTests`, using clients A and B:
  - `List_shows_globals_and_own_locals_only`: A creates a local note. Its id is in `List(A)` and not in `List(B)`.
  - `List_without_client_id_returns_globals_only`: returns `200`, with no local notes.
  - `Writes_without_client_id_return_400`: POST and PATCH without the header return `400`.
  - `Patch_other_clients_local_returns_404`.
  - `New_note_has_null_review_status_until_content`:
    - After create, `ReviewStatus == null`.
    - After patching `content: "  "`, it is still null.
    - After patching `content: "hi"`, it is `Pending`.
  - `Editing_declined_local_resubmits`: with the note's `ReviewStatus` set to Declined in the DB, a content patch
    sets it to `Pending`.
  - `Layout_and_color_on_global_apply_for_anyone`: B patches `x: 500, color: "red"` on a global note. The response
    and `List(A)` show `X == 500` and `Color == Red`.
  - `Content_on_global_creates_private_revision`: B patches content on a global note:
    - The published `Content` is unchanged.
    - B's `MyRevision` is `{ Edit, "new", Pending }`.
    - `List(A)` shows `MyRevision == null`.
  - `Second_content_patch_updates_same_revision`: there is exactly one revision row for `(note, B)`.
  - `Sizes_are_clamped`: width `50` gives `160`, and height `5000` gives `2000`.
  - `Invalid_input_returns_400`: each of these returns `400`:
    - content of 20,001 characters
    - `color: 99`
    - `color: "purple"`
    - `x` as a non-finite value: JSON can't express one, so also unit-test the validator with `double.NaN`
- [ ] **Step 2: Run** `dotnet test --filter NotesApiTests`. Expected: FAIL.
- [ ] **Step 3: Implement** `GetAll`, `Create` and `Patch` in `NotesController(AppDbContext db)`, with `[Route("api/[controller]")]` and `{id:guid}`.
  - Visible lookup: `n.Id == id && (n.State == Global || n.Creator == clientId)`. Anything else returns `404`.
  - A private static `string? Validate(...)` checks that enums are defined (`Enum.IsDefined`), that numbers are finite, and the content length. Clamp sizes after validation.
  - `UpdatedAt` is touched on every write.
  - Update `Notedown.Api.http` with sample requests.
- [ ] **Step 4: Run** `dotnet test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `notes api with local/global visibility`.

### Task 3: Notes API: delete, delete request, withdraw

**Files:**
- Modify: `api/Controllers/NotesController.cs`, `Notedown.Api.Tests/NotesApiTests.cs`

**Interfaces:**
- Produces:
  - `DELETE /api/notes/{id}` returns:
    - `204` for your own local note
    - `202` with a `NoteDto` carrying `MyRevision.Kind == Delete` for a global note
    - `404` otherwise
  - `DELETE /api/notes/{id}/revision` returns `200` with a `NoteDto` whose `MyRevision == null`, or `404` when the note
    isn't visible.

- [ ] **Step 1: Write the failing tests:**
  - `Delete_own_local_removes_it`
  - `Delete_other_local_returns_404`
  - `Delete_global_creates_delete_request`: returns `202`. The note is still in `List(A)`. B's revision has
    `Kind == Delete` and `Status == Pending`, and it keeps any earlier edit content.
  - `Withdraw_removes_own_revision_only`: A and B both have revisions. B withdraws. A's revision still exists.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** both actions. A delete request upserts the caller's revision: it sets `Kind = Delete` and `Status = Pending` and keeps `Content`. A content patch on a revision whose kind is Delete switches it back to `Edit`.
- [ ] **Step 4: Run** `dotnet test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `note delete and delete requests`.

### Task 4: SignalR hub and broadcasting

**Files:**
- Create: `api/Hubs/NotesHub.cs`, `api/Hubs/NoteBroadcaster.cs`, `Notedown.Api.Tests/BroadcastTests.cs`
- Modify: `api/Program.cs`, `api/Controllers/NotesController.cs`, `Notedown.Api.Tests/RecordingHubContext.cs`, `Notedown.Api.Tests/NotedownFactory.cs`

**Interfaces:**
- Produces:
  - `NotesHub : Hub` with `static string GroupFor(Guid clientId) => $"client:{clientId}"`. `OnConnectedAsync` adds
    the connection to that group when the query parameter `clientId` parses as a Guid. It has no client-callable methods.
  - Mapped at `/hubs/notes`. `AddSignalR().AddJsonProtocol(...)` uses the same camelCase enum converter.
  - `NoteBroadcaster(IHubContext<NotesHub> hub)`, registered scoped:
    - `Task NoteUpserted(Note note)`: sends `"noteUpserted"` with `note.ToDto(null)`. A global note goes to `Clients.All`; a local note goes to `Group(GroupFor(creator))` only, and nobody when the creator is null.
    - `Task NoteDeleted(Note note)`: sends `"noteDeleted"` with `note.Id`, with the same targeting.
    - `Task RevisionChanged(Guid noteId, Guid author, NoteRevision? revision)`: sends `"revisionChanged"` with
      `(noteId, revision?.ToDto())` to `Group(GroupFor(author))`.
  - `RecordingHubContext : IHubContext<NotesHub>` records `List<(string Target, string Method, object?[] Args)> Sent`.
    `Target` is `"all"` or `"group:{name}"`. The factory registers it as a singleton in place of the real context.
- Controller calls:
  - create, and layout or local-content patch: `NoteUpserted`
  - content on a global note, delete request, withdraw: `RevisionChanged`
  - local delete: `NoteDeleted`

- [ ] **Step 1: Write the failing tests:**
  - `Local_note_events_go_only_to_owner_group`: after A creates and patches a note, every recorded send has the
    target `group:client:{A}`, and none has `all`.
  - `Global_layout_change_goes_to_all_without_revision`: the target is `all`, and the payload `MyRevision` is null.
  - `Revision_changes_go_only_to_author_group`
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the hub and the broadcaster, inject `NoteBroadcaster` into the controller, and wire up `Program.cs` (`app.MapHub<NotesHub>("/hubs/notes")`).
- [ ] **Step 4: Run** `dotnet test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `signalr live updates`.

### Task 5: Admin auth and review API

**Files:**
- Create: `api/Http/AdminBasicAuthMiddleware.cs`, `api/Dtos/AdminDtos.cs`, `api/Controllers/AdminController.cs`, `Notedown.Api.Tests/AdminApiTests.cs`
- Modify: `api/Program.cs`, `api/appsettings.Development.json` (`"Admin": { "Username": "admin", "Password": "admin" }`), `api/Notedown.Api.http`

**Interfaces:**
- Produces:
  - `enum ReviewKind { NewNote, Edit, Delete }`.
  - `record ReviewItemDto(ReviewKind Kind, Guid Id, Guid NoteId, NoteColor Color, string? BaseContent,
    string ProposedContent, DateTime SubmittedAt)`:
    - For NewNote, `Id == NoteId` and `BaseContent` is null.
    - For Delete, `ProposedContent` is `""`.
  - `record ReviewDecisionRequest(DateTime SubmittedAt)`.
  - `GET /api/admin/reviews` returns pending items, oldest first: local notes with `ReviewStatus == Pending` and
    non-blank content, and revisions with `Status == Pending`.
  - `POST /api/admin/reviews/{id:guid}/accept` and `/decline`:
    - Return `404` when the id isn't pending.
    - Return `409` when `SubmittedAt != item.UpdatedAt`. Compare at millisecond precision, because SQLite round-trips ticks.
    - Return `204` on success.
  - Middleware is applied with `app.UseWhen(ctx => ctx.Request.Path.StartsWithSegments("/api/admin"), ...)` before
    `MapControllers`. It compares SHA-256 hashes of the given and configured values with
    `CryptographicOperations.FixedTimeEquals`. On failure it returns `401` with `WWW-Authenticate: Basic realm="notedown admin"`.
    With missing config it always returns `401`.
- Transitions and broadcasts follow the spec's "Admin accepts" and "Admin declines" rules:
  - Accept a new note: `NoteUpserted`, which now goes to everyone.
  - Accept an edit: `NoteUpserted`, plus `RevisionChanged(author, null)`.
  - Accept a delete: `NoteDeleted`, which goes to everyone.
  - Decline a local note: `NoteUpserted`, which goes to the owner.
  - Decline a revision: `RevisionChanged(author, rev)`.

- [ ] **Step 1: Write the failing tests:**
  - `Reviews_require_basic_auth`:
    - No header returns `401`, and the `WWW-Authenticate` header contains `Basic`.
    - A wrong password returns `401`.
    - `admin:secret` returns `200`.
  - `Missing_admin_config_rejects_everything`: a factory variant with no credentials returns `401` even for an
    empty `Basic` header.
  - `Queue_lists_only_pending_nonblank`: a blank local note, a declined local note and a pending one are created.
    Only the pending one is listed, plus a pending edit revision with `BaseContent == published content`.
  - `Accept_new_note_makes_it_global_for_everyone`: B's list contains the note, and the `noteUpserted` was sent to `all`.
  - `Accept_edit_replaces_content_and_rebases_others`:
    - A and B both propose edits. Accepting B's sets the published content to B's text.
    - B's revision is gone.
    - A's item is still pending, and its `BaseContent` is B's text.
  - `Accept_delete_removes_note_and_revisions`
  - `Decline_keeps_text_and_marks_declined`:
    - The author's `ReviewStatus` (or `MyRevision.Status`) is `Declined`.
    - The content is unchanged.
    - The item is no longer in the queue.
  - `Stale_submittedAt_returns_409`: the author edits after the queue was read. Accepting with the old timestamp
    returns `409`.
  - `Unknown_or_global_id_returns_404`
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the middleware, the DTOs and `AdminController(AppDbContext db, NoteBroadcaster broadcaster)` at `api/admin`. Switch `TestClient.MakeGlobal` to the accept endpoint.
- [ ] **Step 4: Run** `dotnet test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `admin review api with basic auth`.

### Task 6: Frontend plumbing and app shell

**Files:**
- Modify: `frontend/package.json` (via `npm install react-markdown remark-gfm diff @microsoft/signalr`), `frontend/vite.config.ts` (add `'/hubs': { target: 'http://localhost:5070', ws: true }`), `frontend/src/api.ts`, `frontend/src/App.tsx`, `frontend/src/index.css`
- Create: `src/clientId.ts`, `src/hooks/useLocalStorage.ts`, `src/components/Island/*`, `src/components/Sidebar/*`, `src/components/BottomBar/*`, `src/components/SettingsOverlay/*`, `src/pages/CanvasPage/*` (layout only), `src/pages/AdminPage/AdminPage.tsx` (placeholder)
- Delete: `src/App.css`

**Interfaces:**
- Produces in `api.ts`:
  - String-union types that mirror the DTOs: `NoteColor = 'red'|'orange'|'yellow'|'green'|'blue'`,
    `NoteState = 'local'|'global'`, `ReviewStatus = 'pending'|'declined'`, `RevisionKind = 'edit'|'delete'`,
    `ReviewKind = 'newNote'|'edit'|'delete'`.
  - Interfaces: `Revision`, `Note`, `CreateNote`, `PatchNote`, `ReviewItem`.
  - `NOTE_COLORS: readonly NoteColor[]`.
  - `class ApiError extends Error { status: number }`. `request()` throws it and adds the `X-Client-Id` header.
  - `notesApi`:
    - `list(): Promise<Note[]>`
    - `create(n: CreateNote): Promise<Note>`
    - `patch(id: string, p: PatchNote): Promise<Note>`
    - `remove(id: string): Promise<Note | null>`: null on `204`
    - `withdrawRevision(id: string): Promise<Note>`
  - `adminApi`:
    - `reviews(): Promise<ReviewItem[]>`
    - `accept(id: string, submittedAt: string): Promise<void>`
    - `decline(id: string, submittedAt: string): Promise<void>`
  - `connectNotesHub(h: { onUpserted(n: Note): void; onDeleted(id: string): void;
    onRevisionChanged(noteId: string, rev: Revision | null): void; onReconnected(): void }): HubConnection`. It is
    built with `withAutomaticReconnect()` and `/hubs/notes?clientId=...`, and the caller starts and stops it.
- `clientId.ts`: `getClientId(): string`.
- `useLocalStorage<T>(key: string, initial: T): [T, (v: T) => void]`.
- `type Mode = 'view' | 'edit'`. `CanvasPage` owns `mode` (persisted as `notedown.mode`) and `sidebarWidth` (persisted as `notedown.sidebarWidth`, clamped to 220–480).
- `Island` is a rounded panel wrapper: `<Island className? title?>`.
- `Sidebar` gets `width` and `onWidthChange`, and its right edge is a drag handle (pointer capture).
- `BottomBar` gets `mode`, `onModeChange` and `onOpenSettings`.
- `SettingsOverlay` gets `onClose`. It is an empty island with a heading and closes on Esc or a backdrop click.
- `App` renders `AdminPage` when `location.pathname` starts with `/admin`, and `CanvasPage` otherwise.

- [ ] **Step 1:** Install the packages and update the Vite proxy.
- [ ] **Step 2:** Write `index.css`:
  - `@layer reset, tokens, components;`
  - Tokens: islands background (`--bg-app`, one shade darker than `--island-bg`), `--island-radius: 12px`, `--gap: 8px`, `--accent` (purple, kept as is), and the five `--note-*` colors plus darker `--note-*-stripe` shades.
  - Light and dark mode both work.
- [ ] **Step 3:** Implement the files above. The canvas area is an empty dotted placeholder for now.
- [ ] **Step 4: Verify** with `cd frontend && npm run build && npm run lint`. Expected: no errors. Then a manual check with the API and `npm run dev`:
  - The sidebar resizes and keeps its width after a reload.
  - The gear opens and closes the settings overlay.
  - The mode toggle persists.
  - `/admin` shows the placeholder.
  - The OS dark and light modes both look right.
- [ ] **Step 5: Commit** with the message `frontend shell: api client, sidebar, settings`.

### Task 7: Notes state, canvas viewport, note cards

**Files:**
- Create: `src/lib/viewport.ts`, `src/lib/noteDisplay.ts`, `src/lib/markdown/*`, `src/hooks/useViewport.ts`, `src/hooks/useNotes.ts`, `src/components/Canvas/*`, `src/components/NoteCard/*`
- Modify: `src/pages/CanvasPage/CanvasPage.tsx`

**Interfaces:**
- `viewport.ts` contains pure functions:
  - `interface Viewport { x: number; y: number; zoom: number }`: canvas coordinate at the screen origin, and the zoom.
  - `interface Rect { x: number; y: number; width: number; height: number }`
  - `screenToCanvas(v, p: {x,y}): {x,y}`
  - `zoomAt(v, screenPoint, factor): Viewport`: keeps the point under the cursor fixed and clamps to 0.2–3.
  - `centerOn(v, canvasPoint, screenSize): Viewport`
  - `fitRect(rect: Rect, screenSize): Viewport`
  - `boundsOf(rects: Rect[]): Rect | null`
- `noteDisplay.ts`:
  - `displayContent(n: Note): string`: the revision content if `myRevision?.kind === 'edit'`, else `n.content`.
  - `isStriped(n): boolean`: local, or has `myRevision`.
  - `badgeFor(n): string | null`: one of 'pending', 'declined', 'edit pending', 'edit declined', 'deletion requested'.
  - `firstLine(content): string`: Markdown markers stripped, `'Untitled'` when empty.
  - `matchesQuery(n, q): boolean`: case-insensitive substring over `displayContent`. An empty query matches everything.
- `Markdown({ source }: { source: string })`: react-markdown with `remarkPlugins={[remarkGfm, remarkTags]}`.
  - `remarkTags` splits mdast `text` nodes on `/(^|\s)#([\p{L}\p{N}_\-/]+)/gu` into `{ type: 'tag' }` nodes, rendered
    through `components` as `<span class="tag">`. Use the `data.hName` and `data.hProperties` convention.
  - Code is untouched, because inline and block code aren't `text` nodes.
- `useViewport(): { viewport, setViewport, panBy(dx, dy), zoomAt(screenPoint, factor), centerOn(canvasPoint),
  fitRect(rect), containerRef }`. Screen size comes from a `ResizeObserver` on `containerRef`.
- `useNotes(): { notes: Note[]; error: string | null; createNote(at: {x,y}): Promise<Note | undefined>;
  updateLayout(id, l: Partial<Rect>): void; setColor(id, c: NoteColor): void; setContent(id, text: string): void;
  deleteNote(id): void; withdrawRevision(id): void }`.
  - It loads on mount. It connects the hub with a `stop()` on cleanup that tolerates StrictMode (catch the error
    when stop runs during start). It reloads on reconnect.
  - Merge rule for `onUpserted`: when the incoming note is global and has `myRevision === null`, keep the existing
    `myRevision`.
  - Pending-typing guard: `setContent` updates the state optimistically and debounces a PATCH (400 ms) per id. For
    a global note, the optimistic change is to `myRevision = { kind: 'edit', content, status: 'pending' }`. While a
    save for an id is pending or in flight, incoming content for that id (from the hub or the response) is ignored,
    but layout and color fields are applied.
  - `onDeleted` cancels any pending save for that id.
  - Layout and color updates are optimistic. On failure: reload and set `error`.
- `Canvas` props: `notes`, `mode`, `viewport` handlers, `dimmed: (n) => boolean` (wired in Task 9),
  `onContextMenu(e, noteId | null)`, and the note callbacks from `useNotes`.
  - Background: `radial-gradient` dots, whose `background-size` and `background-position` follow the viewport.
  - Note layer: `transform: translate(...) scale(zoom)`.
  - Wheel pans. Ctrl+wheel zooms (the trackpad pinch arrives as ctrl+wheel). Use a non-passive listener with
    `preventDefault`.
  - Dragging empty space pans.
- `NoteCard` props: `note`, `mode`, `zoom`, `dimmed`, `onMove(Rect)`, `onCommitLayout(Rect)`, `onContent(text)`, `onContextMenu`.
  - Header bar: drags the note. Divide deltas by `zoom`.
  - Four corner handles resize it. Each corner moves the correct edges, and the size is clamped to 160–2000 × 100–2000.
  - Local state is updated during the drag. `onCommitLayout` is called once on pointer-up.
  - The body is `<Markdown>` in view mode and a `<textarea>` in edit mode.
  - Stripes come from `isStriped`, and the badge from `badgeFor`.
  - Dimmed notes get `opacity: .25`.

- [ ] **Step 1:** Implement `viewport.ts` and `noteDisplay.ts`. Check them with a temporary assertion script run through `node --experimental-strip-types` from the scratch directory (no test framework is added):
  - `zoomAt` at 3 with factor 2 stays at 3.
  - `screenToCanvas` after `zoomAt` keeps the cursor point.
  - `fitRect` of `{0,0,1000,500}` in an 800×400 screen gives zoom 0.8.
  - `badgeFor` covers every state.
- [ ] **Step 2:** Implement the Markdown component and `remarkTags`. Check by hand in view mode that `# Heading` is a heading, `#tag` is a pill and `` `#nottag` `` stays code.
- [ ] **Step 3:** Implement `useViewport`, `useNotes`, `Canvas` and `NoteCard`, and wire them into `CanvasPage`. For this task, double-clicking empty canvas creates a note there; Task 8 removes that.
- [ ] **Step 4: Verify** with `npm run build && npm run lint`. Expected: clean. Then a manual check with two browsers (Chrome and a private window = two client ids):
  - A's new note is striped and invisible to B.
  - Dragging and resizing persist after a reload.
  - Zoom stays anchored at the cursor.
  - Typing in edit mode doesn't jump or lose characters.
  - After an admin accept through `Notedown.Api.http`, the note appears live for B, solid.
  - B moves a global note, and A sees it move on release.
  - Restarting the API reconnects both browsers.
- [ ] **Step 5: Commit** with the message `canvas with live notes, drag, resize, markdown`.

### Task 8: Context menu

**Files:**
- Create: `src/components/ContextMenu/*`
- Modify: `src/pages/CanvasPage/CanvasPage.tsx`, `src/components/Canvas/Canvas.tsx` (remove the double-click create)

**Interfaces:**
- `ContextMenu({ at: {x,y}, items: MenuItem[], onClose })`. `MenuItem = { label: string; onSelect(): void; danger?: boolean } | { colors: true; current: NoteColor; onPick(c: NoteColor): void }`.
  - Positioned in screen coordinates and kept inside the window.
  - Closes on Esc, an outside pointerdown, scrolling or zooming.
  - Uses `role="menu"` and `role="menuitem"`, and arrow-key navigation.
- Items:
  - Empty canvas: "New note here" (a 260×180 yellow note at the cursor's canvas point), then "Switch to view mode" or "Switch to edit mode".
  - On a note:
    - The color swatch row, then the mode switch.
    - "Delete" for your own local note, or "Request deletion" for a global note without a pending delete request.
    - "Discard my changes" when `myRevision` is set.
- The native menu is suppressed only over the canvas.

- [ ] **Step 1:** Implement the menu and wire it up.
- [ ] **Step 2: Verify** with build and lint, then a manual check of every menu item in both states. A global delete request shows the "deletion requested" badge, and "Discard my changes" removes it.
- [ ] **Step 3: Commit** with the message `canvas context menu`.

### Task 9: Search island and minimap

**Files:**
- Create: `src/components/SearchIsland/*`, `src/components/Minimap/*`
- Modify: `src/pages/CanvasPage/CanvasPage.tsx`, `src/components/Sidebar/Sidebar.tsx`

**Interfaces:**
- `CanvasPage` holds `query`. Both `Canvas.dimmed` and the minimap use `n => !matchesQuery(n, query)`.
- `SearchIsland({ notes, query, onQuery, onPick(note) })`:
  - The list shows the matching notes with `firstLine`, a color dot, and a striped dot when `isStriped`.
  - `onPick` calls `centerOn` at the note's center.
- `Minimap({ notes, viewport, screenSize, dimmed, onCenter(canvasPoint), onFit(rect) })`:
  - World bounds are `boundsOf(notes ∪ the visible canvas rect)` plus 10% padding, scaled to fit the island.
  - Each note is drawn as an absolutely positioned div. A striped note uses
    `linear-gradient(135deg, color 50%, transparent 50%)` with a 1px border in its color; a global note is solid.
    Dimmed notes get `opacity .25`. The view is drawn as an outlined rectangle.
  - Interaction:
    - A click (a pointer moving less than 4 px) calls `onCenter`.
    - A drag draws a selection rectangle, and on release calls `onFit` in canvas coordinates. Ignore drags smaller
      than 4 px.
- The sidebar stacks the search island (flexible height, scrolls), the minimap island (fixed height, about 180 px) and the bottom bar.

- [ ] **Step 1:** Implement both components and wire them up.
- [ ] **Step 2: Verify** with build and lint, then a manual check:
  - Typing filters the list and dims non-matching notes on the canvas and the minimap.
  - Clicking an entry centers the note.
  - Clicking the minimap centers on that point.
  - Dragging a rectangle frames exactly that region.
  - Local notes appear diagonally halved.
- [ ] **Step 3: Commit** with the message `search island and minimap`.

### Task 10: Admin page

**Files:**
- Create: `src/pages/AdminPage/AdminPage.tsx`, `AdminPage.css`, `DiffView.tsx`, `DiffView.css`

**Interfaces:**
- `AdminPage` loads `adminApi.reviews()`:
  - The left island is a list of items (oldest first) with the kind label ("New note", "Edit", "Deletion"), a color chip, `firstLine(proposedContent || baseContent)` and a relative time.
  - The right island shows the selected item's `DiffView` and the Accept and Decline buttons.
  - After an action, it reloads and selects the next item.
  - An `ApiError` 401 shows "Login required. Reload to enter admin credentials."
  - An `ApiError` 409 shows "This item changed since you opened it" and reloads.
- `DiffView({ base, proposed }: { base: string; proposed: string })` uses `diffLines(base, proposed)` from `diff`:
  - Unified rows, each with an old and new line-number gutter, a `+`, `−` or blank sign, and a green or red tinted background that works in both themes.
  - Shows the raw text, monospace, no Markdown rendering.
  - A new note uses `base = ""`. A deletion uses `proposed = ""`.

- [ ] **Step 1:** Implement both components.
- [ ] **Step 2: Verify** with build and lint, then a manual check:
  - Opening `/admin` shows the browser's Basic prompt.
  - Wrong credentials show the login message.
  - All three item kinds show correct diffs.
  - Accepting a new note makes it appear live on an open canvas.
  - Declining shows "declined" to its author.
  - Editing in a second tab, then accepting in the stale view, shows the 409 message.
- [ ] **Step 3: Commit** with the message `admin review page with diff`.

### Task 11: Final pass

**Files:**
- Modify: `README.md` (how to run it, the admin credentials config, the dev-only note about Basic auth over HTTP), `api/Notedown.Api.http`

- [ ] **Step 1:** Run the full check: `dotnet build && dotnet test`, then in `frontend/` run `npm run build && npm run lint`. Expected: everything green, with the test count reported.
- [ ] **Step 2:** Manually walk through the five Review Focus items in the browser.
- [ ] **Step 3: Commit** with the message `readme and final cleanup`.

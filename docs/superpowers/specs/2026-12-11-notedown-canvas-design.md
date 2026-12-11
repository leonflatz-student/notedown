# Notedown canvas: design

Date: 2026-12-11. Status: reviewed by a builder, awaiting final approval.

## Intent

Notedown is a note-taking app for collaboration that needs no account. Notes are colored Markdown cards on a shared,
infinite, dotted canvas. Anyone can draft notes. An admin reviews what becomes public: drafts stay private to
their author's browser until accepted, and edits or deletions of public notes are proposals the admin accepts or
declines. Approved changes and layout changes appear live for everyone.

The look is JetBrains Rider's "islands" theme: rounded, floating panels on a slightly darker background.

## Goals

- Canvas: pan, zoom, drag notes, resize notes from their corners, a dotted background, and a custom right-click menu.
- Sidebar islands: a searchable note list, a minimap, and a bottom row with a settings icon and a view/edit toggle.
- Notes are Obsidian-style raw Markdown, shown raw in edit mode and rendered in view mode.
- Local (private, striped) and global (public, solid) notes, plus an admin review queue with a git-like diff.
- Live updates over websockets (SignalR).

## Non-goals (for now)

- Accounts and login for regular users. The settings page stays empty, and the email field is stored but never set.
- Real-time co-editing of the same text (no CRDT). The last write wins.
- Admin tools beyond the queue: no direct deletion or editing by the admin, and no live updates on the admin page
  (it reloads after each action).
- Serving the frontend from ASP.NET or deploying to production.

## Anti-goals

- A local note or pending revision must never reach another browser, whether through REST, SignalR or the admin
  API without auth.
- An author's text must never be lost by declining it.
- No `dangerouslySetInnerHTML`: Markdown renders to React elements.

## Constraints

- The repo conventions in `CLAUDE.md` apply: controllers, DTO records, primary constructors, async EF, UTC dates,
  every HTTP call in `src/api.ts`, plain CSS with the variables in `index.css`, light and dark mode.
- The committed migration `InitialCreate` is never edited. The schema change is a new migration.
- Approved packages: `react-markdown`, `remark-gfm`, `diff` (jsdiff) and `@microsoft/signalr` (frontend only).
  The backend needs no new packages: SignalR and `Guid.CreateVersion7()` ship with .NET 10.

## Approaches considered

1. **REST for writes, SignalR only pushes events.** *Chosen.* Every mutation goes through controllers, which keeps
   validation, visibility rules and DTO mapping in one place. After saving, the controller broadcasts through
   `IHubContext`. It matches the existing API and can be tested with `Notedown.Api.http`.
2. **Every write through hub methods.** This duplicates or replaces the controller layer, and admin endpoints would
   still be REST, so the API would be inconsistent.
3. **Polling.** Rejected, because the spec requires websockets.

Canvas: a custom implementation with pointer events and a CSS transform was chosen over React Flow. React Flow's
minimap can't frame the view with a dragged rectangle or draw halved notes without workarounds.

## Identity

- On first visit the browser calls `crypto.randomUUID()` (v4, 122 random bits) and stores the result in
  `localStorage` (`notedown.clientId`). Every REST call sends it as the `X-Client-Id` header, and the SignalR
  connection sends it as the `clientId` query parameter.
- The server parses the value as a `Guid`. A missing or invalid id may read global notes but gets `400` on writes.
- This id is the note's `Creator`. Accepted risk: anyone holding another browser's id can act as that browser.

## Data model (new migration `CanvasNotes`)

The new `Notes` table replaces the old one: the `int` primary key becomes a `Guid` and `Title` is removed. The
migration may drop and recreate the table. Only a local dev database exists, and `*.db` is never committed.

`Note`
| Field | Type | Notes |
|---|---|---|
| Id | Guid | `Guid.CreateVersion7()` |
| Content | string | Max 20,000 characters. For a local note this is the draft; for a global note, the published text |
| Color | `NoteColor` enum: Red, Orange, Yellow, Green, Blue | Stored as a string, serialized as a camelCase string |
| X, Y | double | Canvas coordinates of the top-left corner |
| Width, Height | double | Clamped to 160–2000 × 100–2000 |
| State | `NoteState`: Local, Global | |
| ReviewStatus | `ReviewStatus?`: Pending, Declined | Set only for local notes |
| Creator | Guid? | Browser id. Null for legacy rows |
| CreatorEmail | string? | Max 320 characters. Unused for now |
| CreatedAt, UpdatedAt | DateTime (UTC) | |

`NoteRevision`: a proposed change to a global note, one per browser per note (unique index on `(NoteId, Creator)`).
| Field | Type | Notes |
|---|---|---|
| Id | Guid | v7 |
| NoteId | Guid | Foreign key with cascade delete |
| Kind | `RevisionKind`: Edit, Delete | |
| Content | string | The proposed text, for Kind Edit. Kept as-is when the kind switches to Delete |
| Status | `ReviewStatus`: Pending, Declined | |
| Creator | Guid | |
| CreatorEmail | string? | Unused for now |
| CreatedAt, UpdatedAt | DateTime (UTC) | |

## Visibility and behavior rules

The caller is identified by `X-Client-Id`. These rules are the core invariant: every endpoint and broadcast
follows them.

- A caller **sees** every global note plus its own local notes. Another browser's local note is answered with `404`.
- Each `NoteDto` the caller receives carries `myRevision` (`{ kind, content, status }` or null): the caller's own
  revision only.
- **Layout and color** (`x, y, width, height, color`): on a global note anyone may change them, the change applies
  at once and goes to everyone. On a local note only the owner may.
- **Content:**
  - Own local note: written directly, and `ReviewStatus` is set to Pending (which resubmits a declined note).
  - Global note: upserts the caller's revision with Kind Edit, Status Pending. The published content is unchanged.
- **Delete:**
  - Own local note: deleted outright.
  - Global note: upserts the caller's revision with Kind Delete, Status Pending, and returns `202`.
- **Withdraw:** the caller may discard their own revision.
- **Admin accepts:**
  - A new local note: `State` becomes Global and `ReviewStatus` null. Broadcast to everyone.
  - An Edit revision: the note's `Content` takes the revision's content, and the revision is removed. Other
    browsers' pending revisions stay as they are and are later diffed against the new published text.
  - A Delete revision: the note and all its revisions are removed. Broadcast to everyone.
- **Admin declines:** the item's status becomes Declined and its author is notified. Nothing is deleted. When the
  author edits a declined item, it is resubmitted as Pending.
- **The review queue** lists Pending items only: local notes with non-blank content, and every pending revision.
  A new note starts with `ReviewStatus` null and becomes Pending at its first non-blank content save. *(Builder's call.)*
- **Accept and decline guards** *(builder's call):*
  - An id that isn't a pending item returns `404`. This includes global notes, declined items and unknown ids.
  - The accept and decline call carries the item's `submittedAt` (its `UpdatedAt`). If the author changed the item
    after the admin loaded it, the call returns `409` and the admin page reloads the queue.

## API

Notes: `api/notes`. Every route requires the client id for writes.
- `GET /api/notes`: returns `NoteDto[]` visible to the caller.
- `POST /api/notes` `{ x, y, width, height, color, content }`: creates a local note, returns `201` with `NoteDto`.
- `PATCH /api/notes/{id}` `{ x?, y?, width?, height?, color?, content? }`: applies the rules above, returns `NoteDto`.
- `DELETE /api/notes/{id}`: returns `204` for a local note, or `202` with `NoteDto` (carrying the revision) for a global one.
- `DELETE /api/notes/{id}/revision`: withdraws the caller's revision, returns `NoteDto`.

Admin: `api/admin`, behind HTTP Basic auth.
- `GET /api/admin/reviews`: returns `ReviewItemDto[] { kind: newNote|edit|delete, id, noteId, color, baseContent
  (null for newNote), proposedContent, submittedAt }`, oldest first.
- `POST /api/admin/reviews/{id}/accept` and `/decline`, with body `{ submittedAt }`: `id` is either a note id (newNote) or a revision id. The
  server checks the revisions table first, then local notes. Both are v7 GUIDs, so they never collide.

`NoteDto { id, content, color, x, y, width, height, state, reviewStatus, myRevision, createdAt, updatedAt }`.
`Creator` and `CreatorEmail` are never returned.

Validation: enums must be defined, coordinates finite, sizes clamped, content length capped. Violations return
`400` with a message.

## Admin authentication (instead of `.htaccess`)

Middleware on `/api/admin` checks an `Authorization: Basic` header against `Admin:Username` and `Admin:Password`
from configuration, compared in fixed time (`CryptographicOperations.FixedTimeEquals`). On failure it returns `401`
with `WWW-Authenticate: Basic realm="notedown admin"`, so the browser shows its native login prompt, as with
`.htaccess`. Dev credentials go in `appsettings.Development.json`. With no credentials configured, every admin
request is refused. Basic auth needs HTTPS outside dev; this is noted, not built.

## Live updates (SignalR)

Hub `NotesHub` at `/hubs/notes`. The client never invokes hub methods; the hub only pushes. On connect, a valid
`clientId` query parameter joins the group `client:{id}`. Vite proxies `/hubs` with `ws: true`.

Server-to-client events:
- `noteUpserted(NoteDto)`
  - Global note: sent to everyone, with `myRevision` set to null. The client keeps its own known revision and
    merges it in.
  - Local note: sent only to its owner's group.
- `noteDeleted(id)`: to everyone for global notes, to the owner for local notes.
- `revisionChanged(noteId, myRevision | null)`: to the revision author's group, after their own change or an admin
  decision.

A browser that reconnects reloads its list with `GET /api/notes`.

## Frontend

**Structure:** components live in folders, each with its own `.css` file. CSS uses native nesting, `@layer`
(reset, tokens, components) and the `index.css` variables. "New componentization features" means these native CSS
features: no CSS modules and no preprocessor.

- `App` chooses the page by `location.pathname`: `/admin` shows `AdminPage`, anything else `CanvasPage`. No router.
- `src/api.ts`: types that mirror the DTOs, the REST calls, the client-id header and the SignalR connection factory.
- Hooks: `useClientId`, `useNotes` (loads notes, subscribes to the hub, applies optimistic updates and keeps the
  revision overlay), `useViewport` (pan and zoom state).
- `lib/markdown`: a `Markdown` component built on react-markdown and remark-gfm, plus a small remark plugin that
  turns `#tag` (a `#` directly followed by letters, digits, `_`, `-` or `/`, at the start or after whitespace, never
  inside code) into a tag pill. Supported: headings, bold, italic, quotes, inline and block code, lists, tags.

**Layout:** a sidebar on the left, with its width adjustable by dragging its edge (220–480 px, saved in
localStorage), and the canvas filling the rest. Islands are rounded panels with a gap between them, on a background
one shade darker than the islands.

```
┌──────────────┬──────────────────────────────────────────┐
│ ╭──────────╮ │  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ │ 🔍 search │ │  ·  ┌────────┐ ·  ·  ·  ·  ·  ·  ·  ·   │
│ │ note 1    │ │  ·  │▨▨local▨│ ·  ┌──────────┐ ·  ·    │
│ │ note 2    │ │  ·  └────────┘ ·  │  global   │ ·  ·    │
│ ╰──────────╯ │  ·  ·  ·  ·  ·  ·  └──────────┘ ·  ·    │
│ ╭──────────╮ │  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   │
│ │ minimap  │ │                                          │
│ ╰──────────╯ │                                          │
│ ⚙        👁/✎ │                                          │
└──────────────┴──────────────────────────────────────────┘
```

**Search island:** a free-text input above a list of the visible notes (the first line of each, Markdown stripped).
A case-insensitive substring match over the displayed content filters the list. Notes that don't match fade to
about 25% opacity on the canvas and the minimap. Clicking a list entry centers the canvas on that note.

**Minimap island:** shows every note scaled into the bounding box of all notes plus the current view, with the view
drawn as a rectangle. A click centers the view on that point. Dragging a rectangle zooms and pans so the rectangle
fills the view. Global notes are solid. Local notes and notes with your pending revision are split diagonally
(half color, half transparent).

**Bottom row:** a gear on the left opens an empty settings overlay. A view/edit toggle on the right sets a global
mode, saved in localStorage.

**Canvas:**
- A dotted background (a `radial-gradient` that scales and moves with the view).
- The wheel pans. Ctrl+wheel or a pinch zooms around the cursor, from 0.2× to 3×. Dragging empty space pans.
- Notes are dragged by a slim header bar, which works in both modes. Dragging any corner resizes the note.
- Position and size are sent with one PATCH on pointer-up. Content saves 400 ms after typing stops.
- Right-click on empty space: "New note here", Switch to view/edit.
- Right-click on a note: five color swatches, Switch to view/edit, Delete (own local) or Request deletion (global),
  Discard my changes (when you have a revision).

**Note card:** in view mode it renders Markdown; in edit mode it shows a textarea with the raw Markdown. The
displayed content is your revision's content if you have an Edit revision, otherwise the note's content.
- Local notes and notes with your revision get diagonal stripes: `repeating-linear-gradient` alternating the note
  color with a slightly darker shade.
- Global notes are solid.
- A small badge shows "pending", "declined", "edit pending" or "deletion requested".
- Colors are `--note-red: #d99799`, `--note-orange: #d9ac8f`, `--note-yellow: #cbc394`, `--note-green: #82c78c`,
  `--note-blue: #94b4d9`. Text on a note is always dark, for contrast in both themes. The accent stays purple
  (`--accent`).

**Admin page (`/admin`):**
- A list of pending review items, oldest first, each with its kind, color chip, first line and time.
- Selecting one opens a detail pane with a line diff from jsdiff (base on one side, proposal on the other, with
  `+`/`−` gutters, like a unified git diff), and Accept and Decline buttons.
- A new note diffs against an empty base. A delete shows the current content entirely as removed.
- A `401` shows a "login required" message (the browser prompt appears on the first request).

## Testing

My call: a small xUnit project `Notedown.Api.Tests` that uses `Microsoft.AspNetCore.Mvc.Testing` with in-memory
SQLite. It covers the visibility invariants (another browser's local note or revision never shows up, through REST
or in queue access without auth) and the accept and decline transitions. These rules are the trust boundary,
which justifies the two test packages. Frontend checks are `npm run build` and `npm run lint`, plus a manual
browser run.

## Left to the builder

The exact component split below the level described here, the CSS details within the islands theme, the debounce
and zoom constants, the default size of a new note (about 260×180), and the color of a new note (yellow).

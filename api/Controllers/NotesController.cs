using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Dtos;
using Notedown.Api.Http;
using Notedown.Api.Models;

namespace Notedown.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class NotesController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<NoteDto>>> GetAll()
    {
        var clientId = Request.GetClientId();
        var notes = await db.Notes
            .Where(n => n.State == NoteState.Global || (clientId != null && n.Creator == clientId))
            .OrderBy(n => n.CreatedAt)
            .ToListAsync();

        var mine = new Dictionary<Guid, NoteRevision>();
        if (clientId is { } id)
        {
            var ids = notes.Select(n => n.Id).ToList();
            mine = await db.Revisions
                .Where(r => r.Creator == id && ids.Contains(r.NoteId))
                .ToDictionaryAsync(r => r.NoteId);
        }

        return notes.Select(n => n.ToDto(mine.GetValueOrDefault(n.Id))).ToList();
    }

    [HttpPost]
    public async Task<ActionResult<NoteDto>> Create(CreateNoteRequest request)
    {
        if (Request.GetClientId() is not { } clientId) return MissingClientId();
        if (NoteValidation.Validate(request.X, request.Y, request.Width, request.Height, request.Color,
                request.Content) is { } error)
            return Problem(detail: error, statusCode: StatusCodes.Status400BadRequest);

        var content = request.Content ?? "";
        var note = new Note
        {
            Content = content,
            Color = request.Color,
            X = request.X,
            Y = request.Y,
            Width = NoteValidation.ClampWidth(request.Width),
            Height = NoteValidation.ClampHeight(request.Height),
            State = NoteState.Local,
            ReviewStatus = string.IsNullOrWhiteSpace(content) ? null : ReviewStatus.Pending,
            Creator = clientId,
        };
        db.Notes.Add(note);
        await db.SaveChangesAsync();

        return Created($"/api/notes/{note.Id}", note.ToDto(null));
    }

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<NoteDto>> Patch(Guid id, PatchNoteRequest request)
    {
        if (Request.GetClientId() is not { } clientId) return MissingClientId();
        if (NoteValidation.Validate(request.X, request.Y, request.Width, request.Height, request.Color,
                request.Content) is { } error)
            return Problem(detail: error, statusCode: StatusCodes.Status400BadRequest);

        var note = await FindVisibleAsync(id, clientId);
        if (note is null) return NotFound();

        var now = DateTime.UtcNow;
        if (request.X is { } x) note.X = x;
        if (request.Y is { } y) note.Y = y;
        if (request.Width is { } width) note.Width = NoteValidation.ClampWidth(width);
        if (request.Height is { } height) note.Height = NoteValidation.ClampHeight(height);
        if (request.Color is { } color) note.Color = color;

        note.UpdatedAt = now;

        NoteRevision? mine;
        if (request.Content is { } content && note.State == NoteState.Global)
        {
            mine = await UpsertRevisionAsync(note, clientId, RevisionKind.Edit, content);
        }
        else
        {
            if (request.Content is { } local)
            {
                note.Content = local;
                // A new note becomes Pending at its first non-blank save; editing a declined note resubmits it.
                if (!string.IsNullOrWhiteSpace(local)) note.ReviewStatus = ReviewStatus.Pending;
            }

            await db.SaveChangesAsync();
            mine = await FindRevisionAsync(id, clientId);
        }

        return note.ToDto(mine);
    }

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<NoteDto>> Delete(Guid id)
    {
        if (Request.GetClientId() is not { } clientId) return MissingClientId();

        var note = await FindVisibleAsync(id, clientId);
        if (note is null) return NotFound();

        if (note.State == NoteState.Local)
        {
            db.Notes.Remove(note);
            await db.SaveChangesAsync();
            return NoContent();
        }

        var revision = await UpsertRevisionAsync(note, clientId, RevisionKind.Delete, null);
        return Accepted(note.ToDto(revision));
    }

    [HttpDelete("{id:guid}/revision")]
    public async Task<ActionResult<NoteDto>> Withdraw(Guid id)
    {
        if (Request.GetClientId() is not { } clientId) return MissingClientId();

        var note = await FindVisibleAsync(id, clientId);
        if (note is null) return NotFound();

        var mine = await FindRevisionAsync(id, clientId);
        if (mine is not null)
        {
            db.Revisions.Remove(mine);
            await db.SaveChangesAsync();
        }

        return note.ToDto(null);
    }

    private Task<Note?> FindVisibleAsync(Guid id, Guid clientId) =>
        db.Notes.FirstOrDefaultAsync(n => n.Id == id && (n.State == NoteState.Global || n.Creator == clientId));

    private Task<NoteRevision?> FindRevisionAsync(Guid noteId, Guid clientId) =>
        db.Revisions.FirstOrDefaultAsync(r => r.NoteId == noteId && r.Creator == clientId);

    /// <summary>
    /// Creates or updates the caller's revision of a global note and saves (together with any pending changes on
    /// <paramref name="note"/>). A null <paramref name="content"/> keeps the existing text, or seeds a new revision
    /// with the note's published text. Two overlapping first upserts from one client hit the unique
    /// (NoteId, Creator) index, so a failed insert is retried once against the row that won.
    /// </summary>
    private async Task<NoteRevision> UpsertRevisionAsync(Note note, Guid clientId, RevisionKind kind, string? content)
    {
        var now = DateTime.UtcNow;

        void Apply(NoteRevision r)
        {
            r.Kind = kind;
            if (content is not null) r.Content = content;
            r.Status = ReviewStatus.Pending;
            r.UpdatedAt = now;
        }

        var revision = await FindRevisionAsync(note.Id, clientId);
        if (revision is not null)
        {
            Apply(revision);
            await db.SaveChangesAsync();
            return revision;
        }

        revision = new NoteRevision
        {
            NoteId = note.Id,
            Content = content ?? note.Content,
            Creator = clientId,
            CreatedAt = now,
        };
        Apply(revision);
        db.Revisions.Add(revision);
        try
        {
            await db.SaveChangesAsync();
            return revision;
        }
        catch (DbUpdateException)
        {
            db.Entry(revision).State = EntityState.Detached;
            var existing = await FindRevisionAsync(note.Id, clientId);
            if (existing is null) throw;

            Apply(existing);
            await db.SaveChangesAsync();
            return existing;
        }
    }

    private ObjectResult MissingClientId() =>
        Problem(detail: "A valid X-Client-Id header is required.", statusCode: StatusCodes.Status400BadRequest);
}

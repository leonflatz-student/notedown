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

        return Created($"api/notes/{note.Id}", note.ToDto(null));
    }

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<NoteDto>> Patch(Guid id, PatchNoteRequest request)
    {
        if (Request.GetClientId() is not { } clientId) return MissingClientId();
        if (NoteValidation.Validate(request.X, request.Y, request.Width, request.Height, request.Color,
                request.Content) is { } error)
            return Problem(detail: error, statusCode: StatusCodes.Status400BadRequest);

        var note = await db.Notes.FirstOrDefaultAsync(n =>
            n.Id == id && (n.State == NoteState.Global || n.Creator == clientId));
        if (note is null) return NotFound();

        var now = DateTime.UtcNow;
        if (request.X is { } x) note.X = x;
        if (request.Y is { } y) note.Y = y;
        if (request.Width is { } width) note.Width = NoteValidation.ClampWidth(width);
        if (request.Height is { } height) note.Height = NoteValidation.ClampHeight(height);
        if (request.Color is { } color) note.Color = color;

        var mine = await db.Revisions.FirstOrDefaultAsync(r => r.NoteId == id && r.Creator == clientId);
        if (request.Content is { } content)
        {
            if (note.State == NoteState.Local)
            {
                note.Content = content;
                // A new note becomes Pending at its first non-blank save; editing a declined note resubmits it.
                if (!string.IsNullOrWhiteSpace(content)) note.ReviewStatus = ReviewStatus.Pending;
            }
            else if (mine is null)
            {
                mine = new NoteRevision
                {
                    NoteId = id,
                    Kind = RevisionKind.Edit,
                    Content = content,
                    Status = ReviewStatus.Pending,
                    Creator = clientId,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                db.Revisions.Add(mine);
            }
            else
            {
                mine.Kind = RevisionKind.Edit;
                mine.Content = content;
                mine.Status = ReviewStatus.Pending;
                mine.UpdatedAt = now;
            }
        }

        note.UpdatedAt = now;
        await db.SaveChangesAsync();

        return note.ToDto(mine);
    }

    private ObjectResult MissingClientId() =>
        Problem(detail: "A valid X-Client-Id header is required.", statusCode: StatusCodes.Status400BadRequest);
}

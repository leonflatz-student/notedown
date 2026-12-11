using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Dtos;
using Notedown.Api.Hubs;
using Notedown.Api.Models;

namespace Notedown.Api.Controllers;

/// <summary>The admin review queue. Guarded by <c>AdminBasicAuthMiddleware</c>.</summary>
[ApiController]
[Route("api/[controller]")]
public class AdminController(AppDbContext db, NoteBroadcaster broadcaster) : ControllerBase
{
    [HttpGet("reviews")]
    public async Task<ActionResult<List<ReviewItemDto>>> GetReviews()
    {
        var notes = await db.Notes
            .Where(n => n.State == NoteState.Local && n.ReviewStatus == ReviewStatus.Pending)
            .ToListAsync();
        var revisions = await db.Revisions
            .Include(r => r.Note)
            .Where(r => r.Status == ReviewStatus.Pending)
            .ToListAsync();

        var items = notes
            .Where(n => !string.IsNullOrWhiteSpace(n.Content))
            .Select(n => new ReviewItemDto(ReviewKind.NewNote, n.Id, n.Id, n.Color, null, n.Content, n.UpdatedAt))
            .Concat(revisions.Select(r => new ReviewItemDto(
                r.Kind == RevisionKind.Delete ? ReviewKind.Delete : ReviewKind.Edit,
                r.Id, r.NoteId, r.Note.Color, r.Note.Content,
                r.Kind == RevisionKind.Delete ? "" : r.Content, r.UpdatedAt)));

        return items.OrderBy(i => i.SubmittedAt).ThenBy(i => i.Id).ToList();
    }

    [HttpPost("reviews/{id:guid}/accept")]
    public Task<IActionResult> Accept(Guid id, ReviewDecisionRequest request) => Decide(id, request, accept: true);

    [HttpPost("reviews/{id:guid}/decline")]
    public Task<IActionResult> Decline(Guid id, ReviewDecisionRequest request) => Decide(id, request, accept: false);

    /// <summary>
    /// Applies a decision to the pending item with this id, which is a revision id or a local note's id. The
    /// <c>submittedAt</c> must still match the item's <c>UpdatedAt</c>, otherwise its author changed it after the
    /// admin loaded the queue.
    /// </summary>
    private async Task<IActionResult> Decide(Guid id, ReviewDecisionRequest request, bool accept)
    {
        var revision = await db.Revisions
            .Include(r => r.Note)
            .FirstOrDefaultAsync(r => r.Id == id && r.Status == ReviewStatus.Pending);
        if (revision is not null)
        {
            if (!SameInstant(request.SubmittedAt, revision.UpdatedAt)) return Conflict();
            return await DecideRevision(revision, accept);
        }

        var note = await db.Notes.FirstOrDefaultAsync(n =>
            n.Id == id && n.State == NoteState.Local && n.ReviewStatus == ReviewStatus.Pending);
        if (note is null || string.IsNullOrWhiteSpace(note.Content)) return NotFound();
        if (!SameInstant(request.SubmittedAt, note.UpdatedAt)) return Conflict();

        note.UpdatedAt = DateTime.UtcNow;
        if (accept)
        {
            note.State = NoteState.Global;
            note.ReviewStatus = null;
        }
        else
        {
            note.ReviewStatus = ReviewStatus.Declined;
        }

        await db.SaveChangesAsync();
        // A global note goes to everyone, a declined local one only to its owner.
        await broadcaster.NoteUpserted(note);
        return NoContent();
    }

    private async Task<IActionResult> DecideRevision(NoteRevision revision, bool accept)
    {
        var note = revision.Note;
        var author = revision.Creator;

        if (!accept)
        {
            revision.Status = ReviewStatus.Declined;
            revision.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            await broadcaster.RevisionChanged(note.Id, author, revision);
            return NoContent();
        }

        if (revision.Kind == RevisionKind.Delete)
        {
            // The database cascades the delete to every browser's revision of this note.
            db.Notes.Remove(note);
            await db.SaveChangesAsync();
            await broadcaster.NoteDeleted(note);
            return NoContent();
        }

        note.Content = revision.Content;
        note.UpdatedAt = DateTime.UtcNow;
        db.Revisions.Remove(revision);
        await db.SaveChangesAsync();
        await broadcaster.NoteUpserted(note);
        await broadcaster.RevisionChanged(note.Id, author, null);
        return NoContent();
    }

    /// <summary>Compares at millisecond precision, since SQLite and JSON do not round-trip ticks identically.</summary>
    private static bool SameInstant(DateTime a, DateTime b) =>
        a.Ticks / TimeSpan.TicksPerMillisecond == b.Ticks / TimeSpan.TicksPerMillisecond;
}

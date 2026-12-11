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
    /// <c>submittedAt</c> must match the item's <c>UpdatedAt</c>, otherwise its author changed it after the admin
    /// loaded the queue. Every write below repeats that check in its WHERE clause (against the value just loaded), so
    /// an author edit landing after the check still cannot be published or declined unseen: such a write affects
    /// no row and the call returns 409.
    /// </summary>
    private async Task<IActionResult> Decide(Guid id, ReviewDecisionRequest request, bool accept)
    {
        var submittedAt = request.SubmittedAt.Kind == DateTimeKind.Unspecified
            ? DateTime.SpecifyKind(request.SubmittedAt, DateTimeKind.Utc)
            : request.SubmittedAt.ToUniversalTime();

        var revision = await db.Revisions
            .Include(r => r.Note)
            .FirstOrDefaultAsync(r => r.Id == id && r.Status == ReviewStatus.Pending);
        if (revision is not null)
        {
            if (!SameInstant(submittedAt, revision.UpdatedAt)) return Conflict();
            return await DecideRevision(revision, accept);
        }

        var note = await db.Notes.FirstOrDefaultAsync(n =>
            n.Id == id && n.State == NoteState.Local && n.ReviewStatus == ReviewStatus.Pending);
        if (note is null || string.IsNullOrWhiteSpace(note.Content)) return NotFound();
        if (!SameInstant(submittedAt, note.UpdatedAt)) return Conflict();

        var loaded = note.UpdatedAt;
        var now = DateTime.UtcNow;
        var pending = db.Notes.Where(n =>
            n.Id == id && n.UpdatedAt == loaded && n.State == NoteState.Local && n.ReviewStatus == ReviewStatus.Pending);
        var changed = accept
            ? await pending.ExecuteUpdateAsync(s => s
                .SetProperty(n => n.State, NoteState.Global)
                .SetProperty(n => n.ReviewStatus, (ReviewStatus?)null)
                .SetProperty(n => n.UpdatedAt, now))
            : await pending.ExecuteUpdateAsync(s => s
                .SetProperty(n => n.ReviewStatus, ReviewStatus.Declined)
                .SetProperty(n => n.UpdatedAt, now));
        if (changed == 0) return Conflict();

        await db.Entry(note).ReloadAsync();
        // A global note goes to everyone, a declined local one only to its owner.
        await broadcaster.NoteUpserted(note);
        return NoContent();
    }

    private async Task<IActionResult> DecideRevision(NoteRevision revision, bool accept)
    {
        var note = revision.Note;
        var author = revision.Creator;
        var loaded = revision.UpdatedAt;
        var now = DateTime.UtcNow;
        var pending = db.Revisions.Where(r =>
            r.Id == revision.Id && r.UpdatedAt == loaded && r.Status == ReviewStatus.Pending);

        if (!accept)
        {
            var declined = await pending.ExecuteUpdateAsync(s => s
                .SetProperty(r => r.Status, ReviewStatus.Declined)
                .SetProperty(r => r.UpdatedAt, now));
            if (declined == 0) return Conflict();

            await db.Entry(revision).ReloadAsync();
            await broadcaster.RevisionChanged(note.Id, author, revision);
            return NoContent();
        }

        // Accepting removes the revision first, guarded by the same check, then applies it to the note. Both steps
        // commit together, and leaving early (409) rolls back.
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (await pending.ExecuteDeleteAsync() == 0) return Conflict();

        if (revision.Kind == RevisionKind.Delete)
        {
            // The database cascades the delete to every browser's revision of this note.
            await db.Notes.Where(n => n.Id == note.Id).ExecuteDeleteAsync();
            await transaction.CommitAsync();
            await broadcaster.NoteDeleted(note);
            return NoContent();
        }

        await db.Notes.Where(n => n.Id == note.Id).ExecuteUpdateAsync(s => s
            .SetProperty(n => n.Content, revision.Content)
            .SetProperty(n => n.UpdatedAt, now));
        await transaction.CommitAsync();

        await db.Entry(note).ReloadAsync();
        await broadcaster.NoteUpserted(note);
        await broadcaster.RevisionChanged(note.Id, author, null);
        return NoContent();
    }

    /// <summary>Compares at millisecond precision, since SQLite and JSON do not round-trip ticks identically.</summary>
    private static bool SameInstant(DateTime a, DateTime b) =>
        a.Ticks / TimeSpan.TicksPerMillisecond == b.Ticks / TimeSpan.TicksPerMillisecond;
}

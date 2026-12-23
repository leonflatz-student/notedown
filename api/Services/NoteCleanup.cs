using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Hubs;
using Notedown.Api.Models;

namespace Notedown.Api.Services;

/// <summary>Deletes notes that were not changed for their <see cref="Note.RetentionDays"/>.</summary>
public class NoteCleanup(AppDbContext db, NoteBroadcaster broadcaster)
{
    public async Task DeleteExpiredAsync(DateTime now, CancellationToken cancellationToken = default)
    {
        var retentions = await db.Notes.Select(n => n.RetentionDays).Distinct().ToListAsync(cancellationToken);
        foreach (var days in retentions)
        {
            var cutoff = now.AddDays(-days);
            // A recent proposal counts as a change too, so its author's text is not deleted with the note.
            var expired = db.Notes.Where(n =>
                n.RetentionDays == days && n.UpdatedAt < cutoff && !n.Revisions.Any(r => r.UpdatedAt >= cutoff));

            foreach (var note in await expired.AsNoTracking().ToListAsync(cancellationToken))
            {
                // Repeats the check, so a note changed since the query above is kept.
                var deleted = await expired.Where(n => n.Id == note.Id).ExecuteDeleteAsync(cancellationToken);
                if (deleted > 0) await broadcaster.NoteDeleted(note);
            }
        }
    }
}

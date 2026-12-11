using Microsoft.EntityFrameworkCore;
using Notedown.Api.Models;

namespace Notedown.Api.Tests;

public class SchemaTests : IClassFixture<NotedownFactory>
{
    private readonly NotedownFactory _factory;

    public SchemaTests(NotedownFactory factory) => _factory = factory;

    [Fact]
    public async Task Note_and_revision_round_trip()
    {
        var creator = Guid.NewGuid();
        var note = new Note
        {
            Content = "hello",
            Color = NoteColor.Blue,
            X = 10.5, Y = -20, Width = 300, Height = 200,
            State = NoteState.Global,
            Creator = creator,
        };
        note.Revisions.Add(new NoteRevision
        {
            Kind = RevisionKind.Delete,
            Content = "proposed",
            Status = ReviewStatus.Declined,
            Creator = Guid.NewGuid(),
        });

        await _factory.WithDb(async db =>
        {
            db.Notes.Add(note);
            await db.SaveChangesAsync();
        });

        var loaded = await _factory.WithDb(db =>
            db.Notes.Include(n => n.Revisions).SingleAsync(n => n.Id == note.Id));

        Assert.Equal(NoteColor.Blue, loaded.Color);
        Assert.Equal(NoteState.Global, loaded.State);
        Assert.Null(loaded.ReviewStatus);
        Assert.Equal(7, loaded.Id.Version);
        Assert.Equal(DateTimeKind.Utc, loaded.CreatedAt.Kind);
        Assert.Equal(DateTimeKind.Utc, loaded.UpdatedAt.Kind);
        var revision = Assert.Single(loaded.Revisions);
        Assert.Equal(RevisionKind.Delete, revision.Kind);
        Assert.Equal(ReviewStatus.Declined, revision.Status);
        Assert.Equal(7, revision.Id.Version);
        Assert.Equal(DateTimeKind.Utc, revision.CreatedAt.Kind);
    }

    [Fact]
    public async Task Unique_revision_per_note_and_creator()
    {
        var creator = Guid.NewGuid();
        var note = new Note { State = NoteState.Global };
        await _factory.WithDb(async db =>
        {
            db.Notes.Add(note);
            await db.SaveChangesAsync();
        });

        await _factory.WithDb(async db =>
        {
            db.Revisions.Add(new NoteRevision { NoteId = note.Id, Creator = creator, Kind = RevisionKind.Edit });
            db.Revisions.Add(new NoteRevision { NoteId = note.Id, Creator = creator, Kind = RevisionKind.Delete });
            await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        });
    }
}

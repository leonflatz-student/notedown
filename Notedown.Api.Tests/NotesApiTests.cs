using System.Net;
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Dtos;
using Notedown.Api.Models;
using static Notedown.Api.Tests.TestClient;

namespace Notedown.Api.Tests;

public class NotesApiTests : IClassFixture<NotedownFactory>
{
    private readonly NotedownFactory _factory;
    private readonly HttpClient _a;
    private readonly HttpClient _b;
    private readonly Guid _idA = Guid.NewGuid();
    private readonly Guid _idB = Guid.NewGuid();

    public NotesApiTests(NotedownFactory factory)
    {
        _factory = factory;
        _a = factory.CreateClientFor(_idA);
        _b = factory.CreateClientFor(_idB);
    }

    [Fact]
    public async Task List_shows_globals_and_own_locals_only()
    {
        var local = await CreateNote(_a, "mine");
        var global = await MakeGlobal(_factory, _idB, "public");

        var listA = await List(_a);
        var listB = await List(_b);

        Assert.Contains(listA, n => n.Id == local.Id);
        Assert.DoesNotContain(listB, n => n.Id == local.Id);
        Assert.Contains(listA, n => n.Id == global.Id);
        Assert.Contains(listB, n => n.Id == global.Id);
    }

    [Fact]
    public async Task List_without_client_id_returns_globals_only()
    {
        await CreateNote(_a, "mine");
        await MakeGlobal(_factory, _idB, "public");

        var anonymous = _factory.CreateClientFor(null);
        var response = await anonymous.GetAsync("/api/notes");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var list = await List(anonymous);
        Assert.NotEmpty(list);
        Assert.All(list, n => Assert.Equal(NoteState.Global, n.State));
    }

    [Fact]
    public async Task Writes_without_client_id_return_400()
    {
        var anonymous = _factory.CreateClientFor(null);
        var note = await CreateNote(_a);

        var post = await anonymous.PostNote(new { x = 0, y = 0, width = 200, height = 150, color = "red" });
        var patch = await anonymous.PatchNote(note.Id, new { x = 5 });

        Assert.Equal(HttpStatusCode.BadRequest, post.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, patch.StatusCode);
    }

    [Fact]
    public async Task Patch_other_clients_local_returns_404()
    {
        var note = await CreateNote(_a, "mine");

        var response = await _b.PatchNote(note.Id, new { x = 5 });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task New_note_has_null_review_status_until_content()
    {
        var note = await CreateNote(_a);
        Assert.Null(note.ReviewStatus);

        var blank = await Patch(_a, note.Id, new { content = "  " });
        Assert.Null(blank.ReviewStatus);

        var filled = await Patch(_a, note.Id, new { content = "hi" });
        Assert.Equal(ReviewStatus.Pending, filled.ReviewStatus);
    }

    [Fact]
    public async Task Editing_declined_local_resubmits()
    {
        var note = await CreateNote(_a, "first");
        await _factory.WithDb(async db =>
        {
            var row = await db.Notes.SingleAsync(n => n.Id == note.Id);
            row.ReviewStatus = ReviewStatus.Declined;
            await db.SaveChangesAsync();
        });

        var patched = await Patch(_a, note.Id, new { content = "second" });

        Assert.Equal(ReviewStatus.Pending, patched.ReviewStatus);
    }

    [Fact]
    public async Task Layout_and_color_on_global_apply_for_anyone()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        var patched = await Patch(_b, global.Id, new { x = 500, color = "red" });

        Assert.Equal(500, patched.X);
        Assert.Equal(NoteColor.Red, patched.Color);
        var seenByA = (await List(_a)).Single(n => n.Id == global.Id);
        Assert.Equal(500, seenByA.X);
        Assert.Equal(NoteColor.Red, seenByA.Color);
    }

    [Fact]
    public async Task Content_on_global_creates_private_revision()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        var patched = await Patch(_b, global.Id, new { content = "new" });

        Assert.Equal("public", patched.Content);
        Assert.Equal(new RevisionDto(RevisionKind.Edit, "new", ReviewStatus.Pending), patched.MyRevision);
        var seenByA = (await List(_a)).Single(n => n.Id == global.Id);
        Assert.Equal("public", seenByA.Content);
        Assert.Null(seenByA.MyRevision);
        var seenByB = (await List(_b)).Single(n => n.Id == global.Id);
        Assert.Equal("new", seenByB.MyRevision?.Content);
    }

    [Fact]
    public async Task Second_content_patch_updates_same_revision()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        await Patch(_b, global.Id, new { content = "one" });
        var second = await Patch(_b, global.Id, new { content = "two" });

        Assert.Equal("two", second.MyRevision?.Content);
        var rows = await _factory.WithDb(db =>
            db.Revisions.CountAsync(r => r.NoteId == global.Id && r.Creator == _idB));
        Assert.Equal(1, rows);
    }

    [Fact]
    public async Task Sizes_are_clamped()
    {
        var note = await CreateNote(_a);

        var patched = await Patch(_a, note.Id, new { width = 50, height = 5000 });

        Assert.Equal(NoteLimits.MinWidth, patched.Width);
        Assert.Equal(NoteLimits.MaxHeight, patched.Height);
    }

    [Fact]
    public async Task Invalid_input_returns_400()
    {
        var note = await CreateNote(_a);

        var tooLong = await _a.PatchNote(note.Id, new { content = new string('x', NoteLimits.MaxContent + 1) });
        var badColorNumber = await _a.PatchNote(note.Id, new { color = 99 });
        var badColorName = await _a.PatchNote(note.Id, new { color = "purple" });
        var createTooLong = await _a.PostNote(new
        {
            x = 0, y = 0, width = 200, height = 150, color = "red",
            content = new string('x', NoteLimits.MaxContent + 1),
        });
        var createBadColor = await _a.PostNote(new { x = 0, y = 0, width = 200, height = 150, color = 99 });

        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badColorNumber.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badColorName.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, createTooLong.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, createBadColor.StatusCode);
    }

    [Fact]
    public void Validator_rejects_non_finite_numbers()
    {
        Assert.NotNull(NoteValidation.Validate(double.NaN, null, null, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, double.PositiveInfinity, null, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, null, double.NaN, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, null, null, double.NegativeInfinity, null, null));
        Assert.Null(NoteValidation.Validate(1, 2, 3, 4, NoteColor.Red, "ok"));
    }
}

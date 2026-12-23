using System.Net;
using System.Net.Http.Json;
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
    public async Task Content_equal_to_published_removes_existing_revision()
    {
        var global = await MakeGlobal(_factory, _idA, "public");
        await Patch(_b, global.Id, new { content = "new" });

        var patched = await Patch(_b, global.Id, new { content = "public" });

        Assert.Null(patched.MyRevision);
        Assert.Null((await List(_b)).Single(n => n.Id == global.Id).MyRevision);
        var rows = await _factory.WithDb(db =>
            db.Revisions.CountAsync(r => r.NoteId == global.Id && r.Creator == _idB));
        Assert.Equal(0, rows);
    }

    [Fact]
    public async Task Content_equal_to_published_creates_no_revision()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        var patched = await Patch(_b, global.Id, new { content = "public" });

        Assert.Null(patched.MyRevision);
        var rows = await _factory.WithDb(db =>
            db.Revisions.CountAsync(r => r.NoteId == global.Id && r.Creator == _idB));
        Assert.Equal(0, rows);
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
    public async Task Delete_own_local_removes_it()
    {
        var note = await CreateNote(_a, "mine");

        var response = await _a.DeleteAsync($"/api/notes/{note.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(await List(_a), n => n.Id == note.Id);
        Assert.False(await _factory.WithDb(db => db.Notes.AnyAsync(n => n.Id == note.Id)));
    }

    [Fact]
    public async Task Delete_other_local_returns_404()
    {
        var note = await CreateNote(_a, "mine");

        var response = await _b.DeleteAsync($"/api/notes/{note.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains(await List(_a), n => n.Id == note.Id);
    }

    [Fact]
    public async Task Delete_without_client_id_returns_400()
    {
        var note = await CreateNote(_a, "mine");
        var anonymous = _factory.CreateClientFor(null);

        var response = await anonymous.DeleteAsync($"/api/notes/{note.Id}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Delete_global_creates_delete_request()
    {
        var global = await MakeGlobal(_factory, _idA, "public");
        await Patch(_b, global.Id, new { content = "my edit" });

        var response = await _b.DeleteAsync($"/api/notes/{global.Id}");

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var dto = await response.Content.ReadFromJsonAsync<NoteDto>(Json);
        Assert.Equal(new RevisionDto(RevisionKind.Delete, "my edit", ReviewStatus.Pending), dto!.MyRevision);
        var seenByB = (await List(_b)).Single(n => n.Id == global.Id);
        Assert.Equal(RevisionKind.Delete, seenByB.MyRevision?.Kind);
        Assert.Equal(ReviewStatus.Pending, seenByB.MyRevision?.Status);
        Assert.Equal("my edit", seenByB.MyRevision?.Content);
        var seenByA = (await List(_a)).Single(n => n.Id == global.Id);
        Assert.Null(seenByA.MyRevision);
    }

    [Fact]
    public async Task Global_content_only_patch_does_not_touch_note_updated_at()
    {
        var global = await MakeGlobal(_factory, _idA, "public");
        await Task.Delay(20);

        await Patch(_b, global.Id, new { content = "proposal" });
        var afterContent = (await List(_a)).Single(n => n.Id == global.Id);
        await Patch(_b, global.Id, new { x = 5 });
        var afterLayout = (await List(_a)).Single(n => n.Id == global.Id);

        Assert.Equal(global.UpdatedAt, afterContent.UpdatedAt);
        Assert.True(afterLayout.UpdatedAt > global.UpdatedAt);
    }

    [Fact]
    public async Task Delete_global_without_revision_seeds_content_from_note()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        var response = await _b.DeleteAsync($"/api/notes/{global.Id}");

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var dto = await response.Content.ReadFromJsonAsync<NoteDto>(Json);
        Assert.Equal(new RevisionDto(RevisionKind.Delete, "public", ReviewStatus.Pending), dto!.MyRevision);
    }

    [Fact]
    public async Task Delete_global_twice_keeps_one_revision()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        await _b.DeleteAsync($"/api/notes/{global.Id}");
        var second = await _b.DeleteAsync($"/api/notes/{global.Id}");

        Assert.Equal(HttpStatusCode.Accepted, second.StatusCode);
        Assert.Equal(1, await _factory.WithDb(db =>
            db.Revisions.CountAsync(r => r.NoteId == global.Id && r.Creator == _idB)));
    }

    [Fact]
    public async Task Content_patch_after_delete_request_switches_back_to_edit()
    {
        var global = await MakeGlobal(_factory, _idA, "public");
        await _b.DeleteAsync($"/api/notes/{global.Id}");

        var patched = await Patch(_b, global.Id, new { content = "changed my mind" });

        Assert.Equal(new RevisionDto(RevisionKind.Edit, "changed my mind", ReviewStatus.Pending), patched.MyRevision);
    }

    [Fact]
    public async Task Withdraw_removes_own_revision_only()
    {
        var global = await MakeGlobal(_factory, _idA, "public");
        await Patch(_a, global.Id, new { content = "a's edit" });
        await Patch(_b, global.Id, new { content = "b's edit" });

        var response = await _b.DeleteAsync($"/api/notes/{global.Id}/revision");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var dto = await response.Content.ReadFromJsonAsync<NoteDto>(Json);
        Assert.Null(dto!.MyRevision);
        Assert.Null((await List(_b)).Single(n => n.Id == global.Id).MyRevision);
        Assert.Equal("a's edit", (await List(_a)).Single(n => n.Id == global.Id).MyRevision?.Content);
    }

    [Fact]
    public async Task Withdraw_without_revision_returns_note()
    {
        var global = await MakeGlobal(_factory, _idA, "public");

        var response = await _b.DeleteAsync($"/api/notes/{global.Id}/revision");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Null((await response.Content.ReadFromJsonAsync<NoteDto>(Json))!.MyRevision);
    }

    [Fact]
    public async Task Withdraw_on_invisible_note_returns_404()
    {
        var note = await CreateNote(_a, "mine");

        var response = await _b.DeleteAsync($"/api/notes/{note.Id}/revision");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Empty_guid_client_id_is_treated_as_missing()
    {
        var empty = _factory.CreateClientFor(Guid.Empty);

        var response = await empty.PostNote(new { x = 0, y = 0, width = 200, height = 150, color = "red" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_returns_rooted_location()
    {
        var response = await _a.PostNote(new { x = 0, y = 0, width = 200, height = 150, color = "red" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var dto = await response.Content.ReadFromJsonAsync<NoteDto>(Json);
        Assert.Equal($"/api/notes/{dto!.Id}", response.Headers.Location?.OriginalString);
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
        Assert.NotNull(NoteValidation.Validate(double.NaN, null, null, null, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, double.PositiveInfinity, null, null, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, null, double.NaN, null, null, null, null));
        Assert.NotNull(NoteValidation.Validate(null, null, null, double.NegativeInfinity, null, null, null));
        Assert.Null(NoteValidation.Validate(1, 2, 3, 4, NoteColor.Red, "ok", null));
    }
}

using System.Net;
using System.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Notedown.Api.Dtos;
using Notedown.Api.Models;
using static Notedown.Api.Tests.TestClient;

namespace Notedown.Api.Tests;

public class AdminApiTests : IClassFixture<NotedownFactory>
{
    private readonly NotedownFactory _factory;
    private readonly HttpClient _a;
    private readonly HttpClient _b;
    private readonly HttpClient _admin;
    private readonly Guid _idA = Guid.NewGuid();
    private readonly Guid _idB = Guid.NewGuid();

    public AdminApiTests(NotedownFactory factory)
    {
        _factory = factory;
        _a = factory.CreateClientFor(_idA);
        _b = factory.CreateClientFor(_idB);
        _admin = factory.CreateAdminClient();
        factory.Hub.Clear();
    }

    [Fact]
    public async Task Reviews_require_basic_auth()
    {
        var anonymous = _factory.CreateClient();

        var none = await anonymous.GetAsync("/api/admin/reviews");
        Assert.Equal(HttpStatusCode.Unauthorized, none.StatusCode);
        Assert.Contains("Basic", none.Headers.WwwAuthenticate.ToString());

        var wrong = await _factory.CreateAdminClient(password: "nope").GetAsync("/api/admin/reviews");
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var wrongUser = await _factory.CreateAdminClient(user: "root").GetAsync("/api/admin/reviews");
        Assert.Equal(HttpStatusCode.Unauthorized, wrongUser.StatusCode);

        var ok = await _admin.GetAsync("/api/admin/reviews");
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
    }

    [Fact]
    public async Task Auth_guards_only_admin_paths()
    {
        var anonymous = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/api/notes")).StatusCode);
    }

    [Fact]
    public async Task Missing_admin_config_rejects_everything()
    {
        using var factory = new NotedownFactory().WithWebHostBuilder(b => b.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Admin:Username"] = "",
                ["Admin:Password"] = "",
            })));
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", "");

        var response = await client.GetAsync("/api/admin/reviews");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);

        // The credentials that would match empty config must not work either.
        var colon = factory.CreateClient();
        colon.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(":"u8));
        Assert.Equal(HttpStatusCode.Unauthorized, (await colon.GetAsync("/api/admin/reviews")).StatusCode);

        // Nor may the credentials the normal test factory is configured with.
        var secret = factory.CreateClient();
        secret.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Basic", Convert.ToBase64String("admin:secret"u8));
        Assert.Equal(HttpStatusCode.Unauthorized, (await secret.GetAsync("/api/admin/reviews")).StatusCode);
    }

    [Fact]
    public async Task Queue_lists_only_pending_nonblank()
    {
        var blank = await CreateNote(_a);
        var declined = await CreateNote(_a, "declined text");
        await _admin.Review(declined.Id, "decline", (await Reviews(_admin)).Single(i => i.Id == declined.Id).SubmittedAt);
        var pending = await CreateNote(_a, "pending text");
        var global = await MakeGlobal(_factory, _idB, "published");
        await Patch(_a, global.Id, new { content = "proposed" });

        var queue = await Reviews(_admin);

        Assert.DoesNotContain(queue, i => i.Id == blank.Id);
        Assert.DoesNotContain(queue, i => i.Id == declined.Id);
        var newNote = Assert.Single(queue, i => i.Id == pending.Id);
        Assert.Equal(ReviewKind.NewNote, newNote.Kind);
        Assert.Equal(pending.Id, newNote.NoteId);
        Assert.Null(newNote.BaseContent);
        Assert.Equal("pending text", newNote.ProposedContent);
        var edit = Assert.Single(queue, i => i.Kind == ReviewKind.Edit && i.NoteId == global.Id);
        Assert.Equal("published", edit.BaseContent);
        Assert.Equal("proposed", edit.ProposedContent);
        Assert.NotEqual(global.Id, edit.Id);
    }

    [Fact]
    public async Task Queue_lists_delete_with_empty_proposed_content_oldest_first()
    {
        var global = await MakeGlobal(_factory, _idB, "published");
        var first = await CreateNote(_a, "first");
        await _a.DeleteAsync($"/api/notes/{global.Id}");
        var last = await CreateNote(_a, "last");

        var queue = (await Reviews(_admin)).Where(i => i.NoteId == global.Id || i.Id == first.Id || i.Id == last.Id).ToList();

        var delete = Assert.Single(queue, i => i.Kind == ReviewKind.Delete);
        Assert.Equal("", delete.ProposedContent);
        Assert.Equal("published", delete.BaseContent);
        Assert.Equal(queue.OrderBy(i => i.SubmittedAt).Select(i => i.Id), queue.Select(i => i.Id));
    }

    [Fact]
    public async Task Accept_new_note_makes_it_global_for_everyone()
    {
        var note = await CreateNote(_a, "hello world");
        var item = (await Reviews(_admin)).Single(i => i.Id == note.Id);
        _factory.Hub.Clear();

        var response = await _admin.Review(note.Id, "accept", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var seenByB = Assert.Single(await List(_b), n => n.Id == note.Id);
        Assert.Equal(NoteState.Global, seenByB.State);
        Assert.Null(seenByB.ReviewStatus);
        Assert.Equal("hello world", seenByB.Content);
        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal(("all", "noteUpserted"), (sent.Target, sent.Method));
        Assert.Equal(note.Id, Assert.IsType<NoteDto>(sent.Args[0]).Id);
        Assert.DoesNotContain(await Reviews(_admin), i => i.Id == note.Id);
    }

    [Fact]
    public async Task Accept_edit_replaces_content_and_rebases_others()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "published");
        await Patch(_a, global.Id, new { content = "A's text" });
        await Patch(_b, global.Id, new { content = "B's text" });
        var queue = await Reviews(_admin);
        var bItem = queue.Single(i => i.NoteId == global.Id && i.ProposedContent == "B's text");
        _factory.Hub.Clear();

        var response = await _admin.Review(bItem.Id, "accept", bItem.SubmittedAt);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var seenByB = (await List(_b)).Single(n => n.Id == global.Id);
        Assert.Equal("B's text", seenByB.Content);
        Assert.Null(seenByB.MyRevision);
        var after = await Reviews(_admin);
        Assert.DoesNotContain(after, i => i.Id == bItem.Id);
        var aItem = Assert.Single(after, i => i.NoteId == global.Id);
        Assert.Equal(ReviewKind.Edit, aItem.Kind);
        Assert.Equal("B's text", aItem.BaseContent);
        Assert.Equal("A's text", aItem.ProposedContent);

        var sent = _factory.Hub.Sent;
        Assert.Equal(2, sent.Count);
        Assert.Contains(sent, s => s is { Target: "all", Method: "noteUpserted" });
        var revisionChanged = Assert.Single(sent, s => s.Method == "revisionChanged");
        Assert.Equal($"group:client:{_idB}", revisionChanged.Target);
        Assert.Equal(global.Id, revisionChanged.Args[0]);
        Assert.Null(revisionChanged.Args[1]);
    }

    [Fact]
    public async Task Accept_delete_removes_note_and_revisions()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "published");
        await _a.DeleteAsync($"/api/notes/{global.Id}");
        await Patch(_b, global.Id, new { content = "B's text" });
        var deleteItem = (await Reviews(_admin)).Single(i => i.Kind == ReviewKind.Delete && i.NoteId == global.Id);
        _factory.Hub.Clear();

        var response = await _admin.Review(deleteItem.Id, "accept", deleteItem.SubmittedAt);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(await List(_a), n => n.Id == global.Id);
        Assert.Equal(0, await _factory.WithDb(db => db.Revisions.CountAsync(r => r.NoteId == global.Id)));
        Assert.Equal(0, await _factory.WithDb(db => db.Notes.CountAsync(n => n.Id == global.Id)));
        Assert.DoesNotContain(await Reviews(_admin), i => i.NoteId == global.Id);
        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal(("all", "noteDeleted"), (sent.Target, sent.Method));
        Assert.Equal(global.Id, sent.Args[0]);
    }

    [Fact]
    public async Task Decline_keeps_text_and_marks_declined()
    {
        var note = await CreateNote(_a, "my note");
        var item = (await Reviews(_admin)).Single(i => i.Id == note.Id);
        _factory.Hub.Clear();

        var response = await _admin.Review(note.Id, "decline", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var mine = (await List(_a)).Single(n => n.Id == note.Id);
        Assert.Equal(ReviewStatus.Declined, mine.ReviewStatus);
        Assert.Equal(NoteState.Local, mine.State);
        Assert.Equal("my note", mine.Content);
        Assert.DoesNotContain(await Reviews(_admin), i => i.Id == note.Id);
        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal(($"group:client:{_idA}", "noteUpserted"), (sent.Target, sent.Method));
    }

    [Fact]
    public async Task Decline_revision_keeps_published_text_and_notifies_author()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "published");
        await Patch(_a, global.Id, new { content = "A's text" });
        var item = (await Reviews(_admin)).Single(i => i.NoteId == global.Id);
        _factory.Hub.Clear();

        var response = await _admin.Review(item.Id, "decline", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var mine = (await List(_a)).Single(n => n.Id == global.Id);
        Assert.Equal("published", mine.Content);
        Assert.Equal(new RevisionDto(RevisionKind.Edit, "A's text", ReviewStatus.Declined), mine.MyRevision);
        Assert.DoesNotContain(await Reviews(_admin), i => i.Id == item.Id);
        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal(($"group:client:{_idA}", "revisionChanged"), (sent.Target, sent.Method));
        Assert.Equal(new RevisionDto(RevisionKind.Edit, "A's text", ReviewStatus.Declined), sent.Args[1]);
    }

    [Fact]
    public async Task Editing_a_declined_note_puts_it_back_in_the_queue()
    {
        var note = await CreateNote(_a, "first try");
        var item = (await Reviews(_admin)).Single(i => i.Id == note.Id);
        await _admin.Review(note.Id, "decline", item.SubmittedAt);

        await Patch(_a, note.Id, new { content = "second try" });

        var again = Assert.Single(await Reviews(_admin), i => i.Id == note.Id);
        Assert.Equal("second try", again.ProposedContent);
    }

    [Fact]
    public async Task Stale_submittedAt_returns_409()
    {
        var note = await CreateNote(_a, "v1");
        var item = (await Reviews(_admin)).Single(i => i.Id == note.Id);
        await Task.Delay(20);
        await Patch(_a, note.Id, new { content = "v2" });

        var response = await _admin.Review(note.Id, "accept", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(NoteState.Local, (await List(_a)).Single(n => n.Id == note.Id).State);
    }

    [Fact]
    public async Task Stale_submittedAt_on_revision_returns_409()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "published");
        await Patch(_a, global.Id, new { content = "v1" });
        var item = (await Reviews(_admin)).Single(i => i.NoteId == global.Id);
        await Task.Delay(20);
        await Patch(_a, global.Id, new { content = "v2" });

        var response = await _admin.Review(item.Id, "decline", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Unknown_or_global_id_returns_404()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "published");
        var blank = await CreateNote(_a);

        foreach (var id in new[] { Guid.NewGuid(), global.Id, blank.Id })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await _admin.Review(id, "accept", DateTime.UtcNow)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await _admin.Review(id, "decline", DateTime.UtcNow)).StatusCode);
        }
    }

    [Fact]
    public async Task Already_decided_item_returns_404()
    {
        var note = await CreateNote(_a, "text");
        var item = (await Reviews(_admin)).Single(i => i.Id == note.Id);
        await _admin.Review(note.Id, "decline", item.SubmittedAt);

        var response = await _admin.Review(note.Id, "accept", item.SubmittedAt);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}

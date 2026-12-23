using Notedown.Api.Dtos;
using Notedown.Api.Models;
using static Notedown.Api.Tests.TestClient;

namespace Notedown.Api.Tests;

public class BroadcastTests : IClassFixture<NotedownFactory>
{
    private readonly NotedownFactory _factory;
    private readonly HttpClient _a;
    private readonly Guid _idA = Guid.NewGuid();

    public BroadcastTests(NotedownFactory factory)
    {
        _factory = factory;
        _a = factory.CreateClientFor(_idA);
        factory.Hub.Clear();
    }

    private string GroupA => $"group:client:{_idA}";

    [Fact]
    public async Task Local_note_events_go_only_to_owner_group()
    {
        var note = await CreateNote(_a, "first");
        await Patch(_a, note.Id, new { x = 99 });
        await Patch(_a, note.Id, new { content = "second" });

        var sent = _factory.Hub.Sent;
        Assert.Equal(3, sent.Count);
        Assert.All(sent, s =>
        {
            Assert.Equal(GroupA, s.Target);
            Assert.Equal("noteUpserted", s.Method);
        });
    }

    [Fact]
    public async Task Local_delete_goes_only_to_owner_group()
    {
        var note = await CreateNote(_a, "first");
        _factory.Hub.Clear();

        await _a.DeleteAsync($"/api/notes/{note.Id}");

        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal((GroupA, "noteDeleted"), (sent.Target, sent.Method));
        Assert.Equal(note.Id, sent.Args[0]);
    }

    [Fact]
    public async Task Global_layout_change_goes_to_all_without_revision()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");
        await Patch(_a, global.Id, new { content = "mine" });
        _factory.Hub.Clear();

        var patched = await Patch(_a, global.Id, new { x = 123 });

        Assert.NotNull(patched.MyRevision);
        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal(("all", "noteUpserted"), (sent.Target, sent.Method));
        var dto = Assert.IsType<NoteDto>(sent.Args[0]);
        Assert.Equal(123, dto.X);
        Assert.Null(dto.MyRevision);
    }

    [Fact]
    public async Task Revision_changes_go_only_to_author_group()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");

        await Patch(_a, global.Id, new { content = "mine" });
        await _a.DeleteAsync($"/api/notes/{global.Id}");
        await _a.DeleteAsync($"/api/notes/{global.Id}/revision");

        var sent = _factory.Hub.Sent;
        Assert.Equal(3, sent.Count);
        Assert.All(sent, s =>
        {
            Assert.Equal(GroupA, s.Target);
            Assert.Equal("revisionChanged", s.Method);
            Assert.Equal(global.Id, s.Args[0]);
        });
        Assert.Equal(new RevisionDto(RevisionKind.Edit, "mine", ReviewStatus.Pending), sent[0].Args[1]);
        Assert.Equal(RevisionKind.Delete, Assert.IsType<RevisionDto>(sent[1].Args[1]).Kind);
        Assert.Null(sent[2].Args[1]);
    }

    [Fact]
    public async Task Content_equal_to_published_broadcasts_null_revision_to_author()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");
        await Patch(_a, global.Id, new { content = "mine" });
        _factory.Hub.Clear();

        await Patch(_a, global.Id, new { content = "public" });

        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal((GroupA, "revisionChanged"), (sent.Target, sent.Method));
        Assert.Null(sent.Args[1]);
    }

    [Fact]
    public async Task Global_content_only_patch_sends_only_revision_changed()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");

        await Patch(_a, global.Id, new { content = "mine" });

        var sent = Assert.Single(_factory.Hub.Sent);
        Assert.Equal("revisionChanged", sent.Method);
    }

    [Fact]
    public async Task Global_layout_and_content_patch_sends_both()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");

        await Patch(_a, global.Id, new { x = 5, content = "mine" });

        var sent = _factory.Hub.Sent;
        Assert.Equal(2, sent.Count);
        Assert.Contains(sent, s => s is { Target: "all", Method: "noteUpserted" });
        Assert.Contains(sent, s => s.Target == GroupA && s.Method == "revisionChanged");
    }

    [Fact]
    public async Task Proposals_notify_the_admin_hub_without_any_data()
    {
        var global = await MakeGlobal(_factory, Guid.NewGuid(), "public");
        _factory.AdminHub.Clear();

        await Patch(_a, global.Id, new { content = "mine" });

        var sent = Assert.Single(_factory.AdminHub.Sent);
        Assert.Equal(("all", "reviewsChanged"), (sent.Target, sent.Method));
        Assert.Empty(sent.Args);
    }

    [Fact]
    public async Task Admin_hub_requires_credentials()
    {
        const string negotiate = "/api/admin/hub/negotiate?negotiateVersion=1";
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, (await _a.PostAsync(negotiate, null)).StatusCode);
        Assert.True((await _factory.CreateAdminClient().PostAsync(negotiate, null)).IsSuccessStatusCode);
    }
}

using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Notedown.Api.Services;
using static Notedown.Api.Tests.TestClient;

namespace Notedown.Api.Tests;

public class RetentionTests : IClassFixture<NotedownFactory>
{
    private readonly NotedownFactory _factory;
    private readonly HttpClient _a;
    private readonly HttpClient _b;
    private readonly Guid _idA = Guid.NewGuid();

    public RetentionTests(NotedownFactory factory)
    {
        _factory = factory;
        _a = factory.CreateClientFor(_idA);
        _b = factory.CreateClientFor(Guid.NewGuid());
        factory.Hub.Clear();
    }

    private async Task Cleanup(DateTime now)
    {
        using var scope = _factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<NoteCleanup>().DeleteExpiredAsync(now);
    }

    [Fact]
    public async Task Defaults_to_30_days_and_can_be_changed_by_anyone_on_a_global_note()
    {
        var note = await MakeGlobal(_factory, _idA, "public");
        Assert.Equal(30, note.RetentionDays);

        await Patch(_b, note.Id, new { retentionDays = 90 });

        Assert.Equal(90, (await List(_a)).Single(n => n.Id == note.Id).RetentionDays);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(366)]
    public async Task Out_of_range_is_rejected(int retentionDays)
    {
        var note = await CreateNote(_a, "x");
        var response = await _a.PatchNote(note.Id, new { retentionDays });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Cleanup_deletes_only_notes_past_their_own_retention()
    {
        var shortLived = await CreateNote(_a, "short");
        await Patch(_a, shortLived.Id, new { retentionDays = 1 });
        var normal = await CreateNote(_a, "normal");
        _factory.Hub.Clear();

        await Cleanup(DateTime.UtcNow.AddHours(23));
        Assert.Contains(await List(_a), n => n.Id == shortLived.Id);

        await Cleanup(DateTime.UtcNow.AddDays(2));

        var left = await List(_a);
        Assert.DoesNotContain(left, n => n.Id == shortLived.Id);
        Assert.Contains(left, n => n.Id == normal.Id);
        Assert.Contains(_factory.Hub.Sent, s =>
            s.Target == $"group:client:{_idA}" && s.Method == "noteDeleted" && Equals(s.Args[0], shortLived.Id));
    }

    [Fact]
    public async Task A_recent_proposal_keeps_an_old_note()
    {
        var note = await MakeGlobal(_factory, _idA, "public");
        await Patch(_b, note.Id, new { content = "proposal" });
        await _factory.WithDb(db => db.Notes.Where(n => n.Id == note.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.UpdatedAt, DateTime.UtcNow.AddDays(-40))));

        await Cleanup(DateTime.UtcNow);
        Assert.Contains(await List(_a), n => n.Id == note.Id);

        await Cleanup(DateTime.UtcNow.AddDays(31));
        Assert.DoesNotContain(await List(_a), n => n.Id == note.Id);
    }
}

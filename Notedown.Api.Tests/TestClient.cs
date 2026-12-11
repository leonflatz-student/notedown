using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Notedown.Api.Data;
using Notedown.Api.Dtos;
using Notedown.Api.Models;

namespace Notedown.Api.Tests;

public static class TestClient
{
    /// <summary>Mirrors the server's JSON settings (camelCase properties and enums).</summary>
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    /// <summary>Runs <paramref name="action"/> against an <see cref="AppDbContext"/> from a fresh DI scope.</summary>
    public static async Task WithDb(this NotedownFactory factory, Func<AppDbContext, Task> action)
    {
        using var scope = factory.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>Runs <paramref name="func"/> against an <see cref="AppDbContext"/> from a fresh DI scope.</summary>
    public static async Task<T> WithDb<T>(this NotedownFactory factory, Func<AppDbContext, Task<T>> func)
    {
        using var scope = factory.Services.CreateScope();
        return await func(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public static Task<HttpResponseMessage> PostNote(this HttpClient c, object body) =>
        c.PostAsJsonAsync("/api/notes", body, Json);

    public static Task<HttpResponseMessage> PatchNote(this HttpClient c, Guid id, object body) =>
        c.PatchAsJsonAsync($"/api/notes/{id}", body, Json);

    public static async Task<NoteDto> CreateNote(HttpClient c, string content = "")
    {
        var response = await c.PostNote(
            new { x = 10, y = 20, width = 240, height = 180, color = "yellow", content });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<NoteDto>(Json))!;
    }

    public static async Task<NoteDto> Patch(HttpClient c, Guid id, object body)
    {
        var response = await c.PatchNote(id, body);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<NoteDto>(Json))!;
    }

    public static async Task<List<NoteDto>> List(HttpClient c) =>
        (await c.GetFromJsonAsync<List<NoteDto>>("/api/notes", Json))!;

    /// <summary>Inserts a global note straight into the DB (Task 5 may switch this to the admin endpoint).</summary>
    public static async Task<NoteDto> MakeGlobal(NotedownFactory f, Guid owner, string content)
    {
        var note = new Note
        {
            Content = content,
            Color = NoteColor.Yellow,
            X = 10, Y = 20, Width = 240, Height = 180,
            State = NoteState.Global,
            Creator = owner,
        };
        await f.WithDb(async db =>
        {
            db.Notes.Add(note);
            await db.SaveChangesAsync();
        });
        return note.ToDto(null);
    }
}

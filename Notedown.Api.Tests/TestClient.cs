using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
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

    /// <summary>Creates a client that sends the factory's admin credentials as HTTP Basic auth.</summary>
    public static HttpClient CreateAdminClient(this NotedownFactory f, string user = "admin", string password = "secret")
    {
        var client = f.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{user}:{password}")));
        return client;
    }

    public static async Task<List<ReviewItemDto>> Reviews(HttpClient admin) =>
        (await admin.GetFromJsonAsync<List<ReviewItemDto>>("/api/admin/reviews", Json))!;

    public static Task<HttpResponseMessage> Review(
        this HttpClient admin, Guid id, string action, DateTime submittedAt) =>
        admin.PostAsJsonAsync($"/api/admin/reviews/{id}/{action}", new ReviewDecisionRequest(submittedAt), Json);

    /// <summary>
    /// Creates a note as <paramref name="owner"/> and has the admin accept it, so it goes through the real endpoint.
    /// The hub log is cleared afterwards so tests only see what they trigger themselves.
    /// </summary>
    public static async Task<NoteDto> MakeGlobal(NotedownFactory f, Guid owner, string content)
    {
        var ownerClient = f.CreateClientFor(owner);
        var admin = f.CreateAdminClient();
        var note = await CreateNote(ownerClient, content);
        var item = (await Reviews(admin)).Single(i => i.Id == note.Id);
        var response = await admin.Review(note.Id, "accept", item.SubmittedAt);
        response.EnsureSuccessStatusCode();
        f.Hub.Clear();
        return (await List(ownerClient)).Single(n => n.Id == note.Id);
    }
}

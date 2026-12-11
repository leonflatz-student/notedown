using Microsoft.Extensions.DependencyInjection;
using Notedown.Api.Data;

namespace Notedown.Api.Tests;

public static class TestClient
{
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
}

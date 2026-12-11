using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.AspNetCore.SignalR;
using Notedown.Api.Data;
using Notedown.Api.Hubs;

namespace Notedown.Api.Tests;

public class NotedownFactory : WebApplicationFactory<Program>
{
    // A single open connection keeps the in-memory database alive for the factory's lifetime.
    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    /// <summary>Stands in for the real hub context; tests assert on what the controllers pushed.</summary>
    public RecordingHubContext Hub { get; } = new();

    public NotedownFactory()
    {
        _connection.Open();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");

        builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Admin:Username"] = "admin",
                ["Admin:Password"] = "secret",
            }));

        builder.ConfigureServices(services =>
        {
            // EF Core 9+ keeps the original provider configuration unless it is removed too.
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(options => options.UseSqlite(_connection));

            services.RemoveAll<IHubContext<NotesHub>>();
            services.AddSingleton<IHubContext<NotesHub>>(Hub);
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        using var scope = host.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();
        return host;
    }

    /// <summary>Creates a client that identifies as <paramref name="clientId"/> (no header when null).</summary>
    public HttpClient CreateClientFor(Guid? clientId)
    {
        var client = CreateClient();
        if (clientId is { } id) client.DefaultRequestHeaders.Add("X-Client-Id", id.ToString());
        return client;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) _connection.Dispose();
    }
}

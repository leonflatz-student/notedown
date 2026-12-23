namespace Notedown.Api.Services;

/// <summary>Runs <see cref="NoteCleanup"/> at startup and then every hour.</summary>
public class NoteCleanupWorker(IServiceScopeFactory scopes, ILogger<NoteCleanupWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<NoteCleanup>()
                    .DeleteExpiredAsync(DateTime.UtcNow, stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // An exception would stop the whole app; the next run tries again.
                logger.LogError(e, "Deleting expired notes failed");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}

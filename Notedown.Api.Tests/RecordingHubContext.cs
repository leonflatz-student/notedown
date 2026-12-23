using Microsoft.AspNetCore.SignalR;

namespace Notedown.Api.Tests;

/// <summary>Records what the app would push through <typeparamref name="THub"/> instead of sending it.</summary>
public class RecordingHubContext<THub> : IHubContext<THub> where THub : Hub
{
    private readonly List<(string Target, string Method, object?[] Args)> _sent = [];

    /// <summary>Target is <c>all</c> or <c>group:{name}</c>.</summary>
    public IReadOnlyList<(string Target, string Method, object?[] Args)> Sent
    {
        get { lock (_sent) return _sent.ToList(); }
    }

    public void Clear()
    {
        lock (_sent) _sent.Clear();
    }

    public IHubClients Clients => new RecordingClients(this);

    public IGroupManager Groups { get; } = new NoOpGroups();

    private void Record(string target, string method, object?[] args)
    {
        lock (_sent) _sent.Add((target, method, args));
    }

    private sealed class Proxy(RecordingHubContext<THub> owner, string target) : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            owner.Record(target, method, args);
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingClients(RecordingHubContext<THub> owner) : IHubClients
    {
        public IClientProxy All => new Proxy(owner, "all");
        public IClientProxy Group(string groupName) => new Proxy(owner, $"group:{groupName}");
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new Proxy(owner, $"groups:{string.Join(",", groupNames)}");
        public IClientProxy Client(string connectionId) => new Proxy(owner, $"connection:{connectionId}");
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new Proxy(owner, $"connections:{string.Join(",", connectionIds)}");
        public IClientProxy User(string userId) => new Proxy(owner, $"user:{userId}");
        public IClientProxy Users(IReadOnlyList<string> userIds) => new Proxy(owner, $"users:{string.Join(",", userIds)}");
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => new Proxy(owner, "allExcept");
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new Proxy(owner, $"groupExcept:{groupName}");
    }

    private sealed class NoOpGroups : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }
}

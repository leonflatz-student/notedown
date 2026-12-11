using Microsoft.AspNetCore.SignalR;

namespace Notedown.Api.Hubs;

/// <summary>Push-only hub: clients never invoke methods, they just receive events from the controllers.</summary>
public class NotesHub : Hub
{
    public static string GroupFor(Guid clientId) => $"client:{clientId}";

    public override async Task OnConnectedAsync()
    {
        var query = Context.GetHttpContext()?.Request.Query["clientId"].FirstOrDefault();
        if (Guid.TryParse(query, out var clientId) && clientId != Guid.Empty)
            await Groups.AddToGroupAsync(Context.ConnectionId, GroupFor(clientId));

        await base.OnConnectedAsync();
    }
}

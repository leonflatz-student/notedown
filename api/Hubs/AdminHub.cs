using Microsoft.AspNetCore.SignalR;

namespace Notedown.Api.Hubs;

/// <summary>Push-only hub for the admin page. Mapped below <c>/api/admin</c>, so it needs the admin credentials.</summary>
public class AdminHub : Hub;

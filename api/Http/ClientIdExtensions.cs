namespace Notedown.Api.Http;

public static class ClientIdExtensions
{
    public const string HeaderName = "X-Client-Id";

    /// <summary>Parses the <c>X-Client-Id</c> header. Returns null when it is missing, not a valid GUID, or all zeros.</summary>
    public static Guid? GetClientId(this HttpRequest request) =>
        Guid.TryParse(request.Headers[HeaderName].FirstOrDefault(), out var id) && id != Guid.Empty ? id : null;
}

namespace Notedown.Api.Http;

public static class ClientIdExtensions
{
    public const string HeaderName = "X-Client-Id";

    /// <summary>Parses the <c>X-Client-Id</c> header. Returns null when it is missing or not a valid GUID.</summary>
    public static Guid? GetClientId(this HttpRequest request) =>
        Guid.TryParse(request.Headers[HeaderName].FirstOrDefault(), out var id) ? id : null;
}

using System.Security.Cryptography;
using System.Text;

namespace Notedown.Api.Http;

/// <summary>
/// Guards the admin API with HTTP Basic auth against <c>Admin:Username</c> and <c>Admin:Password</c>. Without
/// configured credentials every request is refused. Basic auth sends the password in clear text, so use HTTPS outside dev.
/// </summary>
public class AdminBasicAuthMiddleware(RequestDelegate next, IConfiguration configuration)
{
    private const string Prefix = "Basic ";

    public async Task InvokeAsync(HttpContext context)
    {
        if (IsAuthorized(context.Request))
        {
            await next(context);
            return;
        }

        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        context.Response.Headers.WWWAuthenticate = "Basic realm=\"notedown admin\"";
    }

    private bool IsAuthorized(HttpRequest request)
    {
        var username = configuration["Admin:Username"];
        var password = configuration["Admin:Password"];
        if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(password)) return false;

        if (!TryReadCredentials(request, out var givenUser, out var givenPassword)) return false;

        // Evaluate both comparisons so the timing does not reveal which part was wrong.
        var userMatches = FixedTimeEquals(givenUser, username);
        var passwordMatches = FixedTimeEquals(givenPassword, password);
        return userMatches & passwordMatches;
    }

    private static bool TryReadCredentials(HttpRequest request, out string username, out string password)
    {
        username = password = "";
        var header = request.Headers.Authorization.ToString();
        if (!header.StartsWith(Prefix, StringComparison.OrdinalIgnoreCase)) return false;

        string decoded;
        try
        {
            decoded = Encoding.UTF8.GetString(Convert.FromBase64String(header[Prefix.Length..].Trim()));
        }
        catch (FormatException)
        {
            return false;
        }

        var colon = decoded.IndexOf(':');
        if (colon < 0) return false;

        username = decoded[..colon];
        password = decoded[(colon + 1)..];
        return true;
    }

    /// <summary>Compares SHA-256 hashes, so the inputs may differ in length without leaking it.</summary>
    private static bool FixedTimeEquals(string given, string expected) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(given)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
}

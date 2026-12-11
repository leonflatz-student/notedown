using System.Text.Json;
using System.Text.Json.Serialization;

namespace Notedown.Api.Http;

public static class JsonSetup
{
    /// <summary>Serializes enums as camelCase strings. Shared by the controllers and SignalR so both agree.</summary>
    public static void AddCamelCaseEnums(this JsonSerializerOptions options) =>
        options.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
}

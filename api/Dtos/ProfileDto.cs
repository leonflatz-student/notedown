namespace Notedown.Api.Dtos;

/// <summary>The caller's own settings, both as response and as request. A null or blank email removes the address.</summary>
public record ProfileDto(string? Email);

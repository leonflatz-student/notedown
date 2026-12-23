namespace Notedown.Api.Models;

/// <summary>Optional settings of one browser, keyed by its client id.</summary>
public class Profile
{
    public Guid ClientId { get; set; }

    /// <summary>For future notifications. Never sent to anyone but this browser.</summary>
    public required string Email { get; set; }
}

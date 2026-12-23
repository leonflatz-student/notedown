using System.Net.Mail;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Dtos;
using Notedown.Api.Http;
using Notedown.Api.Models;

namespace Notedown.Api.Controllers;

/// <summary>The calling browser's own settings. There is no way to address another browser's profile.</summary>
[ApiController]
[Route("api/[controller]")]
public class ProfilesController(AppDbContext db) : ControllerBase
{
    [HttpGet("me")]
    public async Task<ActionResult<ProfileDto>> Get()
    {
        if (Request.GetClientId() is not { } clientId) return Invalid("A valid X-Client-Id header is required.");
        var profile = await db.Profiles.FirstOrDefaultAsync(p => p.ClientId == clientId);
        return new ProfileDto(profile?.Email);
    }

    [HttpPut("me")]
    public async Task<ActionResult<ProfileDto>> Put(ProfileDto request)
    {
        if (Request.GetClientId() is not { } clientId) return Invalid("A valid X-Client-Id header is required.");

        var email = request.Email?.Trim();
        if (string.IsNullOrEmpty(email))
        {
            await db.Profiles.Where(p => p.ClientId == clientId).ExecuteDeleteAsync();
            return new ProfileDto(null);
        }

        if (!IsEmail(email)) return Invalid("Enter a valid email address.");

        var profile = await db.Profiles.FirstOrDefaultAsync(p => p.ClientId == clientId);
        if (profile is null) db.Profiles.Add(new Profile { ClientId = clientId, Email = email });
        else profile.Email = email;
        await db.SaveChangesAsync();
        return new ProfileDto(email);
    }

    /// <summary>A bare address: MailAddress alone would also accept "Name &lt;a@b&gt;".</summary>
    private static bool IsEmail(string email) =>
        email.Length <= NoteLimits.MaxEmail && MailAddress.TryCreate(email, out var parsed) && parsed.Address == email;

    private ObjectResult Invalid(string detail) => Problem(detail: detail, statusCode: StatusCodes.Status400BadRequest);
}

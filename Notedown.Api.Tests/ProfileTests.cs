using System.Net;
using System.Net.Http.Json;
using Notedown.Api.Dtos;

namespace Notedown.Api.Tests;

public class ProfileTests(NotedownFactory factory) : IClassFixture<NotedownFactory>
{
    private const string Url = "/api/profiles/me";

    private static Task<ProfileDto?> Get(HttpClient c) => c.GetFromJsonAsync<ProfileDto>(Url);

    [Fact]
    public async Task Email_is_stored_per_browser_and_can_be_removed()
    {
        var a = factory.CreateClientFor(Guid.NewGuid());
        var b = factory.CreateClientFor(Guid.NewGuid());

        (await a.PutAsJsonAsync(Url, new { email = " me@example.com " })).EnsureSuccessStatusCode();
        Assert.Equal("me@example.com", (await Get(a))!.Email);
        Assert.Null((await Get(b))!.Email);

        (await a.PutAsJsonAsync(Url, new { email = "" })).EnsureSuccessStatusCode();
        Assert.Null((await Get(a))!.Email);
    }

    [Theory]
    [InlineData("nope")]
    [InlineData("Me <me@example.com>")]
    public async Task Invalid_email_is_rejected(string email)
    {
        var response = await factory.CreateClientFor(Guid.NewGuid()).PutAsJsonAsync(Url, new { email });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Client_id_is_required()
    {
        var response = await factory.CreateClientFor(null).GetAsync(Url);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}

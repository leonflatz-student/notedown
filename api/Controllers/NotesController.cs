using Microsoft.AspNetCore.Mvc;

namespace Notedown.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class NotesController : ControllerBase
{
    // Temporary stub: the new note model has no DTOs yet. Rewritten in the next task.
    [HttpGet]
    public IActionResult GetAll() => Ok();
}

using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Notedown.Api.Data;
using Notedown.Api.Dtos;
using Notedown.Api.Models;

namespace Notedown.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class NotesController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IEnumerable<NoteDto>> GetAll() =>
        await db.Notes
            .OrderByDescending(n => n.UpdatedAt)
            .Select(n => ToDto(n))
            .ToListAsync();

    [HttpGet("{id:int}")]
    public async Task<ActionResult<NoteDto>> Get(int id)
    {
        var note = await db.Notes.FindAsync(id);
        return note is null ? NotFound() : ToDto(note);
    }

    [HttpPost]
    public async Task<ActionResult<NoteDto>> Create(SaveNoteRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title))
            return BadRequest("Title is required.");

        var note = new Note { Title = request.Title.Trim(), Content = request.Content ?? "" };
        db.Notes.Add(note);
        await db.SaveChangesAsync();
        return CreatedAtAction(nameof(Get), new { id = note.Id }, ToDto(note));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<NoteDto>> Update(int id, SaveNoteRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title))
            return BadRequest("Title is required.");

        var note = await db.Notes.FindAsync(id);
        if (note is null) return NotFound();

        note.Title = request.Title.Trim();
        note.Content = request.Content ?? "";
        note.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return ToDto(note);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var note = await db.Notes.FindAsync(id);
        if (note is null) return NotFound();

        db.Notes.Remove(note);
        await db.SaveChangesAsync();
        return NoContent();
    }

    private static NoteDto ToDto(Note n) => new(n.Id, n.Title, n.Content, n.CreatedAt, n.UpdatedAt);
}

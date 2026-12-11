namespace Notedown.Api.Dtos;

public record NoteDto(int Id, string Title, string Content, DateTime CreatedAt, DateTime UpdatedAt);

public record SaveNoteRequest(string Title, string? Content);

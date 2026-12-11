using Notedown.Api.Models;

namespace Notedown.Api.Dtos;

public record RevisionDto(RevisionKind Kind, string Content, ReviewStatus Status);

public record NoteDto(
    Guid Id,
    string Content,
    NoteColor Color,
    double X,
    double Y,
    double Width,
    double Height,
    NoteState State,
    ReviewStatus? ReviewStatus,
    RevisionDto? MyRevision,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public record CreateNoteRequest(double X, double Y, double Width, double Height, NoteColor Color, string? Content);

public record PatchNoteRequest(double? X, double? Y, double? Width, double? Height, NoteColor? Color, string? Content);

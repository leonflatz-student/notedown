using Notedown.Api.Models;

namespace Notedown.Api.Dtos;

public enum ReviewKind { NewNote, Edit, Delete }

/// <summary>
/// One pending item in the admin queue. For <see cref="ReviewKind.NewNote"/> the <see cref="Id"/> is the note's id and
/// <see cref="BaseContent"/> is null; otherwise <see cref="Id"/> is the revision's id. A delete proposes no text.
/// </summary>
public record ReviewItemDto(
    ReviewKind Kind,
    Guid Id,
    Guid NoteId,
    NoteColor Color,
    string? BaseContent,
    string ProposedContent,
    DateTime SubmittedAt);

public record ReviewDecisionRequest(DateTime SubmittedAt);

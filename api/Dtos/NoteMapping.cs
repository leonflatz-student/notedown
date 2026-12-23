using Notedown.Api.Models;

namespace Notedown.Api.Dtos;

public static class NoteMapping
{
    public static RevisionDto ToDto(this NoteRevision r) => new(r.Kind, r.Content, r.Status);

    /// <summary>Maps a note for one caller. <paramref name="mine"/> is that caller's own revision, if any.</summary>
    public static NoteDto ToDto(this Note note, NoteRevision? mine) => new(
        note.Id, note.Content, note.Color, note.X, note.Y, note.Width, note.Height,
        note.State, note.ReviewStatus, note.RetentionDays, mine?.ToDto(), note.CreatedAt, note.UpdatedAt);
}

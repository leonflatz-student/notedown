namespace Notedown.Api.Models;

public class NoteRevision
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid NoteId { get; set; }
    public Note Note { get; set; } = null!;
    public RevisionKind Kind { get; set; }
    public string Content { get; set; } = "";
    public ReviewStatus Status { get; set; }
    public Guid Creator { get; set; }
    public string? CreatorEmail { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

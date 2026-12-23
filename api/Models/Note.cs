namespace Notedown.Api.Models;

public class Note
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Content { get; set; } = "";
    public NoteColor Color { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public double Width { get; set; }
    public double Height { get; set; }
    public NoteState State { get; set; }
    public ReviewStatus? ReviewStatus { get; set; }
    public Guid? Creator { get; set; }
    public string? CreatorEmail { get; set; }
    /// <summary>The note is deleted after this many days without a change.</summary>
    public int RetentionDays { get; set; } = NoteLimits.DefaultRetentionDays;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<NoteRevision> Revisions { get; set; } = [];
}

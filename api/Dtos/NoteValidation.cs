using Notedown.Api.Models;

namespace Notedown.Api.Dtos;

public static class NoteValidation
{
    /// <summary>Returns an error message, or null when the input is valid. Null arguments are skipped.</summary>
    public static string? Validate(double? x, double? y, double? width, double? height, NoteColor? color,
        string? content, int? retentionDays)
    {
        if (x is { } vx && !double.IsFinite(vx)) return "x must be a finite number.";
        if (y is { } vy && !double.IsFinite(vy)) return "y must be a finite number.";
        if (width is { } vw && !double.IsFinite(vw)) return "width must be a finite number.";
        if (height is { } vh && !double.IsFinite(vh)) return "height must be a finite number.";
        if (color is { } c && !Enum.IsDefined(c)) return "color is not a valid color.";
        if (content is { Length: > NoteLimits.MaxContent })
            return $"content must be at most {NoteLimits.MaxContent} characters.";
        if (retentionDays is < NoteLimits.MinRetentionDays or > NoteLimits.MaxRetentionDays)
            return $"retentionDays must be between {NoteLimits.MinRetentionDays} and {NoteLimits.MaxRetentionDays}.";
        return null;
    }

    public static double ClampWidth(double width) => Math.Clamp(width, NoteLimits.MinWidth, NoteLimits.MaxWidth);

    public static double ClampHeight(double height) => Math.Clamp(height, NoteLimits.MinHeight, NoteLimits.MaxHeight);
}

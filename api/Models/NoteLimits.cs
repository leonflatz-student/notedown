namespace Notedown.Api.Models;

public static class NoteLimits
{
    public const int MaxContent = 20000;
    public const double MinWidth = 160;
    public const double MaxWidth = 2000;
    public const double MinHeight = 100;
    public const double MaxHeight = 2000;
    public const int MaxEmail = 320;
    public const int MinRetentionDays = 1;
    public const int MaxRetentionDays = 365;
    public const int DefaultRetentionDays = 30;
}

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Notedown.Api.Models;

namespace Notedown.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Note> Notes => Set<Note>();
    public DbSet<NoteRevision> Revisions => Set<NoteRevision>();
    public DbSet<Profile> Profiles => Set<Profile>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // SQLite doesn't store DateTimeKind, so mark all DateTimes read back from the database as UTC.
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Note>(note =>
        {
            note.Property(n => n.Content).HasMaxLength(NoteLimits.MaxContent);
            note.Property(n => n.CreatorEmail).HasMaxLength(NoteLimits.MaxEmail);
            note.Property(n => n.Color).HasConversion<string>();
            note.Property(n => n.State).HasConversion<string>();
            note.Property(n => n.ReviewStatus).HasConversion<string>();
            note.HasMany(n => n.Revisions).WithOne(r => r.Note).HasForeignKey(r => r.NoteId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<NoteRevision>(revision =>
        {
            revision.Property(r => r.Content).HasMaxLength(NoteLimits.MaxContent);
            revision.Property(r => r.CreatorEmail).HasMaxLength(NoteLimits.MaxEmail);
            revision.Property(r => r.Kind).HasConversion<string>();
            revision.Property(r => r.Status).HasConversion<string>();
            revision.HasIndex(r => new { r.NoteId, r.Creator }).IsUnique();
        });

        modelBuilder.Entity<Profile>(profile =>
        {
            profile.HasKey(p => p.ClientId);
            profile.Property(p => p.ClientId).ValueGeneratedNever();
            profile.Property(p => p.Email).HasMaxLength(NoteLimits.MaxEmail);
        });
    }
}

internal class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
    v => v.ToUniversalTime(),
    v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

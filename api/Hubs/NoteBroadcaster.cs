using Microsoft.AspNetCore.SignalR;
using Notedown.Api.Dtos;
using Notedown.Api.Models;

namespace Notedown.Api.Hubs;

/// <summary>
/// Pushes note events after the controllers saved them. Global notes go to everyone, local notes and revisions only
/// to the owner's group, so private data never reaches another browser.
/// </summary>
public class NoteBroadcaster(IHubContext<NotesHub> hub, IHubContext<AdminHub> adminHub)
{
    /// <summary>Sends the note without any revision; clients merge their own revision in.</summary>
    public async Task NoteUpserted(Note note)
    {
        if (Target(note) is { } target) await target.SendAsync("noteUpserted", note.ToDto(null));
        await ReviewsChanged();
    }

    public async Task NoteDeleted(Note note)
    {
        if (Target(note) is { } target) await target.SendAsync("noteDeleted", note.Id);
        await ReviewsChanged();
    }

    /// <summary>Tells the revision's author (and only them) about its new state; null means it is gone.</summary>
    public async Task RevisionChanged(Guid noteId, Guid author, NoteRevision? revision)
    {
        await hub.Clients.Group(NotesHub.GroupFor(author)).SendAsync("revisionChanged", noteId, revision?.ToDto());
        await ReviewsChanged();
    }

    /// <summary>
    /// Tells open admin pages to reload the queue. Any change above may affect it. It goes through the authenticated
    /// <see cref="AdminHub"/> only, because even its timing reveals that someone proposed something.
    /// </summary>
    private Task ReviewsChanged() => adminHub.Clients.All.SendAsync("reviewsChanged");

    private IClientProxy? Target(Note note) =>
        note.State == NoteState.Global ? hub.Clients.All
        : note.Creator is { } owner ? hub.Clients.Group(NotesHub.GroupFor(owner))
        : null;
}

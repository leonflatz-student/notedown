using Microsoft.AspNetCore.SignalR;
using Notedown.Api.Dtos;
using Notedown.Api.Models;

namespace Notedown.Api.Hubs;

/// <summary>
/// Pushes note events after the controllers saved them. Global notes go to everyone, local notes and revisions only
/// to the owner's group, so private data never reaches another browser.
/// </summary>
public class NoteBroadcaster(IHubContext<NotesHub> hub)
{
    /// <summary>Sends the note without any revision; clients merge their own revision in.</summary>
    public Task NoteUpserted(Note note) => Target(note)?.SendAsync("noteUpserted", note.ToDto(null)) ?? Task.CompletedTask;

    public Task NoteDeleted(Note note) => Target(note)?.SendAsync("noteDeleted", note.Id) ?? Task.CompletedTask;

    /// <summary>Tells the revision's author (and only them) about its new state; null means it is gone.</summary>
    public Task RevisionChanged(Guid noteId, Guid author, NoteRevision? revision) =>
        hub.Clients.Group(NotesHub.GroupFor(author)).SendAsync("revisionChanged", noteId, revision?.ToDto());

    private IClientProxy? Target(Note note) =>
        note.State == NoteState.Global ? hub.Clients.All
        : note.Creator is { } owner ? hub.Clients.Group(NotesHub.GroupFor(owner))
        : null;
}

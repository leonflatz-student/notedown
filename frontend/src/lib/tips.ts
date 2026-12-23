export interface Tip {
  title: string
  text: string
  /** The `data-tour` value of the element the tour points at; without one the tip is shown in the middle. */
  target?: string
}

/** The features of the app, in the order of the first-visit tour. The help dialog lists the same tips. */
export const TIPS: readonly Tip[] = [
  {
    title: 'Add a note',
    text: 'Right-click anywhere on the canvas and pick “New note here”. Notes are written in Markdown, and a #tag gets its own label.',
  },
  {
    title: 'Move around',
    text: 'Scroll or drag the background to pan, and hold Ctrl while scrolling to zoom. Drag a note by its top bar and resize it from any corner.',
  },
  {
    title: 'Find notes',
    text: 'Search this list or filter it by color, status and tag. Everything else fades on the canvas. Click an entry to jump to that note.',
    target: 'search',
  },
  {
    title: 'See the big picture',
    text: 'The map shows what is around your view. Click it to jump there, or drag an area to zoom to it. Ctrl and scroll zooms the map itself.',
    target: 'minimap',
  },
  {
    title: 'Undo anything',
    text: 'Undo and redo your own changes here or with Ctrl+Z and Ctrl+Y. Click a note to select it, then press Delete to remove it.',
    target: 'history',
  },
  {
    title: 'View or edit',
    text: 'View mode shows formatted notes, edit mode shows the Markdown behind them.',
    target: 'mode',
  },
  {
    title: 'Private until reviewed',
    text: 'Striped notes are waiting for an admin and only you can see them. The same goes for your edits to public notes.',
  },
  {
    title: 'Color and lifetime',
    text: 'Right-click a note to change its color. Notes are deleted after 30 days without a change, and you can set another time in the same menu.',
  },
  {
    title: 'Need a reminder?',
    text: 'The question mark brings back all of these tips. Settings are right next to it.',
    target: 'help',
  },
]

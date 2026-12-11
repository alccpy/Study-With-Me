/** The four room looks (Phase 12a). The size, the cat corner (bowls and cat tree), the desk spot and the bookshelf spot are the same in all of them, so the furniture editor, the cat and the saved layouts work in every look. */
export type ThemeId = 'study' | 'library' | 'cafe' | 'rooftop';

export interface ThemeInfo { id: ThemeId; name: string; blurb: string }

export const THEMES: ThemeInfo[] = [
  { id: 'study', name: 'Study room', blurb: 'The original cosy room with a wooden desk and a big window.' },
  { id: 'library', name: 'Library', blurb: 'Deep green walls, shelves full of books, a brass lamp and a globe.' },
  { id: 'cafe', name: 'Cafe', blurb: 'Brick wall, checkered floor, a coffee bar and warm hanging lights.' },
  { id: 'rooftop', name: 'Rooftop garden', blurb: 'Open sky, a city skyline, string lights, herbs and plants.' },
];

export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);
export const themeName = (id: string | null | undefined) => THEMES.find((t) => t.id === id)?.name ?? 'Study room';

/** What there is to do in each look: the label for the shelf spot differs. */
export const SHELF_LABEL: Record<ThemeId, string> = {
  study: 'Browse the bookshelf', library: 'Browse the shelves', cafe: 'Check the pastry counter', rooftop: 'Look at the herb garden',
};
export const SHELF_MESSAGE: Record<ThemeId, string> = {
  study: 'Lots of books. Nothing to read yet.', library: 'Rows and rows of books. Nothing to read yet.', cafe: 'The croissants look good. They are only for show.', rooftop: 'Basil, mint and thyme are growing nicely.',
};
export const WINDOW_LABEL: Record<ThemeId, string> = {
  study: 'Open or close the curtains', library: 'Open or close the curtains', cafe: 'Open or close the blinds', rooftop: '',
};

// Kept apart from lib/pixabay.ts because guide cards use it in the browser.

/** A lookup for one exact Pixabay photo, usable anywhere a photo search is. */
export const pixabayIdQuery = (id: number) => `id:${id}`;

/** The photo ID in a lookup made by pixabayIdQuery, or undefined for a normal search. */
export const pixabayIdFrom = (query: string) => /^id:(\d+)$/.exec(query)?.[1];

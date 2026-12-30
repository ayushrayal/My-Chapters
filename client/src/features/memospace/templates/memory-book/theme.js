/** Colours and papers of the book. The patterns are in `styles/pages/_memory-book.scss`. */
export const PAPERS = ['cream', 'kraft', 'sky', 'sage', 'night', 'blush'];

/** Both pages of a spread have the same paper. */
export const paperOf = (face) => PAPERS[Math.max(0, Math.ceil(face / 2) - 1) % PAPERS.length];

export const COVERS = ['blue', 'terracotta', 'green', 'mustard'];

/** Every memory keeps its own cover colour. */
export function coverOf(memoryId) {
  const sum = [...String(memoryId)].reduce((total, character) => (total * 31 + character.charCodeAt(0)) % 9973, 7);
  return COVERS[sum % COVERS.length];
}

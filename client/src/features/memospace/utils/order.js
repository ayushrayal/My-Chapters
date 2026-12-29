/** A copy of the list with one item moved to another place. */
export function move(items, from, to) {
  if (from < 0 || to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

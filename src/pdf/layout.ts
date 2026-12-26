// Rebuilds rows and columns from positioned text. Pure functions, no PDF library.

/** One run of text. x runs right, y runs down the whole document (pages stacked). */
export interface Piece {
  x: number;
  y: number;
  width: number;
  size: number;
  text: string;
}
export interface RawPiece extends Omit<Piece, 'y'> {
  /** Distance up from the bottom of the page, as a PDF gives it. */
  up: number;
  rotated: boolean;
}
export interface PageText {
  height: number;
  pieces: RawPiece[];
}
export type Row = Piece[];

const MARGIN = 0.05;

/** Drops watermarks and the lines repeated in the margins of every page, then stacks the pages. */
export function stackPages(pages: PageText[]): Piece[] {
  const tag = (p: RawPiece) => `${p.up.toFixed(0)}|${p.text.replace(/\d+/g, '#')}`;
  const seen = new Map<string, number>();
  for (const page of pages) for (const t of new Set(page.pieces.map(tag))) seen.set(t, (seen.get(t) ?? 0) + 1);
  let top = 0;
  return pages.flatMap((page) => {
    const inMargin = (p: RawPiece) => p.up < page.height * MARGIN || p.up > page.height * (1 - MARGIN);
    const kept = page.pieces.filter((p) => p.text.trim() && !p.rotated
      && !(pages.length > 1 && inMargin(p) && seen.get(tag(p)) === pages.length));
    const start = top;
    top += page.height;
    return kept.map(({ up, x, width, size, text }) => ({ x, y: start + page.height - up, width, size, text: text.trim() }));
  });
}

/** Groups pieces into rows. A label and its value may sit a point or two apart. */
export function toRows(pieces: Piece[]): Row[] {
  const rows: Row[] = [];
  for (const p of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && p.y - row[0]!.y <= Math.max(2.5, p.size * 0.35)) row.push(p);
    else rows.push([p]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    // Some writers split one phrase into several runs. Rejoin those a space or less apart.
    const joined: Row = [];
    for (const p of row) {
      const last = joined.at(-1);
      const gap = last ? p.x - (last.x + last.width) : Infinity;
      if (last && gap < last.size * 0.5 && Math.abs(last.y - p.y) < 1) {
        last.text += (gap > last.size * 0.12 ? ' ' : '') + p.text;
        last.width = p.x + p.width - last.x;
      } else joined.push({ ...p });
    }
    return joined;
  });
}

// Opens a PDF in the browser. The file and its password never leave the device.
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '../config';
import type { PageText } from './layout';

export type ReadError = 'type' | 'size' | 'pages' | 'unreadable' | 'offline';
export class PdfError extends Error {
  constructor(readonly reason: ReadError) {
    super(reason);
  }
}
export interface ReadOptions {
  onPage: (page: number, of: number) => void;
  /** Resolves with the password, or null to give up. `wrong` is true after a failed try. */
  askPassword: (wrong: boolean) => Promise<string | null>;
  signal: AbortSignal;
}
type Pdfjs = typeof import('pdfjs-dist');

export async function readPdf(file: Blob, pdfjs: Pdfjs, o: ReadOptions): Promise<PageText[]> {
  if (file.size > MAX_PDF_BYTES) throw new PdfError('size');
  const data = new Uint8Array(await file.arrayBuffer());
  // A PDF says so within its first kilobyte, whatever the file is called.
  if (!new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-')) throw new PdfError('type');

  // Only text is read: no page is drawn, no font is loaded, and the library's script sandbox is not shipped.
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, useWasm: false, verbosity: 0 });
  const stop = () => void task.destroy();
  o.signal.addEventListener('abort', stop, { once: true });
  task.onPassword = (use: (password: string) => void, reason: number) => {
    void o.askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD).then((p) => (p === null ? stop() : use(p)));
  };
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError('pages');
    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      o.signal.throwIfAborted();
      o.onPage(n, doc.numPages);
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      pages.push({
        height: page.getViewport({ scale: 1 }).height,
        pieces: items.flatMap((i) => {
          if (!('str' in i)) return [];
          const [a, b, , d, x, up] = i.transform as number[] as [number, number, number, number, number, number];
          return [{ x, up, width: i.width, size: Math.abs(d) || Math.abs(a), text: i.str, rotated: Math.abs(b) > 0.01 }];
        }),
      });
      page.cleanup();
    }
    return pages;
  } catch (e) {
    if (o.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    throw e instanceof PdfError ? e : new PdfError('unreadable');
  } finally {
    o.signal.removeEventListener('abort', stop);
    await task.destroy();
  }
}

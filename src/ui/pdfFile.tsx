import { useApp } from './app';

/** pdf.js is large, so it is only downloaded once an upload is on its way, while the borrower picks a file. */
let reader: Promise<typeof import('pdfjs-dist')> | null = null;
export function loadReader() {
  reader ??= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(async ([pdfjs, worker]) => {
    // Fetching the worker file now leaves it in the browser's cache for when it is started.
    await fetch(worker.default);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs as unknown as typeof import('pdfjs-dist');
  });
  reader.catch(() => { reader = null; });
  return reader;
}


/** A file chosen on another screen, on its way to the upload screen. Kept in memory only, and handed over once. */
let waiting: File | null = null;
export const takeFile = (): File | null => {
  const file = waiting;
  waiting = null;
  return file;
};

/** Opens the file picker at once. Every screen that shows it also says what happens to the report. */
export function PickPdf({ label, look, onFile }: { label: string; look: 'primary' | 'plain'; onFile?: (file: File) => void }) {
  const { go, update } = useApp();
  return (
    <label className={`button ${look} file`}>
      <span>{label}</span>
      <input type="file" accept="application/pdf,.pdf" onClick={() => { loadReader().catch(() => { /* reported when a file is read */ }); }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (onFile) return onFile(file);
          waiting = file;
          update((s) => (s.unfinishedUpload ? { ...s, unfinishedUpload: false } : s));
          go({ name: 'upload' });
        }} />
    </label>
  );
}

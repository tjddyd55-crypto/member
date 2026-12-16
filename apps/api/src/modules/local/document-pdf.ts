import { fileURLToPath } from 'node:url';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

GlobalWorkerOptions.workerSrc = fileURLToPath(
  new URL('../../../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url),
);

const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function assertPdfBuffer(buffer: Buffer): void {
  if (buffer.length === 0 || buffer.length > MAX_PDF_BYTES) {
    throw new Error('DOCUMENT_EXTRACT_PDF');
  }
  const head = buffer.subarray(0, 5).toString('utf8');
  if (!head.startsWith('%PDF')) {
    throw new Error('DOCUMENT_EXTRACT_PDF');
  }
}

async function loadPdf(buffer: Buffer): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(buffer);
  return getDocument({ data, useSystemFonts: true, disableFontFace: true }).promise;
}

export async function extractPdfPageTexts(
  buffer: Buffer,
  pageFrom: number,
  pageTo: number,
): Promise<{ numPages: number; pages: { pageNo: number; text: string }[] }> {
  assertPdfBuffer(buffer);
  let pdf: PDFDocumentProxy;
  try {
    pdf = await loadPdf(buffer);
  } catch {
    throw new Error('DOCUMENT_EXTRACT_PDF');
  }
  const numPages = pdf.numPages;
  if (pageTo > numPages) {
    throw new Error('DOCUMENT_EXTRACT_PDF');
  }
  const pages: { pageNo: number; text: string }[] = [];
  for (let pageNo = pageFrom; pageNo <= pageTo; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    let text = '';
    for (const item of content.items) {
      if (!('str' in item) || !item.str) {
        continue;
      }
      text += item.str;
      text += item.hasEOL ? '\n' : ' ';
    }
    text = text
      .replace(/\u2d20/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    pages.push({ pageNo, text });
  }
  return { numPages, pages };
}
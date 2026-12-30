import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { validateUploadedPdf, readResumePdf } from '../apps/api/src/pdf-validation';
async function document() {
  const doc = await PDFDocument.create();
  doc.addPage();
  return doc;
}
describe('PDF upload structural boundary', () => {
  it('accepts a real PDF without active content', async () => {
    const doc = await document();
    await expect(validateUploadedPdf(Buffer.from(await doc.save()))).resolves.toBeUndefined();
  });
  it.each([
    Buffer.from('not a PDF'),
    Buffer.from('%PDF-1.4\n%%EOF'),
    Buffer.from('%PDF-1.7\ntruncated'),
    Buffer.alloc(5 * 1024 * 1024 + 1),
  ])(
    'rejects incomplete, fake or oversized files',
    async (bytes) => await expect(validateUploadedPdf(bytes)).rejects.toThrow(),
  );
  it('rejects automatic JavaScript actions', async () => {
    const doc = await document();
    doc.catalog.set(
      PDFName.of('OpenAction'),
      doc.context.obj({ S: PDFName.of('JavaScript'), JS: PDFString.of('app.alert("fixture")') }),
    );
    await expect(validateUploadedPdf(Buffer.from(await doc.save()))).rejects.toThrow(
      'no active content',
    );
  });
  it('rejects excessive page counts', async () => {
    const doc = await document();
    for (let i = 0; i < 100; i++) doc.addPage();
    await expect(validateUploadedPdf(Buffer.from(await doc.save()))).rejects.toThrow('1–100 pages');
  });
});

it('reads selectable text locally and distinguishes scan, damage, oversized and encrypted inputs', async () => {
  const doc = await document();
  await expect(readResumePdf(Buffer.from(await doc.save()))).rejects.toThrow('scan');
  doc.getPage(0).drawText('Example Engineer', { x: 40, y: 600 });
  doc.getPage(0).drawText('Skills: TypeScript', { x: 40, y: 560 });
  const text = await readResumePdf(Buffer.from(await doc.save()));
  expect(text).toContain('Example Engineer');
  expect(text).toContain('Skills: TypeScript');
  await expect(readResumePdf(Buffer.from('broken'))).rejects.toThrow('Damaged');
  await expect(readResumePdf(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toThrow('5 MB');
  doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard' }));
  await expect(
    readResumePdf(Buffer.from(await doc.save({ useObjectStreams: false }))),
  ).rejects.toThrow('encrypted');
});

import { Worker } from 'node:worker_threads';
import { BadRequestException } from '@nestjs/common';
// The script is constant; candidate bytes never become executable source.
const script = `
const {parentPort,workerData}=require('node:worker_threads');
const {PDFDocument,PDFDict,PDFName}=require(workerData.module);
(async()=>{
 const doc=await PDFDocument.load(new Uint8Array(workerData.bytes),{ignoreEncryption:true,throwOnInvalidObject:true,updateMetadata:false});
 if(doc.isEncrypted){parentPort.postMessage('encrypted');return}
 if(doc.getPageCount()<1||doc.getPageCount()>100)throw new Error('Page limit');
 for(const [,object]of doc.context.enumerateIndirectObjects()){
   if(object instanceof PDFDict){
     for(const key of ['JS','JavaScript','EmbeddedFiles','XFA','OpenAction','AA'])if(object.has(PDFName.of(key)))throw new Error('Active content');
     const action=object.get(PDFName.of('S'));
     if(action&&['/JavaScript','/Launch','/RichMediaExecute'].includes(action.toString()))throw new Error('Active action');
   }
 }
 if(!workerData.extractor){parentPort.postMessage(true);return}
 const {getDocumentProxy,extractText}=await import(require('node:url').pathToFileURL(workerData.extractor).href);
 const pdf=await getDocumentProxy(new Uint8Array(workerData.bytes),{useSystemFonts:false,useWasm:false,disableFontFace:true,useWorkerFetch:false,verbosity:0,stopAtErrors:true});
 try{
  const {text}=await extractText(pdf,{mergePages:true});
  parentPort.postMessage(text.length>60000?'long':{text});
 }finally{await pdf.destroy()}
})().catch(()=>parentPort.postMessage(false));`;
let active = 0;
export async function validateUploadedPdf(bytes: Buffer): Promise<void> {
  await inspectPdf(bytes, false);
}
export async function readResumePdf(bytes: Buffer) {
  const result = await inspectPdf(bytes, true);
  if (typeof result !== 'object' || !/[\p{L}\p{N}]/u.test(result.text))
    throw new BadRequestException(
      'No readable text. Use a PDF with a text layer instead of a scan.',
    );
  return result.text;
}
type Result = boolean | 'encrypted' | 'long' | { text: string };
async function inspectPdf(bytes: Buffer, extract: boolean): Promise<Result> {
  if (extract && bytes.length > 5 * 1024 * 1024)
    throw new BadRequestException('The PDF exceeds 5 MB.');

  if (
    bytes.length > 5 * 1024 * 1024 ||
    bytes.subarray(0, 5).toString() !== '%PDF-' ||
    !bytes.subarray(-2048).includes(Buffer.from('%%EOF'))
  )
    throw new BadRequestException(
      extract ? 'Damaged or incomplete PDF.' : 'Upload a complete PDF resume (maximum 5 MB).',
    );
  if (active >= 2) throw new BadRequestException('PDF validation is busy. Try again.');
  active++;
  try {
    const valid = await new Promise<Result>((resolve) => {
      const worker = new Worker(script, {
        eval: true,
        workerData: {
          module: require.resolve('pdf-lib'),
          bytes,
          extractor: extract ? require.resolve('unpdf') : null,
        },
        env: {},
        execArgv: [],
        stdout: true,
        stderr: true,
        resourceLimits: { maxOldGenerationSizeMb: extract ? 192 : 96 },
      });
      let settled = false;
      const finish = (value: Result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        resolve(value);
      };
      const timer = setTimeout(() => finish(false), extract ? 12000 : 5000);
      worker.once('message', (message) => finish(message));
      worker.once('error', () => finish(false));
      worker.once('exit', () => finish(false));
    });
    if (extract) {
      if (valid === 'encrypted')
        throw new BadRequestException('This PDF is encrypted. Choose an unlocked copy.');
      if (valid === 'long')
        throw new BadRequestException('The PDF contains over 60,000 characters.');
      if (!valid)
        throw new BadRequestException(
          'PDF is damaged, contains active content or exceeds 100 pages.',
        );
    }
    if (valid !== true && typeof valid !== 'object')
      throw new BadRequestException(
        'PDF could not be validated. Use an unencrypted PDF with 1–100 pages and no active content or attachments.',
      );
    return valid;
  } finally {
    active--;
  }
}

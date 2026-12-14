'use strict';

// The preparation command uses the same PDF.js release and text order as Desk.
async function openPDF(bytes) {
  const { getDocument, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: new Uint8Array(bytes), isEvalSupported:false, useWorkerFetch:false,
    useWasm:false, verbosity:VerbosityLevel.ERRORS
  });
  try {
    const pdf = await task.promise;
    return {
      pages: pdf.numPages,
      async getText(number) {
        const page = await pdf.getPage(number);
        try {
          const { items } = await page.getTextContent();
          return items.map(item => item.str).join(' ');
        } finally { page.cleanup(); }
      },
      close: () => task.destroy()
    };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

module.exports = { openPDF };

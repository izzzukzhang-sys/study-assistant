'use strict';

const PDFTextRecovery = (() => {
  const TIME_LIMIT = 30000;

  function withDeadline(job) {
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Text recognition timed out.')), TIME_LIMIT);
    });
    return Promise.race([job, deadline]).finally(() => clearTimeout(timer));
  }

  async function startWorker() {
    const base = new URL('./ocr/', location.href);
    const {default: tesseract} = await withDeadline(import(new URL('tesseract.esm.min.js', base).href));
    const {createWorker, OEM, PSM} = tesseract;
    let startupError;
    const failure = new Promise((_, reject) => { startupError = reject; });
    const startup = createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: new URL('core/', base).href,
      langPath: new URL('language/', base).href,
      workerBlobURL: false,
      errorHandler: startupError
    });
    let worker;
    try {
      worker = await withDeadline(Promise.race([startup, failure]));
      await withDeadline(worker.setParameters({tessedit_pageseg_mode: PSM.AUTO}));
      return worker;
    } catch (error) {
      if (worker) await worker.terminate();
      else startup.then(lateWorker => lateWorker.terminate()).catch(() => {});
      throw error;
    }
  }

  function textItems(data) {
    if (data.confidence < 65 || !/\p{L}{3}/u.test(data.text)) return [];
    const lines = (data.blocks || []).flatMap(block =>
      block.paragraphs.flatMap(paragraph => paragraph.lines));
    if (lines.length) {
      return lines.map(line => ({str: line.text.trim(), height: line.bbox.y1 - line.bbox.y0, hasEOL: true}));
    }
    return data.text.trim().split('\n').map(str => ({str: str.trim(), hasEOL: true}));
  }

  function createSession() {
    let workerPromise;
    async function read(openPage) {
      if (location.protocol !== 'http:' && location.protocol !== 'https:') return [];
      const page = await openPage();
      const unit = page.getViewport({scale: 1});
      const scale = Math.min(2.8, 4096 / Math.max(unit.width, unit.height));
      const viewport = page.getViewport({scale});
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        const render = page.render({canvas, viewport});
        await withDeadline(render.promise).catch(error => {
          render.cancel();
          throw error;
        });
        workerPromise ||= startWorker();
        const worker = await workerPromise;
        try {
          const {data} = await withDeadline(worker.recognize(canvas, {}, {text: true, blocks: true}));
          return textItems(data);
        } catch (error) {
          workerPromise = undefined;
          await worker.terminate();
          throw error;
        }
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }

    async function dispose() {
      if (workerPromise) await workerPromise.then(worker => worker.terminate()).catch(() => {});
    }

    return {read, dispose};
  }

  return {createSession};
})();

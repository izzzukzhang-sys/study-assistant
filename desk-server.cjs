'use strict';

const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');

const publicFiles = new Set([
  'index.html', 'desk-favicon.svg', 'study.css', 'notebook.css', 'vendor/pdfjs/modules.js',
  'src/desk/workspace.js', 'src/desk/package-reader.js', 'src/desk/package-records.js',
  'src/desk/markdown-reader.js',
  'src/reading/study-package.js', 'src/reading/markdown-items.js', 'src/reading/study-markdown.js',
  'src/textbook/private-curation.js',
  'src/textbook/book-concept-map.js', 'src/textbook/book-index.js', 'src/textbook/book-source.js',
  'src/textbook/concept-correlation.js', 'src/textbook/field-profiles.js', 'src/textbook/formula-extraction.js',
  'src/textbook/import-coverage.js', 'src/textbook/pdf-reader.js', 'src/textbook/pdf-text-recovery.js',
  'src/textbook/textbook-exercises.js',
  'src/notebook/notebook-controller.js', 'src/notebook/notebook-data.js', 'src/notebook/notebook-engine.js',
  'src/notebook/notebook-refresh.js', 'src/notebook/notebook-view.js',
  'src/reading/learning-store.js', 'src/reading/practice.js', 'src/reading/reading-identity.js',
  'src/reading/reading-plan.js', 'src/reading/study.js'
]);
const mediaTypes = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const ocrAssets = new Map([
  ['/ocr/tesseract.esm.min.js', 'tesseract.js/dist/tesseract.esm.min.js'],
  ['/ocr/worker.min.js', 'tesseract.js/dist/worker.min.js'],
  ...['lstm', 'simd-lstm', 'relaxedsimd-lstm'].map(variant => {
    const filename = 'tesseract-core-' + variant + '.wasm.js';
    return ['/ocr/core/' + filename, 'tesseract.js-core/' + filename];
  }),
  ['/ocr/language/eng.traineddata.gz', '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz']
]);

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

function createDeskServer({
  notebookDirectory = process.env.DESK_NOTEBOOK_DIR || path.join(__dirname, 'notebooks'),
  appDirectory = __dirname
} = {}) {
  return http.createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    try {
      const port = request.socket.localPort;
      const authority = request.headers.host;
      const suffix = port === 80 ? '' : ':' + port;
      if (!['127.0.0.1' + suffix, 'localhost' + suffix].includes(authority)) {
        throw failure(403, 'Only the local Study Desk address is accepted.');
      }
      const write = request.method === 'POST' || request.method === 'PUT';
      if ((write || request.headers.origin !== undefined) && request.headers.origin !== 'http://' + authority) {
        throw failure(403, 'Open Study Desk on its local server to make this request.');
      }
      const pathname = request.url.split('?')[0];
      if (write && request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw failure(415, 'Use application/json for this request.');
      }
      if (pathname === '/api/notebooks' && request.method === 'GET') {
        const {listNotebooks} = require('./notebook-files.cjs');
        return json(response, 200, await listNotebooks(notebookDirectory));
      }
      const notebook = /^\/api\/notebooks\/([0-9a-f]{64})$/.exec(pathname);
      if (notebook) {
        const { handleNotebookRequest } = require('./notebook-files.cjs');
        return await handleNotebookRequest(request, response, { digest: notebook[1], directory: notebookDirectory });
      }
      if (!['GET', 'HEAD'].includes(request.method)) throw failure(405, 'Method not supported.');
      const ocrAsset = ocrAssets.get(pathname);
      if (ocrAsset) {
        const bytes = await readFile(require.resolve(ocrAsset));
        const mediaType = pathname.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/gzip';
        response.writeHead(200, { 'Content-Type': mediaType });
        return response.end(request.method === 'HEAD' ? undefined : bytes);
      }
      const name = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!publicFiles.has(name)) throw failure(404, 'Page not found.');
      const bytes = await readFile(path.join(appDirectory, name));
      response.writeHead(200, { 'Content-Type': mediaTypes[path.extname(name)] + '; charset=utf-8' });
      const body = name === 'index.html' ? bytes.toString('utf8').replace('<html lang="en">', '<html lang="en" data-notebook-storage="disk">') : bytes;
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (response.destroyed || response.headersSent) return;
      if (error.code === 'ENOENT') return json(response, 404, { error: 'File not found.' });
      json(response, error.status || 500, { error: error.status ? error.message : 'Study Desk could not complete this request.' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.DESK_PORT || 4173);
  const server = createDeskServer();
  server.on('error', error => {
    console.error('Study Desk could not start (' + error.code + '). Check DESK_PORT.');
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => console.log('Study Desk is ready at http://127.0.0.1:' + server.address().port));
}

module.exports = { createDeskServer };

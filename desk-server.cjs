'use strict';

const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');

const publicFiles = new Set([
  'index.html', 'desk-favicon.svg', 'study.css', 'study.js', 'book-concept-map.js', 'vendor/pdfjs/modules.js',
  'book-index.js', 'concept-correlation.js', 'formula-extraction.js', 'pdf-reader.js', 'book-source.js',
  'practice.js', 'learning-store.js', 'reading-identity.js', 'workspace.js', 'notebook-engine.js',
  'notebook-view.js', 'notebook.css', 'notebook-data.js', 'notebook-controller.js'
]);
const mediaTypes = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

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
      if (write && request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw failure(415, 'Use application/json for this request.');
      }
      const pathname = request.url.split('?')[0];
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

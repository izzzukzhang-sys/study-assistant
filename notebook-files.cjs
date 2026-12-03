'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const NotebookData = require('./src/notebook/notebook-data.js');

const pending = new Map();
const fail = (status, message) => Object.assign(new Error(message), {status});

async function readNotebook(file, digest) {
  let bytes;
  try { bytes = await fs.readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  try { return NotebookData.validate(JSON.parse(bytes), digest); }
  catch { throw fail(500, 'The saved notebook is damaged. Restore its JSON file from a backup before saving.'); }
}

async function listNotebooks(directory) {
  let names;
  try { names = await fs.readdir(directory); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const books = [];
  for (const name of names.filter(name => /^[a-f0-9]{64}\.json$/.test(name))) {
    const digest = name.slice(0,-5);
    const doc = await readNotebook(path.join(directory,name),digest);
    if (doc) books.push({digest,title:doc.title,revision:doc.revision,concepts:doc.entries.length});
  }
  return books;
}

async function readDocument(request) {
  const parts = [];
  let size = 0;
  for await (const part of request.iterator({destroyOnReturn:false})) {
    size += part.length;
    if (size > 64 * 1024 * 1024) {
      request.resume();
      throw fail(413, 'Notebook exceeds the 64 MiB save limit.');
    }
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw fail(400, 'Invalid notebook data for this PDF.'); }
}

async function save(file, digest, body, isChatEdit) {
  const current = await readNotebook(file, digest);
  let doc;
  if (isChatEdit && !current) throw fail(404, 'Open Notebook once to create it.');
  try {
    doc = NotebookData.validate(isChatEdit ? NotebookData.apply(current, {type:'chatEdit',document:body}) : body, digest);
  } catch (error) { throw fail(error.status || 400, error.message); }
  if ((current?.revision ?? 0) !== doc.revision) {
    throw fail(409, 'Another window saved this book. Review its latest notes before saving your edit again.');
  }
  await fs.mkdir(path.dirname(file), {recursive:true});
  const temporary = file + '.' + randomUUID() + '.tmp';
  const revision = doc.revision + 1;
  try {
    await fs.writeFile(temporary, JSON.stringify({...doc, revision}), {flag:'wx', flush:true});
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, {force:true});
  }
  return {revision};
}

async function handleNotebookRequest(request, response, {digest, directory}) {
  const file = path.resolve(directory, digest + '.json');
  let result;
  if (request.method === 'GET') result = {notebook:await readNotebook(file, digest)};
  else if (request.method === 'PUT' || request.method === 'POST') {
    const body = await readDocument(request);
    const previous = pending.get(file) || Promise.resolve();
    const write = previous.catch(() => {}).then(() => save(file, digest, body, request.method === 'POST'));
    pending.set(file, write);
    try { result = await write; }
    finally { if (pending.get(file) === write) pending.delete(file); }
  } else throw fail(405, 'Use GET, PUT or POST for a notebook.');
  response.writeHead(200, {'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(result));
}

module.exports = {handleNotebookRequest, listNotebooks};

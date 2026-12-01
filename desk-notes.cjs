'use strict';

const fs = require('node:fs/promises');
const {stdin} = require('node:process');
const {text} = require('node:stream/consumers');
const Data = require('./src/notebook/notebook-data.js');
const {createDeskServer} = require('./desk-server.cjs');

const usage = 'node desk-notes.cjs books | find BOOK_DIGEST QUERY | read BOOK_DIGEST CONCEPT_ID | apply EDIT.json (or - for UTF-8 stdin)';

async function run(args) {
  const [command, book, term] = args;
  if (command === 'help' || !command) return usage;
  if (!['books','find','read','apply'].includes(command) ||
      args.length !== ({books:1,find:3,read:3,apply:2})[command]) throw new Error(usage);
  let edit;
  if (command === 'apply') {
    const input = book === '-' ? await text(stdin) : await fs.readFile(book, 'utf8');
    edit = JSON.parse(input.replace(/^\uFEFF/, ''));
    if (edit?.format !== 'study-desk-edit/v1') throw new Error('Expected the completed editTemplate object.');
  }
  const digest = command === 'apply' ? edit.digest : book;
  if (command !== 'books' && !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Choose a book digest from the books command.');

  // With the Desk closed, serve this command on the same port and with the same save queue.
  const port = Number(process.env.DESK_PORT || 4173);
  const url = 'http://127.0.0.1:' + port;
  const server = createDeskServer();
  try {
    await new Promise((resolve,reject) => server.once('error',reject).listen(port,'127.0.0.1',resolve));
  } catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
  try {
    const endpoint = url + '/api/notebooks' + (command === 'books' ? '' : '/' + digest);
    const response = await fetch(endpoint, {redirect:'error', ...(edit ? {
      method:'POST', headers:{Origin:url,'Content-Type':'application/json'}, body:JSON.stringify(edit)
    } : {})});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Desk request failed.');
    if (command === 'books' || edit) return result;
    if (!result.notebook) throw new Error('Open this PDF in Notebook to create its notes.');
    const doc = Data.validate(result.notebook, digest);
    if (command === 'read') return Data.context(doc, term);
    const query = term.trim().toLowerCase();
    if (!query) throw new Error('Enter a concept or phrase to find.');
    const matches = Data.display(doc).map(entry => {
      const names = [entry.title,...(entry.aliases || [])].map(name => name.toLowerCase());
      const rank = names.includes(query) ? 0 : names.some(name => name.includes(query)) ? 1 :
        [entry.explanation,...entry.ideas,...entry.evidence.map(a => a.quote)].some(s => s.toLowerCase().includes(query)) ? 2 : 3;
      return {entry,rank};
    }).filter(match => match.rank < 3).sort((a,b) => a.rank-b.rank);
    return {total:matches.length, matches:matches.slice(0,30).map(({entry}) => ({
      id:entry.id, title:entry.title, pages:[...new Set(entry.evidence.map(a => a.page))]
    }))};
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
  }
}

if (require.main === module) run(process.argv.slice(2)).then(result =>
  console.log(typeof result === 'string' ? result : JSON.stringify(result,null,2))
).catch(error => { console.error(error.message); process.exitCode = 1; });

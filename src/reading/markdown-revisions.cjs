'use strict';

const {createHash} = require('node:crypto');
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function check(valid, message) {
  if (!valid) throw new Error(message);
}

const {historyInput} = require('./study-markdown.js');
const fingerprint = manifest => hash(historyInput(manifest));

function validateHistory(manifest) {
  check(Array.isArray(manifest.history) && manifest.history.length === manifest.revision
    && manifest.history.every((row, i) => row.revision === i + 1)
    && manifest.history.at(-1).hash === fingerprint(manifest),
    'The package history does not match this revision.');
}

function collect(book, items, index) {
  const records = new Map();
  function add(id, type, details) {
    const limit = type === 'relationship' ? 180 : 80;
    check(typeof id === 'string' && id.length <= limit && /^[a-z0-9][a-z0-9_-]*$/.test(id) && !records.has(id),
      'Check for duplicate or invalid identities in this edition.');
    records.set(id, {id, type, ...details});
  }
  add(book.id, 'book');
  add(book.docId, 'outline', {revision:book.docRevision});
  for (const id of book.outlineIds) add(id, 'outline entry');
  for (const id of new Set(items.map(i => i.sectionId))) add(id, 'section');
  for (const id of new Set(index.items.map(i => i.conceptId).filter(Boolean))) add(id, 'concept');
  const documents = new Map();
  for (const item of items) {
    const {id, type, revision, hash, docId, docRevision, path} = item;
    add(id, 'item/' + type, {revision, hash});
    if (!documents.has(docId)) documents.set(docId, {type, revision:docRevision, path, items:[]});
    const doc = documents.get(docId);
    check(doc.revision === docRevision && doc.path === path && doc.type === type, 'A document ID must identify one file.');
    doc.items.push([id,hash]);
  }
  for (const [id, doc] of documents) {
    add(id, 'document/' + doc.type, {revision:doc.revision, path:doc.path, hash:hash(doc.items)});
  }
  for (const link of index.links) {
    if (records.get(link.id)?.type !== 'item/connection') add(link.id, 'relationship');
  }
  return records;
}

function transitions({splits = [], merges = []}, prior, current) {
  const used = new Set();
  function transition(oldIds, newIds) {
    const type = prior.get(oldIds[0])?.type;
    for (const id of [...oldIds, ...newIds]) {
      check(!used.has(id), 'Do not reuse an identity in a split or merge.');
      used.add(id);
    }
    check(type && oldIds.every(id => prior.get(id)?.type === type && !current.has(id))
      && newIds.every(id => current.get(id)?.type === type && !prior.has(id)),
      'A split or merge must replace retiring identities with new identities of the same type.');
  }
  check(Array.isArray(splits) && Array.isArray(merges), 'List splits and merges separately.');
  return {
    splits:splits.map(({from, to}) => {
      check(Array.isArray(to) && to.length >= 2, 'A split requires at least two destinations.');
      transition([from], to);
      return {from, to:[...to]};
    }),
    merges:merges.map(({from, to}) => {
      check(Array.isArray(from) && from.length >= 2, 'A merge requires at least two predecessors.');
      transition(from, [to]);
      return {from:[...from], to};
    })
  };
}

function revisions({book, items, index, previous, changes, files, approvals}) {
  if (previous) {
    validateHistory(previous);
    check(previous.bookId === book.id && previous.source === book.source.sha256, 'Choose the same source edition.');
    check(book.revision === previous.revision + 1 && changes?.baseRevision === previous.revision
      && changes.baseHash === previous.history.at(-1).hash, 'Stale revision. Check the selected base and its fingerprint.');
  } else {
    check(!changes && book.revision === 1, 'Start at revision 1 or supply the previous package and changes.');
  }
  const current = collect(book, items, index);
  const prior = new Map(previous?.identities.map(record => [record.id, record]));
  const retired = [...(previous?.retired || []), ...[...prior.keys()].filter(id => !current.has(id))];
  check(!retired.some(id => current.has(id)), 'Do not reuse a retired identity.');
  const moves = [];
  for (const record of current.values()) {
    const before = prior.get(record.id);
    if (!before) continue;
    check(record.type === before.type, 'An identity cannot change its role within this edition.');
    if (before.revision) {
      check(record.revision >= before.revision && (before.hash === record.hash || record.revision > before.revision),
        'Increase the revision of each changed item and its document.');
    }
    if (before.path && before.path !== record.path) {
      moves.push({id:record.id, from:before.path, to:record.path});
    }
  }
  const identities = [...current.values()];
  const next = {revision:book.revision, moves, ...transitions(changes || {}, prior, current)};
  const history = [...(previous?.history || []), next];
  next.hash = fingerprint({bookId:book.id, source:book.source.sha256, files, approvals, identities, retired, history});
  return {history, identities, retired};
}

module.exports = {revisions, validateHistory};

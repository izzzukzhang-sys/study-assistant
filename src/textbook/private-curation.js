'use strict';

const PrivateCuration = (() => {
  const kind = 'study-desk-private-curation';
  const version = 1;
  const maxSize = 512 * 1024;
  const unsafeKey = new Set(['__proto__', 'constructor', 'prototype']);
  const isRecord = x => !!x && typeof x === 'object' && !Array.isArray(x) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(x));
  const isDigest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
  const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 12000;
  const validTree = (x, depth = 0) => {
    if (depth > 20) return false;
    if (x === null || typeof x === 'boolean') return true;
    if (typeof x === 'number') return Number.isFinite(x);
    if (typeof x === 'string') return x.length <= 12000;
    if (Array.isArray(x)) return x.length <= 1000 && x.every(v => validTree(v, depth + 1));
    return isRecord(x) && Object.keys(x).length <= 1000 &&
      Object.entries(x).every(([k,v]) => !unsafeKey.has(k) && validTree(v, depth + 1));
  };
  function read(raw, book) {
    if (typeof raw !== 'string' || raw.length > maxSize) throw Error('Choose a smaller private study pack.');
    if (!isDigest(book?.digest)) throw Error('Open the matching textbook first.');
    const pageCount = book.index?.pages?.length;
    if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw Error('Wait until the textbook has opened.');
    let pack;
    try { pack = JSON.parse(raw); } catch { throw Error('This file is not valid JSON.'); }
    if (!validTree(pack) || pack?.kind !== kind || pack?.schemaVersion !== version) {
      throw Error('This is not a supported private study pack.');
    }
    const editions = [pack.book1, pack.book2];
    if (editions.some(edition => !isRecord(edition) || !isDigest(edition.digest)) ||
        editions[0].digest === editions[1].digest) throw Error('The study pack has invalid source identities.');
    const edition = editions.findIndex(entry => entry.digest === book.digest);
    if (edition < 0) throw Error('This pack is for a different textbook PDF.');
    const active = editions[edition];
    if (edition === 0) {
      const page = n => Number.isSafeInteger(n) && n >= 1 && n <= pageCount;
      if (!isRecord(active.topics) || !isRecord(active.concepts) || !Array.isArray(active.readingLabels) ||
          !active.readingLabels.every(text) || !Array.isArray(active.additionalLinks) || !isRecord(active.study) ||
          !isRecord(active.study.passages) || !isRecord(active.study.goals) || !Array.isArray(active.study.connections) ||
          !isRecord(active.study.readingSummaries)) throw Error('The private study pack is missing required sections.');
      for (const [id,card] of Object.entries(active.concepts)) {
        if (!/^[a-z0-9-]+$/.test(id) || !isRecord(card) || !text(card.summary) ||
            !page(card.page ?? active.study.passages[id]?.page) ||
            (card.aliases !== undefined && (!Array.isArray(card.aliases) || !card.aliases.every(text)))) {
          throw Error('A curated card has no valid source page or text.');
        }
      }
      for (const topic of Object.values(active.topics)) {
        if (!isRecord(topic) || !text(topic.name) || !Array.isArray(topic.concepts) ||
            !topic.concepts.every(id => Object.hasOwn(active.concepts,id)) ||
            !Array.isArray(topic.readings) || !topic.readings.every(n => Number.isSafeInteger(n) &&
              n >= 1 && n <= active.readingLabels.length)) throw Error('A curated topic has broken references.');
      }
      for (const item of Object.values(active.study.passages)) {
        if (!isRecord(item) || !page(item.page) || !page(item.end ?? item.page)) {
          throw Error('A reading route cites a page outside the textbook.');
        }
      }
    } else if (!Array.isArray(active.topics) || !active.topics.every(t => Array.isArray(t) && text(t[0]) &&
      Array.isArray(t[1]) && t[1].every(row => Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] >= 1 &&
        row.slice(1).length === 3 && row.slice(1).every(text)))) {
      throw Error('The curated topic format is invalid.');
    }
    return active;
  }
  const storageKey = digest => 'study-assistant/private-curation/v1/' + digest;
  const active = new Map();
  let revision = 0;
  function activate(book, storage) {
    if (!book || active.has(book.digest)) return;
    try {
      const raw = storage?.getItem(storageKey(book.digest));
      if (raw) {
        active.set(book.digest, read(raw, book));
        revision++;
      }
    } catch { /* Invalid saved content is ignored. */ }
  }
  function install(raw, book, storage) {
    const data = read(raw, book);
    active.set(book.digest, data);
    revision++;
    try {
      if (!storage) return false;
      storage.setItem(storageKey(book.digest), raw);
      return true;
    } catch { return false; }
  }
  return {read,activate,install,forDigest:digest=>active.get(digest),revision:()=>revision};
})();

if (typeof module !== 'undefined') module.exports = PrivateCuration;

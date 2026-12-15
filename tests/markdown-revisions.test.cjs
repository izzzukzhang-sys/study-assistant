'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {revisions, validateHistory} = require('../src/reading/markdown-revisions.cjs');

function chapter(previous) {
  const revision = (previous?.revision || 0) + 1;
  const book = {
    id:'density', revision, source:{sha256:'d'.repeat(64)}, docId:'outline',
    docRevision:revision, outlineIds:['chapter','reading']
  };
  const items = [{
    id:'ratio', type:'equation', docId:'equations', docRevision:1, path:'equations.md',
    readingId:'reading', sectionId:'section', hash:'a'.repeat(64), revision:1
  }];
  const index = {items, links:[], steps:[]};
  const changes = previous && {baseRevision:previous.revision, baseHash:previous.history.at(-1).hash};
  return {book, items, index, previous, changes, files:{'book.md':String(revision).repeat(64)}};
}

function assemble(input) {
  const {book, files, approvals} = input;
  return {bookId:book.id, revision:book.revision, source:book.source.sha256, files, approvals, ...revisions(input)};
}

test('a path-only move preserves revisions, keeps the original independently verifiable and retries deterministically', () => {
  const original = assemble(chapter());
  const next = chapter(original);
  next.items[0].path = 'chapter/equations.md';
  const updated = assemble(next);
  assert.deepEqual(assemble(next), updated);
  assert.equal(original.history.length, 1);
  assert.equal(updated.history.length, 2);
  assert.deepEqual(updated.history[1].moves, [{id:'equations',from:'equations.md',to:'chapter/equations.md'}]);
  assert.notEqual(updated.history[1].hash, original.history[0].hash);
  validateHistory(original);
  validateHistory(updated);
  updated.files['book.md'] = 'e'.repeat(64);
  assert.throws(() => validateHistory(updated), /history/i);
});

test('stale, cross-edition or conflicting updates cannot inherit approval history', () => {
  const original = assemble(chapter());
  for (const change of [
    input => { delete input.changes; },
    input => { input.changes.baseRevision = 2; },
    input => { input.changes.baseHash = 'c'.repeat(64); },
    input => { input.book.revision = 3; },
    input => { input.book.id = 'another-edition'; },
    input => { input.book.source.sha256 = 'b'.repeat(64); },
    input => { input.items[0].type = 'concept'; },
    input => { input.items[0].hash = 'b'.repeat(64); },
    input => { input.items.push({...input.items[0]}); }
  ]) {
    const next = chapter(original);
    change(next);
    assert.throws(() => assemble(next), /revision|stale|edition|identity|duplicate/i, String(change));
  }
  const later = chapter(original);
  Object.assign(later.items[0], {revision:2, hash:'b'.repeat(64)});
  assert.throws(() => assemble(later), /revision/i);
  later.items[0].docRevision = 2;
  const edited = assemble(later);
  assert.throws(() => assemble(chapter(edited)), /revision/i);
  const orphan = chapter();
  orphan.book.revision = 2;
  assert.throws(() => assemble(orphan), /revision/i);
});

test('split and merge history pins exact transitions, retires old IDs and prevents recycling them later', () => {
  const first = assemble(chapter());
  const split = chapter(first);
  split.items[0].docRevision = 2;
  split.items[0].id = 'first-equation';
  split.items.push({...split.items[0], id:'second-equation', hash:'f'.repeat(64)});
  const pair = ['first-equation','second-equation'];
  split.changes.splits = [{from:'ratio', to:pair}];
  const second = assemble(split);
  assert.deepEqual(second.retired, ['ratio']);
  assert.deepEqual(second.history[1].splits, split.changes.splits);
  for (const bad of [
    {from:'unknown',to:pair}, {from:'ratio',to:pair.slice(1)},
    {from:'ratio',to:[pair[0],pair[0]]}, {from:'ratio',to:[pair[0],'unlisted']}
  ]) {
    split.changes.splits = [bad];
    assert.throws(() => assemble(split), /split|merge/i);
  }
  const merge = chapter(second);
  merge.items[0].docRevision = 3;
  assert.throws(() => assemble(merge), /retired/i);
  merge.items[0].id = 'combined';
  merge.changes.merges = [{from:pair,to:'combined'}];
  const third = assemble(merge);
  assert.deepEqual(third.history[2].merges, merge.changes.merges);
  assert.deepEqual(third.retired.slice().sort(), ['first-equation','ratio','second-equation']);
  const next = chapter(third);
  next.items[0].docRevision = 4;
  assert.throws(() => assemble(next), /retired/i);
  validateHistory(first);
  validateHistory(second);
});

test('edition-wide identities cover sections, documents, concepts and relationships as well as reading items', () => {
  const input = chapter();
  input.items[0].conceptId = 'density-concept';
  input.index.links.push({id:'ratio-uses-density'});
  const first = assemble(input);
  const next = chapter(first);
  const second = assemble(next);
  assert.deepEqual(second.retired.slice().sort(), ['density-concept','ratio-uses-density']);
  const third = chapter(second);
  third.items[0].docId = 'density-concept';
  assert.throws(() => assemble(third), /retired/i);
  const collision = chapter();
  collision.items[0].sectionId = 'reading';
  assert.throws(() => assemble(collision), /duplicate/i);
});

test('editing only a dependency approval invalidates history even when every Markdown file is unchanged', () => {
  const first = chapter();
  first.approvals = [{id:'ratio', dependencies:{unit:'f'.repeat(64)}}];
  const manifest = assemble(first);
  validateHistory(manifest);
  manifest.approvals[0].dependencies = {};
  assert.throws(() => validateHistory(manifest), /history/);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const BookIndex = require('../src/textbook/book-index.js');

const page = (text, terms=[], headings=[]) => ({text, terms, headings});

test('search ranks a definition of the whole query ahead of a compound-subject suffix', () => {
  for (const [term, otherSubject, definition] of [
    ['value', 'Expected value is the probability-weighted average.', 'Value is a measure of worth.'],
    ['returns', 'The central tendency of returns is the measure of reward.', 'Returns are the gains on an investment.'],
    ['risk', 'Geopolitical risk is the possibility of adverse political events.', 'Risk is a measure of uncertainty.'],
    ['momentum', 'Angularmomentum is a property of rotation.', 'Momentum is the product of mass and velocity.']
  ]) {
    const results = BookIndex.search([page(otherSubject), page(definition)], term, true);
    assert.deepEqual(results.map(result => [result.page, result.rank]), [[2,0],[1,2]]);
  }
});

test('search keeps questioned and rejected claims as matches without calling them definitions', () => {
  const pages = [
    page('It is not true that momentum is a scalar.'),
    page('The statement momentum is a scalar is false.'),
    page('Explain whether momentum is the same as energy.'),
    page('Momentum is a scalar?'),
    page('Momentum means no change.'),
    page('Momentum is the product of mass and velocity.')
  ];
  const results = BookIndex.search(pages, 'momentum', true);
  assert.equal(results.length, pages.length);
  assert.equal(results[0].page, 6);
  assert.deepEqual(results.filter(result => result.rank === 0).map(result => result.page), [6]);
});

test('definition search preserves headings without treating arbitrary prose lines as headings', () => {
  const pages = [
    page('Chapter 2 Motion Momentum is a vector.', ['momentum'], ['Chapter 2 Motion']),
    page('Momentum Momentum is a vector.', ['momentum'], ['Momentum']),
    page('It is not true that momentum is a scalar.', [], ['It is not true that'])
  ];
  const results = BookIndex.search(pages, 'momentum', true);
  assert.deepEqual(results.map(result => [result.page, result.rank]), [[1,0],[2,0],[3,2]]);
  assert.equal(results[1].position, pages[1].text.lastIndexOf('Momentum'));
});

test('a definition later on the same page supplies the excerpt in both sort modes', () => {
  const pages = [
    page('Momentum appears here. ' + 'Background discussion. '.repeat(20) + 'Momentum is a vector.'),
    page('Momentum appears in a calculation.', ['momentum']),
    page('The momentum is a measure of motion.')
  ];
  const explanationOrder = BookIndex.search(pages, 'momentum', true);
  const pageOrder = BookIndex.search(pages, 'momentum', false);
  assert.deepEqual(explanationOrder.map(result => result.page), [1,3,2]);
  assert.deepEqual(pageOrder.map(result => result.page), [1,2,3]);
  assert.equal(explanationOrder[0].position, pages[0].text.lastIndexOf('Momentum'));
  assert.equal(pageOrder[0].position, explanationOrder[0].position);
  assert.match(BookIndex.excerpt(pages[0].text, 'momentum', 120, pageOrder[0].position), /Momentum is a vector/);
});

test('search positions refer to the original page even when Unicode lowercasing changes its length', () => {
  const text = 'İ is a symbol. Momentum is the product of mass and velocity.';
  const [result] = BookIndex.search([page(text)], 'MOMENTUM', true);
  assert.equal(result.rank, 0);
  assert.equal(result.position, text.indexOf('Momentum'));
  assert.equal(text.slice(result.position, result.position + 'Momentum'.length), 'Momentum');
});

test('shared-term excerpts keep the full source context after Unicode case folding', () => {
  const text = 'İ ' + 'word '.repeat(12) + 'Momentum is a vector.';
  assert.equal(BookIndex.excerpt(text, 'momentum'), '…' + 'word '.repeat(11) + 'Momentum is a vector.');
});

test('pasted whitespace in a phrase matches normalized PDF text', () => {
  const text = 'Present value is the value of a future payment today.';
  const [result] = BookIndex.search([page(text)], '  PRESENT\n  VALUE  ', true);
  assert.deepEqual(result, {page:1, rank:0, position:0});
});

test('literal substrings and punctuation remain searchable in page order', () => {
  const pages = [page('Corporate costs use [rate]+ and a.b.'), page('Rate is a ratio.')];
  assert.deepEqual(BookIndex.search(pages, 'rate', false).map(result => result.page), [1,2]);
  assert.equal(BookIndex.search(pages, '[rate]+', true)[0].position, pages[0].text.indexOf('[rate]+'));
  assert.equal(BookIndex.search(pages, 'a.b', true)[0].position, pages[0].text.indexOf('a.b'));
  assert.deepEqual(BookIndex.search(pages, 'a*b', true), []);
  assert.deepEqual(BookIndex.search(pages, ' \n ', true), []);
});

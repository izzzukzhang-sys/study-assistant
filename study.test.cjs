const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planFor, passages } = require('./study.js');

test('the portfolio application is reached through the prerequisites this reader wants to review', () => {
  const pages = start => planFor('portfolio', start).map(id => passages[id].page);
  assert.deepEqual(pages('fundamentals'), [71, 431, 433, 47]);
  assert.deepEqual(pages('discounting'), [431, 433, 47]);
  assert.deepEqual(pages('application'), [47]);
});

test('starting at the dividend application leaves its earlier explanations available separately', () => {
  assert.deepEqual(planFor('valuation', 'application'), ['yield']);
  assert.deepEqual(planFor('valuation', 'fundamentals'), ['income', 'dividends', 'yield']);
});

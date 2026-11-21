const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planFor, passages } = require('./study.js');
const index = require('./book-index.js');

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

test('an explanation later in the book surfaces before an earlier mention, with both pages available', () => {
  const pages=[
    {text:'We use momentum in this calculation.',terms:[],headings:[]},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum'],headings:[]}
  ];
  assert.deepEqual(index.search(pages,'momentum',true).map(r=>[r.page,r.rank]),[[2,0],[1,2]]);
  assert.deepEqual(index.search(pages,'momentum',false).map(r=>r.page),[1,2]);
});

test('a textbook without an outline or chapter headings keeps the last and opening pages accessible', () => {
  const pages=Array.from({length:23},(_,i)=>({text:'Text on page '+(i+1),terms:[],headings:[]}));
  const groups=index.makeSections(pages,[]);
  assert.deepEqual(groups.map(g=>[g.page,g.end]),[[1,10],[11,20],[21,23]]);
  const book=index.catalog({groups,pages,links:[]});
  assert.deepEqual(planFor('group-2','begin',book),['section-2-0']);
  assert.equal(book.passages['section-2-0'].end,23);
});

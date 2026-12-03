const { test } = require('node:test');
const assert = require('node:assert/strict');
const BookIndex = require('../src/textbook/book-index.js');
const { planFor } = require('../src/reading/study.js');

function book(records, outline) {
  const pages = records.map(record => ({terms:[], headings:[], ...record}));
  const groups = BookIndex.makeSections(pages, outline);
  return {pages, groups, links:BookIndex.mapConnections(pages, groups)};
}

function sharedPage(text='1.1 Background: Some context. 1.2 Momentum: Momentum is a vector.') {
  return book([
    {text:'Use momentum in this calculation.'},
    {text, terms:['momentum']}
  ], [
    {title:'Applications', page:1, children:[]},
    {title:'Motion', page:2, children:[
      {title:'1.1 Background', page:2}, {title:'1.2 Momentum', page:2}
    ]}
  ]);
}

test('term links and candidate explanations assign a shared-page definition to its own passage', () => {
  const index = sharedPage();
  assert.deepEqual(index.links.map(({from,to,term,fromPage,toPage}) => ({from,to,term,fromPage,toPage})), [
    {from:'section-0-0', to:'section-1-1', term:'momentum', fromPage:1, toPage:2}
  ]);
  const [explanation] = BookIndex.suggestExplanations(index,'section-0-0');
  assert.equal(explanation.to,'section-1-1');
  assert.equal(index.pages[1].text.slice(explanation.toPosition),'Momentum is a vector.');
});

test('catalog previews and emphasized terms stop at the next passage heading', () => {
  const catalog = BookIndex.catalog(sharedPage());
  assert.equal(catalog.passages['section-1-0'].task,'1.1 Background: Some context.');
  assert.deepEqual(catalog.passages['section-1-0'].terms,[]);
  assert.equal(catalog.passages['section-1-1'].task,'1.2 Momentum: Momentum is a vector.');
  assert.deepEqual(catalog.passages['section-1-1'].terms,['momentum']);
});

test('ambiguous shared-page headings preserve navigation without attributing their text', () => {
  const index = sharedPage('Momentum is a vector.'), catalog = BookIndex.catalog(index);
  assert.deepEqual(index.links,[]);
  assert.deepEqual(BookIndex.suggestExplanations(index,'section-0-0'),[]);
  assert.deepEqual(planFor('group-1','begin',catalog),['section-1-0','section-1-1']);
  assert.deepEqual(planFor('group-1','at-1',catalog),['section-1-1']);
  for (const id of ['section-1-0','section-1-1']) {
    assert.doesNotMatch(catalog.passages[id].task,/Momentum is a vector/);
    assert.match(catalog.passages[id].task,/Open the PDF/);
    assert.deepEqual(catalog.passages[id].terms,[]);
    assert.equal(catalog.passages[id].page,2);
  }
});

test('term links do not treat a known compound phrase as a separate suffix across vocabulary batches', () => {
  const index = book([
    {text:'We use expected value in this example.', terms:[
      'value', 'expected value', ...Array.from({length:399},(_,i)=>'filler'+String(i).padStart(3,'0'))
    ]},
    {text:'Value is a measure of worth.', terms:['value']}
  ], [
    {title:'Applications', page:1, children:[]}, {title:'Definitions', page:2, children:[]}
  ]);
  assert.deepEqual(index.links,[]);
  assert.deepEqual(BookIndex.suggestExplanations(index,'section-0-0'),[]);
  assert.deepEqual(BookIndex.catalog(index).passages['section-0-0'].terms,['expected value']);
});

test('a continuing passage owns text before a later heading on the same page', () => {
  const index = book([
    {text:'1.1 Background: Begin the application.'},
    {text:'Use momentum here. 1.2 Energy: Consider other material.', terms:['momentum']},
    {text:'Momentum is a vector.', terms:['momentum']}
  ], [
    {title:'Applications', page:1, children:[
      {title:'1.1 Background', page:1}, {title:'1.2 Energy', page:2}
    ]},
    {title:'Definitions', page:3, children:[]}
  ]);
  index.groups[0].sections[0].end=2;
  index.links=BookIndex.mapConnections(index.pages,index.groups);
  assert.deepEqual(index.links.map(({from,to,fromPage,toPage})=>({from,to,fromPage,toPage})), [
    {from:'section-0-0',to:'section-1-0',fromPage:2,toPage:3}
  ]);
  const catalog = BookIndex.catalog(index);
  assert.deepEqual(catalog.passages['section-0-0'].terms,['momentum']);
  assert.deepEqual(catalog.passages['section-0-1'].terms,[]);
  assert.equal(BookIndex.suggestExplanations(index,'section-0-0')[0].fromPage,2);
  assert.deepEqual(BookIndex.suggestExplanations(index,'section-0-1'),[]);
});

test('a term in both owned passages retains both connections and exact explanation citation', () => {
  const index = sharedPage('1.1 Background: Use momentum in a sketch. 1.2 Momentum: Momentum is a vector.');
  assert.deepEqual(index.links.map(({to})=>to),['section-1-0','section-1-1']);
  const [explanation] = BookIndex.suggestExplanations(index,'section-0-0');
  assert.equal(explanation.to,'section-1-1');
  assert.equal(explanation.toPosition,index.pages[1].text.lastIndexOf('Momentum'));
  const catalog = BookIndex.catalog(index);
  assert.deepEqual(catalog.passages['section-1-0'].terms,['momentum']);
  assert.deepEqual(catalog.passages['section-1-1'].terms,['momentum']);
});

test('term-link citations retain original offsets for both later passages on shared pages', () => {
  const background = 'Further details about the earlier passage. '.repeat(8);
  const index = book([
    {text:'1.1 Sketch: Use momentum in a sketch. '+background+'1.2 Calculation: İ. Apply momentum to the calculation.'},
    {text:'2.1 Background: Compare momentum briefly. '+background+'2.2 Definition: Momentum is a vector.', terms:['momentum']}
  ], [
    {title:'Applications', page:1, children:[
      {title:'1.1 Sketch', page:1}, {title:'1.2 Calculation', page:1}
    ]},
    {title:'Motion', page:2, children:[
      {title:'2.1 Background', page:2}, {title:'2.2 Definition', page:2}
    ]}
  ]);
  const link = index.links.find(({from,to})=>from==='section-0-1' && to==='section-1-1');
  assert.ok(link);
  assert.equal(link.fromPosition,index.pages[0].text.lastIndexOf('momentum'));
  assert.equal(link.toPosition,index.pages[1].text.lastIndexOf('Momentum'));
  assert.match(BookIndex.excerpt(index.pages[0].text,link.term,260,link.fromPosition),/Apply momentum to the calculation/);
  assert.match(BookIndex.excerpt(index.pages[1].text,link.term,260,link.toPosition),/Momentum is a vector/);
});

test('short bookmark names own their extracted heading numbers and stop before the next one', () => {
  const index = book([
    {text:'1.1 Background: Some context. 1.2 Momentum: Momentum is a vector.', terms:['momentum']}
  ], [{title:'Motion',page:1,children:[
    {title:'Background',page:1}, {title:'Momentum',page:1}
  ]}]);
  const catalog = BookIndex.catalog(index);
  assert.equal(catalog.passages['section-0-0'].task,'1.1 Background: Some context.');
  assert.equal(catalog.passages['section-0-1'].task,'1.2 Momentum: Momentum is a vector.');
});

test('a later search hit resolves to its owned passage and heading', () => {
  const index = sharedPage('1.1 Background: Use momentum briefly. 1.2 Momentum: Some context. Momentum is a vector.');
  const hit = BookIndex.search(index.pages,'momentum',true)[0];
  assert.equal(hit.rank,0);
  assert.equal(hit.position,index.pages[1].text.lastIndexOf('Momentum'));
  assert.equal(BookIndex.sectionAt(index,hit.page,hit.position)?.id,'section-1-1');
  assert.equal(BookIndex.sectionAt(index,2,index.pages[1].text.indexOf('1.2'))?.id,'section-1-1');
  assert.equal(BookIndex.sectionAt(index,2,index.pages[1].text.indexOf('momentum'))?.id,'section-1-0');
});

test('a search hit with ambiguous passage boundaries remains a page result', () => {
  const index = sharedPage('Momentum is a vector.');
  const hit = BookIndex.search(index.pages,'momentum',true)[0];
  assert.equal(hit.page,2);
  assert.equal(BookIndex.sectionAt(index,hit.page,hit.position),null);
  assert.equal(BookIndex.sectionAt(index,9,0),null);
  assert.equal(BookIndex.sectionAt(index,1,-1),null);
  assert.equal(BookIndex.sectionAt(index,1,index.pages[0].text.length),null);
});

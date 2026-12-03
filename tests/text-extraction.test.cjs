const { test } = require('node:test');
const assert = require('node:assert/strict');
const BookIndex = require('../src/textbook/book-index.js');

function glyph(str, x, y, width, hasEOL = false) {
  return {str, width, height:10, transform:[10,0,0,10,x,y], hasEOL};
}

test('a numbered equation with stacked operands points to the printed equation, retaining the surrounding prose', () => {
  const items = [
    glyph('Use the relation D = εE.',100,345,100,true),
    glyph('Thus we obtain: ',290,322,35), glyph('',359,310,0,true),
    glyph('D',359,310,8), glyph('(r) =',367,310,24),
    glyph('q',402,317,4), glyph('',395,303,0,true),
    glyph('4',395,303,5), glyph('πr',400,303,10), glyph('2',410,306,4),
    {...glyph('(5.51)',461,310,24,true), fontName:'bold'}, glyph('Restore the direction.',290,289,100,true)
  ];
  const page = BookIndex.pageRecord(items,new Set(['bold']));
  assert.equal(page.text,
    'Use the relation D = εE. Thus we obtain: D(r) [see Eq. (5.51) in the original] Restore the direction.');
  assert.equal(BookIndex.search([page],'(5.51)',false)[0].position,page.text.indexOf('(5.51)'));
  assert.ok(![...page.terms,...page.headings].some(value => value.includes('in the original')));
});

test('linear equations, footnote marks and a number in a different column stay searchable verbatim', () => {
  const read = items => BookIndex.pageRecord(items,new Set()).text;
  const linear = [glyph('F = ',10,100,20),glyph('ma ',32,100,15),glyph('(2)',85,100,10,true)];
  assert.equal(read(linear),'F = ma (2)');
  const numbered = [glyph('x = ',10,100,20),glyph('q',35,107,8),glyph(' k ',60,93,8),glyph('(3)',90,100,10,true)];
  assert.equal(read(numbered),'x = q k (3)');
  const otherColumn = [glyph('x = ',10,100,20),glyph('q',40,107,8),glyph(' ab ',35,93,19),glyph('(3)',300,100,10,true)];
  assert.equal(read(otherColumn),'x = q ab (3)');
  const unnumbered = [glyph('x = ',10,100,20),glyph('q',40,107,8),glyph(' ab',35,93,19)];
  assert.equal(read(unnumbered),'x = q ab');
  assert.equal(read([...unnumbered,glyph(' (3) is cited in prose.',80,100,100,true)]),'x = q ab (3) is cited in prose.');
  const leftOfSign = [glyph('a + b = ',10,100,50),glyph('q',25,107,8),glyph(' ab ',26,93,19),glyph('(3)',85,100,10,true)];
  assert.equal(read(leftOfSign),'a + b = q ab (3)');
  assert.equal(read(linear.map(({str,hasEOL}) => ({str,hasEOL}))),'F = ma (2)');
});

test('a base with stacked subscript and superscript stays in the indexed equation', () => {
  for (const base of [
    [glyph('A = ',10,100,20), glyph('x',32,100,5)],
    [glyph('A = x',10,100,27)]
  ]) {
    const items = [
      ...base, glyph('i',37,95,3), glyph('2',37,105,4),
      glyph(' + y ',42,100,18), glyph('(4)',86,100,10,true),
      glyph('This is the next sentence.',10,80,100,true)
    ];
    const page = BookIndex.pageRecord(items,new Set());
    assert.equal(page.text,'A = xi2 + y (4) This is the next sentence.');
    assert.equal(BookIndex.search([page],'+ y',false)[0].position,page.text.indexOf('+ y'));
  }
});

function indexedPages(pages, outline) {
  const records = pages.map(page => ({ terms: [], headings: [], ...page }));
  const groups = BookIndex.makeSections(records, outline);
  return { pages: records, groups, links: BookIndex.mapConnections(records, groups) };
}

test('unbolded learning objectives and worked examples identify complete, cited terms', () => {
  const Engine = require('../src/notebook/notebook-engine.js');
  const pages = [
    {text:'Learning objective: Calculate and interpret the real exchange rate given two price levels. Real data vary.', terms:['real']},
    {text:'Worked example: Compute portfolio variance using the asset weights.'}
  ];
  const outline = [{title:'Prices',page:1,children:[]},{title:'Risk',page:2,children:[]}];
  const index = indexedPages(pages,outline);
  const terms = BookIndex.vocabulary(index).terms;
  for (const [name, page] of [['real exchange rate',1],['portfolio variance',2]]) {
    assert.equal(terms.get(name).uses[0].page,page);
    const concept = Engine.seed(index,page-1).find(item=>item.title.toLowerCase()===name);
    assert.ok(concept.evidence.some(item=>item.page===page && item.quote.includes(name)));
    assert.ok(BookIndex.catalog(index).passages[terms.get(name).uses[0].id].terms.includes(name));
  }
  assert.equal(terms.has('real'),false);
  assert.ok(!Engine.seed(index).some(entry=>entry.title.toLowerCase()==='real'));
  pages[0].text += ' Real means adjusted for the price level.';
  const supported = indexedPages(pages,outline);
  assert.equal(BookIndex.vocabulary(supported).terms.get('real').definition.page,1);
  assert.ok(Engine.seed(supported,0).some(entry=>entry.title.toLowerCase()==='real'));
});

test('a definition in ordinary prose supplies vocabulary and a cited explanation in another chapter', () => {
  const index = indexedPages([
    { text: 'We examine extinction during the experiment.' },
    { text: 'The results vary. Extinction is the gradual weakening of a conditioned response. This is a change. Repetition is a reward? The claim that feedback is a reward is false. An example is the bell. The difference is the delay.' }
  ], [{ title: 'Experiments', page: 1, children: [] }, { title: 'Learning', page: 2, children: [] }]);
  const {terms} = BookIndex.vocabulary(index);
  assert.deepEqual([...terms.keys()], ['extinction']);
  assert.equal(terms.get('extinction').definition.page, 2);
  assert.deepEqual(BookIndex.suggestExplanations(index, 'section-0-0').map(s => [s.term,s.fromPage,s.toPage]),
    [['extinction',1,2]]);
  assert.ok(index.links.some(link => link.term === 'extinction'));
});

test('a stated definition takes precedence over a use-based meaning and a mention leaves a gap', () => {
  const pages = [
    {text:'We use thermal lag to measure the delay between heating and expansion. We record the sample label, too.', terms:['sample label']},
    {text:'Thermal lag is the delay in the response to a temperature change.'}
  ];
  const outline = [{title:'Measurement',page:1,children:[]},{title:'Glossary',page:2,children:[]}];
  const partial = indexedPages([pages[0]],outline.slice(0,1));
  const inferred = BookIndex.meaning(partial,'thermal lag');
  assert.equal(inferred.kind,'inferred');
  assert.equal(inferred.page,1);
  assert.match(inferred.interpretation,/thermal lag is used to measure the delay/);
  assert.equal(inferred.quote,pages[0].text.split(' We record')[0]);
  assert.equal(BookIndex.meaning(partial,'sample label').kind,'gap');
  const full = indexedPages(pages,outline);
  const explicit = BookIndex.meaning(full,'thermal lag','section-0-0');
  assert.equal(explicit.kind,'stated');
  assert.equal(explicit.page,2);
  assert.equal(explicit.quote,pages[1].text);
});

test('a sourced alias chain and a repeated definition lead to one concept and retain the source pages', () => {
  const index = indexedPages([
    {text:'Heat flux (HF) is the energy flow across a surface per unit time.'},
    {text:'HF is also called surface energy flow. Surface energy flow is the energy flow across a surface per unit time.'},
    {text:'We measured surface energy flow on the same apparatus.'}
  ], [1,2,3].map(page=>({title:'Chapter '+page,page,children:[]})));
  const {terms,resolve} = BookIndex.vocabulary(index);
  const entry = terms.get('heat flux');
  assert.equal(terms.size,1);
  assert.deepEqual(entry.aliases,['HF','surface energy flow']);
  assert.deepEqual(entry.uses.map(use=>use.page),[1,2,3]);
  assert.equal(resolve('hf'),entry);
  assert.equal(resolve('surface energy flow'),entry);
  assert.equal(BookIndex.meaning(index,'surface energy flow','section-1-0').page,2);
});

test('calculation prose links cited inputs and explicit operations while ordinary plurals share their concept', () => {
  const index = indexedPages([
    {text:'Covariance is a measure of joint variability. Variance is a measure of dispersion. '+
      'The formula is: The standard deviation is the square root of the variance. '+
      'Portfolio risk is calculated using covariances between pairs of returns and the variances of individual returns.',
      terms:['portfolio risk','covariances','variances','standard deviation','measurement']}
  ],[{title:'Risk',page:1,children:[]}]);
  const {terms,resolve} = BookIndex.vocabulary(index);
  assert.equal(resolve('covariances'),terms.get('covariance'));
  assert.equal(resolve('variances'),terms.get('variance'));
  const inputs = terms.get('portfolio risk').relations;
  assert.deepEqual(inputs.map(edge=>[edge.to,edge.label,edge.page]),[
    ['covariance','is calculated using',1],['variance','is calculated using',1]
  ]);
  const [operation] = terms.get('standard deviation').relations;
  assert.equal(operation.to,'variance');
  assert.match(operation.quote,/square root of the variance/);
});

test('bookmark ranges retain a section continuation before the next heading on a later page', () => {
  const index = indexedPages([
    { text: '1.1 Background: Begin with the worked example.', headings: ['1.1 Background'] },
    { text: 'Apply momentum to the continuing calculation. 1.2 Energy: Consider a different quantity.', terms: ['momentum'], headings: ['1.2 Energy'] },
    { text: 'Momentum is the product of mass and velocity.', terms: ['momentum'] }
  ], [
    { title: 'Applications', page: 1, children: [
      { title: '1.1 Background', page: 1 }, { title: '1.2 Energy', page: 2 }
    ] },
    { title: 'Definitions', page: 3, children: [] }
  ]);
  const hit = BookIndex.search(index.pages, 'momentum', false)[0];
  assert.equal(hit.page, 2);
  assert.equal(BookIndex.sectionAt(index, hit.page, hit.position)?.id, 'section-0-0');
  assert.equal(index.groups[0].sections[0].end, 2);
  assert.equal(BookIndex.suggestExplanations(index, 'section-0-0')[0]?.fromPage, 2);
  assert.ok(index.links.some(link => link.from === 'section-0-0' && link.fromPage === 2));
});

test('a chapter continuation before the next chapter heading stays in the earlier chapter', () => {
  const index = indexedPages([
    { text: 'Chapter 1 Motion: Begin with the worked example.', headings: ['Chapter 1 Motion'] },
    { text: 'Apply momentum to the continuing calculation. Chapter 2 Energy: Consider a different quantity.', terms: ['momentum'], headings: ['Chapter 2 Energy'] },
    { text: 'Chapter 3 Definitions: Momentum is the product of mass and velocity.', terms: ['momentum'], headings: ['Chapter 3 Definitions'] }
  ], [
    { title: 'Chapter 1 Motion', page: 1, children: [] },
    { title: 'Chapter 2 Energy', page: 2, children: [] },
    { title: 'Chapter 3 Definitions', page: 3, children: [] }
  ]);
  const hit = BookIndex.search(index.pages, 'momentum', false)[0];
  assert.equal(BookIndex.sectionAt(index, hit.page, hit.position)?.id, 'section-0-0');
  assert.equal(index.groups[0].end, 2);
  assert.equal(index.groups[0].sections[0].end, 2);
  assert.equal(BookIndex.sectionAt(index, 2, index.pages[1].text.indexOf('Energy:'))?.id, 'section-1-0');
});

test('a chapter boundary stops its preceding child before the new chapter preface and first child', () => {
  const index = indexedPages([
    { text: '1.1 Background: Begin with a worked example.', headings: ['1.1 Background'] },
    { text: 'Continue momentum here. Chapter 2 Energy: A chapter preface. 2.1 Definitions: Energy is a useful quantity.',
      terms: ['momentum', 'energy'], headings: ['Chapter 2 Energy', '2.1 Definitions'] }
  ], [
    { title: 'Chapter 1 Motion', page: 1, children: [
      { title: '1.1 Background', page: 1 }, { title: 'Outside the preceding chapter', page: 2 }
    ] },
    { title: 'Chapter 2 Energy', page: 2, children: [{ title: '2.1 Definitions', page: 2 }] }
  ]);
  const lookup = term => BookIndex.sectionAt(index, 2, index.pages[1].text.indexOf(term))?.id;
  assert.equal(lookup('momentum'), 'section-0-0');
  assert.equal(lookup('Chapter 2 Energy'), undefined);
  assert.equal(lookup('A chapter preface'), undefined);
  assert.equal(lookup('2.1 Definitions'), 'section-1-0');
  assert.deepEqual(index.groups[0].sections.map(section => section.name), ['1.1 Background']);
  assert.deepEqual(BookIndex.catalog(index).passages['section-0-0'].terms, ['momentum']);
});

test('a next-page heading at the beginning keeps the preceding page range closed', () => {
  const index = indexedPages([
    { text: '1.1 Background: Apply momentum in the example.' },
    { text: '1.2 Energy: Consider energy instead.', headings: ['1.2 Energy'] }
  ], [{ title: 'Applications', page: 1, children: [
    { title: '1.1 Background', page: 1 }, { title: '1.2 Energy', page: 2 }
  ] }]);
  assert.equal(index.groups[0].sections[0].end, 1);
  assert.equal(BookIndex.sectionAt(index, 2, 0)?.id, 'section-0-1');
});

test('an unresolved next heading does not expand the preceding passage range', () => {
  const index = indexedPages([
    { text: '1.1 Background: Begin with a worked example.' },
    { text: 'A page whose bookmark heading cannot be identified in its text.' }
  ], [{ title: 'Applications', page: 1, children: [
    { title: '1.1 Background', page: 1 }, { title: '1.2 Energy', page: 2 }
  ] }]);
  assert.equal(index.groups[0].sections[0].end, 1);
});

test('a child heading cannot establish a missing parent chapter boundary', () => {
  const index = indexedPages([
    { text: '1.1 Background: Begin with a worked example.' },
    { text: 'Unassigned chapter introduction. 2.1 Definitions: Energy is a useful quantity.', headings: ['2.1 Definitions'] }
  ], [
    { title: 'Chapter 1 Motion', page: 1, children: [{ title: '1.1 Background', page: 1 }] },
    { title: 'Chapter 2 Energy', page: 2, children: [{ title: '2.1 Definitions', page: 2 }] }
  ]);
  assert.equal(index.groups[0].end, 1);
  assert.equal(BookIndex.sectionAt(index, 2, 0), null);
  assert.equal(BookIndex.sectionAt(index, 2, index.pages[1].text.indexOf('2.1 Definitions'))?.id, 'section-1-0');
});

test('a continued section can cite a definition in the next section on its shared boundary page', () => {
  const index = indexedPages([
    { text: '1.1 Applications: Use momentum in this calculation.', headings: ['1.1 Applications'] },
    { text: 'Continue the worked calculation. 1.2 Definition: Momentum is a vector.', terms: ['momentum'], headings: ['1.2 Definition'] }
  ], [{ title: 'Motion', page: 1, children: [
    { title: '1.1 Applications', page: 1 }, { title: '1.2 Definition', page: 2 }
  ] }]);
  assert.equal(index.groups[0].sections[0].end, 2);
  const [suggestion] = BookIndex.suggestExplanations(index, 'section-0-0');
  assert.ok(suggestion, 'The neighboring section remains an outside explanation even on a shared page');
  assert.equal(suggestion.fromPage, 1);
  assert.equal(suggestion.toPage, 2);
  assert.equal(suggestion.to, 'section-0-1');
  assert.equal(BookIndex.sectionAt(index, suggestion.toPage, suggestion.toPosition)?.id, suggestion.to);
});

test('different sections on one page can cite each other when their heading ownership is proven', () => {
  const index = indexedPages([
    { text: '1.1 Applications: Use momentum here. 1.2 Definition: Momentum is a vector.', terms: ['momentum'], headings: ['1.1 Applications', '1.2 Definition'] }
  ], [{ title: 'Motion', page: 1, children: [
    { title: '1.1 Applications', page: 1 }, { title: '1.2 Definition', page: 1 }
  ] }]);
  const [suggestion] = BookIndex.suggestExplanations(index, 'section-0-0');
  assert.ok(suggestion);
  assert.equal(suggestion.fromPage, 1);
  assert.equal(suggestion.toPage, 1);
  assert.equal(suggestion.to, 'section-0-1');
  assert.equal(BookIndex.sectionAt(index, 1, suggestion.fromPosition)?.id, 'section-0-0');
  assert.equal(BookIndex.sectionAt(index, 1, suggestion.toPosition)?.id, 'section-0-1');
});

test('a definition in the current continuation still suppresses a neighboring-section detour', () => {
  const index = indexedPages([
    { text: '1.1 Applications: Use momentum in this calculation.', headings: ['1.1 Applications'] },
    { text: 'Momentum is a vector. 1.2 Definition: Momentum is the product of mass and velocity.', terms: ['momentum'], headings: ['1.2 Definition'] }
  ], [{ title: 'Motion', page: 1, children: [
    { title: '1.1 Applications', page: 1 }, { title: '1.2 Definition', page: 2 }
  ] }]);
  assert.deepEqual(BookIndex.suggestExplanations(index, 'section-0-0'), []);
});

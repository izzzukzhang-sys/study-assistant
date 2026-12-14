const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planFor } = require('../src/reading/study.js');
const index = require('../src/textbook/book-index.js');

// Original dependency graph, independent of the optional private material.
const routes={passages:{first:{page:3,requires:[]},middle:{page:6,requires:['first']},end:{page:9,requires:['middle']}},
goals:{review:{target:'end',starts:{first:{known:[]},middle:{known:['first']},end:{known:['first','middle']}}}}};
test('a route visits prerequisites before the application',()=>{
  const pages=start=>planFor('review',start,routes).map(id=>routes.passages[id].page);
  assert.deepEqual(pages('first'),[3,6,9]);
  assert.deepEqual(pages('middle'),[6,9]);
  assert.deepEqual(pages('end'),[9]);
});
test('an extracted route starts at the selected section',()=>{
  const book={goals:{chapter:{sections:['a','b','c'],starts:{b:{offset:1}}}}};
  assert.deepEqual(planFor('chapter','b',book),['b','c']);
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

test('a reading route skips review sections while preserving later starting points', () => {
  const names=['Module 1.1: Motion','Key Concepts','Chapter Review','Module 1.2: Energy','Module Quiz 1.2','Answer Key for Module Quizzes'];
  const pages=names.map(text=>({text,terms:[],headings:[]}));
  const groups=index.makeSections(pages, [{
    title:'Reading 1 Mechanics',page:1,
    children:names.flatMap((title,j)=>j===2 ? [] : [{
      title,page:j+1,children:j===1 ? [{title:names[2],page:3,children:[]}] : []
    }])
  }]);
  const book=index.catalog({groups,pages,links:[]});
  assert.deepEqual(Object.keys(book.goals['group-0'].starts),['begin','at-3']);
  assert.deepEqual(planFor('group-0','begin',book),['section-0-0','section-0-3']);
  assert.deepEqual(planFor('group-0','at-3',book),['section-0-3']);
  assert.equal(book.passages['section-0-5'].page,6);
});

function explanationBook(records, outline) {
  const pages = records.map(record => ({terms:[], headings:[], ...record}));
  const groups = index.makeSections(pages, outline || records.map((record,i) => ({
    title:record.title || 'Chapter '+(i+1)+' Applications', page:i+1, children:[]
  })));
  return {pages, groups, links:[]};
}

test('a plain first use gets a cited later explanation without changing the reading plan', () => {
  const book = explanationBook([
    {text:'We use momentum in this calculation.'},
    {text:'Momentum is the product of mass and velocity.', terms:['momentum']}
  ]);
  const catalog = index.catalog(book), before = planFor('group-0','begin',catalog);
  const [suggestion] = index.suggestExplanations(book,'section-0-0');
  assert.equal(suggestion.term,'momentum');
  assert.equal(suggestion.fromPage,1);
  assert.equal(suggestion.toPage,2);
  assert.equal(suggestion.to,'section-1-0');
  assert.equal(book.pages[0].text.slice(suggestion.fromPosition,suggestion.fromPosition+8),'momentum');
  assert.equal(book.pages[1].text.slice(suggestion.toPosition),'Momentum is the product of mass and velocity.');
  assert.match(suggestion.reason,/may help explain/);
  assert.deepEqual(planFor('group-0','begin',catalog),before);
  assert.deepEqual(catalog.passages['section-0-0'].requires,[]);
});

test('shared terms, negations, and matches embedded in longer words are not explanations', () => {
  const book = explanationBook([
    {text:'Consider angularmomentum, corporate costs, and caféflux.'},
    {text:'Momentum is the product of mass and velocity. Rate is a ratio. Flux means flow.',terms:['momentum','rate','flux']},
    {text:'Momentum is conserved here. Rate is not a measure of momentum. Flux means no change.'},
    {text:'We compare entropy across systems.', terms:['entropy']},
    {text:'Entropy is conserved in this example.',terms:['entropy']}
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  assert.deepEqual(index.suggestExplanations(book,'section-3-0'),[]);
  const mentionsOnly = explanationBook([
    book.pages[2],
    {text:'Momentum, rate, and flux occur in this calculation.'}
  ]);
  mentionsOnly.pages[0].terms=['momentum','rate','flux'];
  assert.deepEqual(index.suggestExplanations(mentionsOnly,'section-1-0'),[]);
});

test('an explanation already present anywhere in the current section prevents an unnecessary detour', () => {
  const book = explanationBook([
    {text:'We use momentum here.'},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum']},
    {text:'Momentum means mass times velocity.',terms:['momentum']}
  ],[
    {title:'Chapter 1 Motion',page:1,children:[]},
    {title:'Chapter 2 Review',page:3,children:[]}
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
});

test('a title supplies vocabulary for a later explanation within the same chapter', () => {
  const book = explanationBook([
    {text:'Use momentum to compare these collisions.'},
    {text:'Momentum appears in several examples. '+ 'Background discussion. '.repeat(20)+
      'Momentum is defined as the product of mass and velocity.'}
  ],[{title:'Chapter 1 Motion',page:1,children:[
    {title:'Collisions',page:1}, {title:'Momentum',page:2}
  ]}]);
  const [suggestion] = index.suggestExplanations(book,'section-0-0');
  assert.equal(suggestion.to,'section-0-1');
  assert.equal(suggestion.toPosition,book.pages[1].text.lastIndexOf('Momentum'));
  const quote = index.excerpt(book.pages[1].text,suggestion.term,260,suggestion.toPosition);
  assert.match(quote,/Momentum is defined as the product/);
  assert.deepEqual(index.suggestExplanations(book,'section-0-1'),[]);
});

test('contents and answer keys are neither recommendation sources nor destinations', () => {
  const book = explanationBook([
    {text:'Momentum means mass times velocity.',terms:['momentum'],title:'Answer key'},
    {text:'Use momentum to compare collisions.'},
    {text:'Momentum is the product of mass and velocity.',title:'Table of contents'},
    {text:'Momentum appears here too.',title:'Index'}
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-1-0'),[]);
  assert.deepEqual(index.suggestExplanations(book,'section-3-0'),[]);
});

test('suggestions choose one nearby explanation per term, retain earlier sources, and stay bounded', () => {
  const book = explanationBook([
    {text:'Momentum means mass times velocity.',terms:['momentum']},
    {text:'Compare momentum, energy, velocity, and force.'},
    {text:'Momentum is the product of mass and velocity. Energy is a conserved quantity. Velocity is a vector. Force is a vector.',
      terms:['momentum','energy','velocity','force']}
  ]);
  const suggestions = index.suggestExplanations(book,'section-1-0');
  assert.deepEqual(suggestions.map(s=>s.term),['momentum','energy','velocity']);
  assert.equal(suggestions[0].toPage,1);
  assert.equal(new Set(suggestions.map(s=>s.term)).size,3);
});

test('books with no definitions or no vocabulary stay independent from a cached book', () => {
  const withExplanation = explanationBook([
    {text:'Use momentum here.'},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum']}
  ]);
  const withoutExplanation = explanationBook([
    {text:'Use momentum here.',terms:['momentum']},
    {text:'Momentum is conserved here.',terms:['momentum']}
  ]);
  assert.equal(index.suggestExplanations(withExplanation,'section-0-0').length,1);
  assert.deepEqual(index.suggestExplanations(withoutExplanation,'section-0-0'),[]);
  assert.deepEqual(index.suggestExplanations(explanationBook([{text:''}]),'section-0-0'),[]);
  assert.deepEqual(index.suggestExplanations(withExplanation,'missing'),[]);
  assert.equal(index.suggestExplanations(withExplanation,'section-0-0').length,1);
});

test('a definition on a shared bookmark page belongs to its own heading', () => {
  const book = explanationBook([
    {text:'Use momentum in this application.'},
    {text:'1.1 Background: Some context. 1.2 Momentum: Momentum is the product of mass and velocity.',terms:['momentum']}
  ],[{title:'Chapter 1 Motion',page:1,children:[
    {title:'Application',page:1}, {title:'Background',page:2}, {title:'Momentum',page:2}
  ]}]);
  const [suggestion] = index.suggestExplanations(book,'section-0-0');
  assert.equal(suggestion.to,'section-0-2');
  assert.equal(suggestion.toPosition,book.pages[1].text.lastIndexOf('Momentum'));
  assert.deepEqual(index.suggestExplanations(book,'section-0-1'),[]);
});

for (const sentence of [
  'It is not true that momentum is a scalar.',
  'The statement momentum is a scalar is false.',
  'Explain whether momentum is the same as energy.'
]) {
  test('a disputed or questioned formulation is not an explanation: '+sentence, () => {
    const book = explanationBook([
      {text:'Use momentum in this application.'},
      {text:sentence,terms:['momentum']}
    ]);
    assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  });
}

test('a shortened noun-phrase subject is not a definition of its last word', () => {
  for (const [term,definition] of [
    ['returns','The central tendency of returns is the measure of reward.'],
    ['value','Expected value is the probability-weighted average.'],
    ['risk','Geopolitical risk is the possibility of adverse political events.']
  ]) {
    const book = explanationBook([
      {text:'We use '+term+' in this example.',terms:[term]},
      {text:definition}
    ]);
    assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  }
});

test('longer vocabulary phrases suppress their suffixes across regex batches', () => {
  const terms = ['value','expected value',...Array.from({length:399},(_,i)=>'filler'+String(i).padStart(3,'0'))];
  const book = explanationBook([
    {text:'We use expected value in this example.',terms},
    {text:'Value is a measure of worth.'}
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
});

test('shared pages with missing heading boundaries do not invent a section owner', () => {
  const book = explanationBook([
    {text:'Use momentum in this application.'},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum']}
  ],[{title:'Chapter 1 Motion',page:1,children:[
    {title:'Application',page:1}, {title:'Background',page:2}, {title:'Momentum',page:2}
  ]}]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
});

test('source mentions on a shared page stay with their own heading', () => {
  const book = explanationBook([
    {text:'1.1 Background: Some context. 1.2 Application: Use momentum in this example.'},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum']}
  ],[{title:'Chapter 1 Motion',page:1,children:[
    {title:'Background',page:1}, {title:'Application',page:1}, {title:'Momentum',page:2}
  ]}]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  assert.equal(index.suggestExplanations(book,'section-0-1')[0].toPage,2);
});

test('ordinary definitions after headings and an earlier sentence remain available', () => {
  for (const definition of [
    {text:'Earlier background is useful. Momentum is a vector.',terms:['momentum']},
    {text:'Chapter 2 Motion Momentum is a vector.',headings:['Chapter 2 Motion'],terms:['momentum']},
    {text:'Momentum: The momentum is a vector.',headings:['Momentum'],terms:['momentum']}
  ]) {
    const book = explanationBook([{text:'Use momentum in this example.'},definition],[
      {title:'Chapter 1 Applications',page:1,children:[]},
      {title:definition.headings?.[0] || 'Chapter 2 Motion',page:2,children:[]}
    ]);
    assert.equal(index.suggestExplanations(book,'section-0-0').length,1);
  }
});

test('a plain extracted heading can precede a definition that repeats its term', () => {
  const book = explanationBook([
    {text:'Use momentum in this application.'},
    {text:'Momentum Momentum is a vector.',headings:['Momentum','Momentum is a vector.'],terms:['momentum']}
  ],[
    {title:'Applications',page:1,children:[]},
    {title:'Momentum',page:2,children:[]}
  ]);
  const [suggestion] = index.suggestExplanations(book,'section-0-0');
  assert.equal(suggestion?.toPosition,9);
});

test('a continuing section owns only the text before a new heading on its last page', () => {
  const book = explanationBook([
    {text:'Background for the chapter.'},
    {text:'Use momentum in this example. 1.2 Energy: Other material.'},
    {text:'Momentum is the product of mass and velocity.',terms:['momentum']}
  ],[{title:'Chapter 1 Motion',page:1,children:[
    {title:'Background',page:1}, {title:'Energy',page:2}, {title:'Momentum',page:3}
  ]}]);
  book.groups[0].sections[0].end=2;
  assert.equal(index.suggestExplanations(book,'section-0-0')[0].fromPage,2);
  assert.deepEqual(index.suggestExplanations(book,'section-0-1'),[]);
});

test('an un-emphasized generic quantity phrase does not trigger a technical definition detour', () => {
  const definition = {text:'Range is the difference between the largest and smallest values.',terms:['range']};
  const book = explanationBook([
    {text:'Choose from a range of compounding periods.'},definition
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  const emphasized = explanationBook([
    {text:'Observe a range of outcomes.',terms:['range']},definition
  ]);
  assert.equal(index.suggestExplanations(emphasized,'section-0-0').length,1);
  const clearerUse = explanationBook([
    {text:'Choose from a range of periods. Compare the range for these observations.'},definition
  ]);
  assert.equal(index.suggestExplanations(clearerUse,'section-0-0')[0].fromPosition,
    clearerUse.pages[0].text.lastIndexOf('range'));
});

test('a local compound-growth explanation suppresses a detour without expanding destination cues', () => {
  const explanation = {text:'Time-weighted return measures compound growth and is the rate at which $1 compounds over the period.',terms:['time-weighted return']};
  const book = explanationBook([
    explanation,
    {text:'Time-weighted return is the preferred measure of a manager\'s ability.',terms:['time-weighted return']}
  ]);
  assert.deepEqual(index.suggestExplanations(book,'section-0-0'),[]);
  const mention = explanationBook([
    {text:'Compare time-weighted return with the alternative measure.'},explanation
  ]);
  assert.deepEqual(index.suggestExplanations(mention,'section-0-0'),[]);
});

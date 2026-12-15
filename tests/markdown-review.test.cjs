'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {run} = require('./markdown-fixture.cjs');
const {freeze, review} = require('../src/reading/markdown-review.cjs');
const {score} = require('../src/reading/study-package.js');

function slide() {
  const book = require('./fixtures/study-package/seminar/book.json');
  const reference = freeze({
    source:book.source.sha256, scope:book.scope, independent:true, pages:[1], unchecked:[], items:[],
    gaps:[{id:'meaning', readingId:'discussion', description:'What does thermal lag mean?', critical:true}]
  });
  const item = {id:'thermal-lag', readingId:'discussion', revision:1, hash:'a'.repeat(64),
    kind:'mention', producer:'study-concepts', dependencies:[]};
  const check = {id:item.id, revision:item.revision, hash:item.hash, reviewer:'study-content-review',
    method:'Read the original slide', reason:'The slide only asks a question.',
    fidelity:true, context:true, dependencies:{}, rule:'study-markdown/v1'};
  return {book, reference, items:[item], checks:[check], decision:{approved:false}};
}

test('a reviewed Seminar mention keeps the gap, has no percentage and exposes no private review notes', () => {
  const input = slide();
  const result = review(input);
  assert.equal(score(result.report), 'No definitions or reusable formulas to score');
  assert.equal(result.report.gaps[0].description, 'What does thermal lag mean?');
  assert.equal(result.report.research.decision, 'declined');
  assert.deepEqual(result.supplements, []);
  assert.deepEqual(result.approvals, [{id:'thermal-lag', revision:1, hash:'a'.repeat(64),
    dependencies:{}, rule:'study-markdown/v1'}]);
  assert.ok(!JSON.stringify(result).includes(input.checks[0].reason));
});

test('the delivered reading must match the independent review, frozen source and review rule', () => {
  for (const change of [
    input => { input.reference.gaps = []; },
    input => { input.book.source.sha256 = 'b'.repeat(64); },
    input => { input.book.scope = 'Other slide'; },
    input => { input.items[0].hash = 'c'.repeat(64); },
    input => { input.items[0].revision++; },
    input => { input.checks[0].reviewer = 'study-concepts'; },
    input => { input.checks[0].reviewer = ' Study-Concepts '; },
    input => { delete input.checks[0].rule; },
    input => { input.checks[0].rule = 'other'; },
    input => { input.checks.push(input.checks[0]); },
    input => { input.checks = []; }
  ]) {
    const input = structuredClone(slide());
    change(input);
    assert.throws(() => review(input), /inventory|review/i, String(change));
  }
});

function assessment(overrides = {}) {
  const {book, items:[base], checks:[check]} = slide();
  const refs = ['density', 'mass', 'volume', 'speed', 'distance'].map((id,i) => ({
    id, label:id, page:1, kind:i === 0 ? 'formula' : 'definition'
  }));
  const reference = freeze({
    source:book.source.sha256, scope:book.scope, independent:true, pages:[1], unchecked:[], items:refs,
    types:{requested:['concept','equation','visual'], reviewed:['concept','equation','visual'], absent:['visual']},
    gaps:[], ...overrides
  });
  const chosen = [0,1,2,3,1];
  const items = chosen.map((i,n) => ({
    ...base, id:'item-'+n, kind:refs[i].kind, hash:String(n).repeat(64),
    type:i === 0 ? 'equation' : 'concept'
  }));
  const checks = items.map(({id,hash}, n) => ({...check, id, hash, reference:refs[chosen[n]].id}));
  return {book, reference, items, checks, decision:{}};
}

test('a duplicate never replaces a missed definition and lost independence or unreadable regions withhold the percentage', () => {
  const {report} = review(assessment());
  assert.equal(score(report), '4/5 · 80%');
  assert.deepEqual(report.misses, ['distance']);
  assert.equal(report.metrics['Requested types'], 'concept, equation, visual');
  assert.equal(report.metrics['Reviewed types'], 'concept, equation, visual');
  assert.equal(report.metrics['No relevant material'], 'visual');
  const partial = review(assessment({unchecked:['lower chart on page 1']})).report;
  assert.doesNotMatch(score(partial), /%/);
  assert.deepEqual(partial.coverage.unchecked, ['lower chart on page 1']);
  const exposed = review(assessment({independent:false})).report;
  assert.doesNotMatch(score(exposed), /%/);
  assert.match(exposed.metrics.Inventory, /independence lost/i);
});

test('one research decision returns separate outcomes, withholds private context and cannot change the extraction score', () => {
  const gaps = ['meaning','origin','aside'].map((id,i) => ({
    id, readingId:'discussion', description:'Question ' + i + '?', critical:i < 2, notes:'PRIVATE'
  }));
  const input = assessment({gaps});
  assert.throws(() => review(input), /decision/);
  const response = {gapId:'origin', text:'A supported example.', title:'Article', url:'https://example.org',
    supported:true, notes:'PRIVATE'};
  for (const [approved, webEnabled, outcome] of [[false,true,'declined'], [true,false,'disabled']]) {
    const result = review({...input, decision:{approved, webEnabled, responses:[response]}});
    assert.deepEqual(result.supplements, []);
    assert.equal(result.report.gaps[1].outcome, outcome);
    assert.equal(score(result.report), '4/5 · 80%');
  }
  input.decision = {approved:true, webEnabled:true, responses:[response]};
  const result = review(input);
  assert.deepEqual(result.report.gaps.map(g => g.outcome), ['unresolved','supplemented','skipped']);
  assert.equal(result.report.metrics['Unresolved gaps'], '2/3');
  assert.deepEqual(result.supplements.map(s => s.gapId), ['origin']);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
  assert.equal(score(result.report), '4/5 · 80%');
  input.decision.responses = [{...response, supported:false}, response];
  assert.deepEqual(review(input).supplements, []);
  input.decision.responses = [{...response, gapId:'aside'}];
  assert.deepEqual(review(input).supplements, []);
});

test('one failed check may be repaired and rechecked by an independent reviewer without publishing the initial finding', () => {
  const input = assessment();
  const first = input.checks[0];
  first.recheck = {...first, revision:2, hash:'f'.repeat(64), repairedBy:'study-concepts'};
  first.reason = 'PRIVATE first-pass finding';
  first.context = false;
  input.items[0].hash = first.recheck.hash;
  input.items[0].revision = 2;
  const result = review(input);
  assert.equal(score(result.report), '4/5 · 80%');
  assert.equal(result.approvals[0].revision, 2);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
  first.recheck.recheck = {...first.recheck};
  assert.throws(() => review(input), /recheck/);
  delete first.recheck.recheck;
  first.recheck.repairedBy = 'someone-else';
  assert.throws(() => review(input), /owner/);
  first.recheck.repairedBy = 'study-concepts';
  first.context = true;
  assert.throws(() => review(input), /failed/);
});

test('a failed recheck blocks delivery until the unsupported claim is withheld, leaving the omission in the score', () => {
  const input = assessment();
  const first = input.checks[0];
  first.fidelity = false;
  first.reason = 'PRIVATE first finding';
  first.recheck = {...first, revision:2, hash:'f'.repeat(64), reason:'PRIVATE second finding', repairedBy:'study-concepts'};
  Object.assign(input.items[0], {hash:first.recheck.hash, revision:2});
  assert.throws(() => review(input), /withhold/);
  first.withheld = true;
  first.producer = 'study-concepts';
  assert.throws(() => review(input), /withhold|review/);
  input.items.shift();
  const result = review(input);
  assert.equal(score(result.report), '3/5 · 60%');
  assert.deepEqual(result.report.misses, ['density','distance']);
  assert.equal(result.report.unsupported.length, 1);
  assert.equal(result.approvals.length, 4);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test('unclear notation earns no credit and separate counts expose disputed work, visual fallbacks and checked links', () => {
  const input = assessment({types:undefined});
  const {items, checks} = input;
  items[0].uncertain = true;
  for (const extra of [
    {kind:'exercise', verification:'Independently verified', fields:{'Reverse calculation':'3 × 4 = 12'}},
    {kind:'exercise', verification:'Disputed', fields:{'Reverse calculation':'3 × 4 = 12'}},
    {kind:'exercise', verification:'Unresolved'},
    {kind:'visual', fields:{'Visual check':'Pass'}},
    {kind:'visual', fields:{'Source only':'The image scale is not legible.'}}
  ]) {
    const id = 'extra-' + items.length, hash = String(items.length).repeat(64);
    items.push({...items[1], id, hash, type:extra.kind, dependencies:['item-1'], ...extra});
    checks.push({...checks[1], id, hash, dependencies:{'item-1':items[1].hash}});
  }
  const {report} = review(input);
  assert.equal(score(report), '3/5 · 60%');
  assert.equal(report.uncertain.length, 1);
  assert.equal(report.metrics['Verified exercises'], '1/3');
  assert.equal(report.metrics['Reverse calculations'], '2/3 exercises');
  assert.equal(report.metrics['Disputed answers'], '1/3');
  assert.equal(report.metrics['Unresolved answers'], '1/3');
  assert.equal(report.metrics['Checked visual reconstructions'], '1/2');
  assert.equal(report.metrics['Required links'], '5/5 resolved');
});

test('a changed equation reopens every affected review even when the intermediate item text stays unchanged', () => {
  const input = assessment();
  const {items, checks} = input;
  items[1].dependencies = ['item-0'];
  items[2].dependencies = ['item-1'];
  checks[1].dependencies = {'item-0':items[0].hash};
  checks[2].dependencies = {'item-0':items[0].hash,'item-1':items[1].hash};
  const initial = review(input).approvals;
  items[0].path = 'new/path.md';
  assert.deepEqual(review(input).approvals, initial);
  items[0].revision = checks[0].revision = 2;
  items[0].hash = checks[0].hash = 'b'.repeat(64);
  assert.throws(() => review(input), /dependencies/);
  checks[1].dependencies['item-0'] = items[0].hash;
  assert.throws(() => review(input), /dependencies/);
  checks[2].dependencies['item-0'] = items[0].hash;
  const revised = review(input).approvals;
  assert.notDeepEqual(revised[2], initial[2]);
  assert.deepEqual(revised.slice(3), initial.slice(3));
  items[1].dependencies = ['missing'];
  assert.throws(() => review(input), /required/);
});

test('a complete inventory covers every selected physical page exactly once', () => {
  const input = assessment();
  input.book = {...input.book, source:{...input.book.source, pages:3}, start:1, end:2};
  assert.throws(() => review(input), /scope|pages/);
  input.reference = assessment({pages:[1,2,2]}).reference;
  assert.throws(() => review(input), /scope|pages/);
  input.reference = assessment({pages:[1,2], unchecked:['top of page 2']}).reference;
  assert.equal(score(review(input).report), 'Coverage incomplete');
});

test('Seminar CLI freezes two gaps and delivers one supported supplement while preserving the source-only result', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'desk-review-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const draft = path.join(root, 'draft');
  const out = path.join(root, 'package');
  const source = path.join(__dirname, 'fixtures/study-package/Seminar.pdf');
  const {frozenHash, ...inventory} = slide().reference;
  inventory.gaps.push({id:'example', readingId:'discussion', description:'What is an example?', critical:true});
  const input = path.join(root, 'inventory.json');
  await fs.writeFile(input, JSON.stringify(inventory));
  await fs.mkdir(draft);
  await run('freeze', input, path.join(draft, 'reference.json'));
  const seminar = path.join(__dirname, 'fixtures/markdown/seminar');
  for (const file of ['book.md','concepts.md','checks.json']) {
    await fs.copyFile(path.join(seminar,file), path.join(draft,file));
  }
  const decision = {approved:true, webEnabled:true, responses:[{
    gapId:'meaning', supported:true, title:'Synthetic example', url:'https://example.org/lag',
    text:'A delay in a temperature response.', notes:'PRIVATE'
  }]};
  await fs.writeFile(path.join(draft, 'decision.json'), JSON.stringify(decision));
  await run('prepare', draft, source, out);
  assert.match(await run('check', out, source), /No definitions or reusable formulas to score/);
  const summary = await fs.readFile(path.join(out, 'reviews/summary.md'), 'utf8');
  assert.match(summary, /What does thermal lag mean\? · supplemented/);
  assert.match(summary, /What is an example\? · unresolved/);
  assert.match(summary, /Unresolved gaps · 1\/2/);
  assert.match(summary, /https:\/\/example\.org\/lag/);
  assert.doesNotMatch(summary, /%|PRIVATE/);
  const manifest = path.join(out, 'manifest.json');
  const approved = JSON.parse(await fs.readFile(manifest, 'utf8'));
  assert.equal(approved.supplements.length, 1);
  assert.doesNotMatch(JSON.stringify(approved), /PRIVATE/);
  approved.supplements.push({...approved.supplements[0], gapId:'example'});
  await fs.writeFile(manifest, JSON.stringify(approved));
  await assert.rejects(run('check', out, source), /summary|supplement|history/i);
});
test('a bare equation location cannot earn credit and unreviewed types suppress percentages',()=>{
  const input=assessment();
  input.items[0].fields={Status:'Source only'};
  assert.equal(score(review(input).report),'3/5 · 60%');
  const partial=assessment({types:{requested:['concept','equation','visual'],reviewed:['concept','equation'],absent:[]}});
  assert.equal(score(review(partial).report),'Coverage incomplete');
});

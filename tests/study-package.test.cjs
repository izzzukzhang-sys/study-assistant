'use strict';

const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {fixture:seminar, pdf:slidePdf, copyPackage} = require('./package-helpers.cjs');

const cli = path.join(__dirname, '..', 'study-package.cjs');
const slideReport = JSON.parse(fs.readFileSync(path.join(seminar, 'report.json'), 'utf8'));

function run(t, command, ...inputs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-package-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const files = inputs.map((input, index) => {
    if (typeof input === 'string') return input;
    const file = path.join(dir, index + '.json');
    fs.writeFileSync(file, JSON.stringify(input));
    return file;
  });
  const destination = path.join(dir, 'result.json');
  if (command !== 'check') files.push(destination);
  const output = spawnSync(process.execPath, [cli, command, ...files], {encoding:'utf8'});
  if (fs.existsSync(destination)) output.data = JSON.parse(fs.readFileSync(destination, 'utf8'));
  return output;
}

function result(...args) {
  const output = run(...args);
  assert.equal(output.status, 0, output.stderr);
  return output.data;
}

test('one score counts a missing definition across two sections, despite duplicates and worked uses', t => {
  const items = ['mass', 'density', 'volume', 'speed', 'distance'].map((id, i) => ({
    id, label:id, page:i < 3 ? 1 : 2, kind:i === 1 ? 'formula' : 'definition'
  }));
  const reference = {pages:[1, 2], unchecked:[], items, gaps:[]};
  const checks = items.slice(0, 4).map(({id, kind}) => ({
    id, kind, reference:id, fidelity:true, context:true
  }));
  const output = run(t, 'score', reference, [
    ...checks, {...checks[0], id:'mass-again'},
    {id:'example', kind:'substitution', fidelity:true, context:true},
    {id:'name', kind:'mention', fidelity:true, context:true}
  ]);
  assert.equal(output.status, 0, output.stderr);
  assert.match(output.stdout, /4\/5 · 80%/);
  const score = output.data;
  assert.equal(score.correct, 4);
  assert.equal(score.eligible, 5);
  assert.deepEqual(score.misses, ['distance']);
  assert.equal(score.research.recommended, false);
  const skipped = result(t, 'decide', score, {approved:true, webEnabled:true});
  assert.equal(skipped.report.research.decision, 'skipped');
  assert.deepEqual(skipped.handoff, []);
});

test('delivery checks the entire package against the selected PDF without printing learner content', async t => {
  const valid = run(t, 'check', seminar, slidePdf);
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /1 reading\./);
  assert.doesNotMatch(valid.stdout, /thermal|Seminar/);
  const dir = await copyPackage(t, true);
  const all = run(t, 'check', dir, slidePdf);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /2 readings\./);
  const file = path.join(dir, 'readings', 'other.json');
  const base = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const damage of [
    reading => { reading.selfChecks[0].evidenceId = 'missing'; },
    reading => { reading.evidence[0].match = 'private unavailable string'; },
    reading => { reading.evidence[0].box = [0.5, 0.3, 0.2, 0.8]; }
  ]) {
    const reading = structuredClone(base);
    damage(reading);
    fs.writeFileSync(file, JSON.stringify(reading));
    const invalid = run(t, 'check', dir, slidePdf);
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /reading 2/);
    assert.doesNotMatch(invalid.stderr, /thermal|private unavailable|Seminar|other/);
  }
  fs.writeFileSync(file, JSON.stringify(base));
  fs.writeFileSync(path.join(dir, 'readings', 'unlisted.json'), '{}');
  assert.notEqual(run(t, 'check', dir, slidePdf).status, 0);
});

test('one decision covers all critical gaps, gates the handoff and preserves the slide report on decline', async t => {
  const reference = {pages:[1], unchecked:[], items:[], gaps:slideReport.gaps, reason:slideReport.research.reason};
  const slide = result(t, 'score', reference, [{id:'thermal-lag', kind:'mention', fidelity:true, context:true}]);
  assert.deepEqual(result(t, 'decide', slide, {approved:false}).report, slideReport);
  const score = result(t, 'score', {...reference, gaps:[
    ...reference.gaps,
    {id:'use', readingId:'discussion', description:'Where does it occur?', critical:true},
    {id:'history', readingId:'discussion', description:'Private context', critical:false}
  ]}, []);
  const response = {gapId:'meaning', text:'Supplied example.', title:'Test source', url:'https://example.org/test', supported:true};
  const permission = {approved:true, webEnabled:true};
  for (const [decision, expected] of [
    [{approved:false, webEnabled:true}, 'declined'],
    [{approved:true, webEnabled:false}, 'disabled'],
    [{approved:true, webEnabled:'true'}, 'disabled']
  ]) {
    const denied = result(t, 'decide', score, {...decision, responses:[response]});
    assert.equal(denied.report.research.decision, expected);
    assert.deepEqual(denied.handoff, []);
    assert.deepEqual(denied.supplements, []);
  }
  assert.notEqual(run(t, 'decide', score, {approved:'yes', webEnabled:true}).status, 0);
  assert.notEqual(run(t, 'decide', slideReport, permission).status, 0);
  const output = run(t, 'decide', score, {...permission, responses:[response, {...response, gapId:'history'}]});
  assert.equal(output.status, 0, output.stderr);
  assert.doesNotMatch(output.stdout, /thermal|Private|example/);
  const {report, handoff, supplements} = output.data;
  assert.deepEqual(handoff, ['What does thermal lag mean?', 'Where does it occur?']);
  assert.deepEqual(supplements, [{gapId:'meaning', text:'Supplied example.', title:'Test source', url:'https://example.org/test'}]);
  assert.deepEqual(report, {...score, research:{...score.research, decision:'supplemented'}});
  const dir = await copyPackage(t);
  const file = path.join(dir, 'readings', 'discussion.json');
  const reading = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({...reading, supplements}));
  assert.notEqual(run(t, 'check', dir, slidePdf).status, 0);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report));
  const checked = run(t, 'check', dir, slidePdf);
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /No definitions or reusable formulas to score/);
  for (const responses of [[], [{...response, url:''}], [{...response, supported:false}],
    [{...response, url:'javascript:void(0)'}], [{...response, gapId:'history'}]]) {
    const unavailable = result(t, 'decide', score, {...permission, responses});
    assert.equal(unavailable.report.research.decision, 'unresolved');
    assert.deepEqual(unavailable.supplements, []);
  }
});

test('incomplete review preserves locations privately and a fully reviewed slide has no percentage', t => {
  const reference = {pages:[1], unchecked:['diagram on p. 1'], items:[], gaps:[]};
  const partial = run(t, 'score', reference, []);
  assert.equal(partial.status, 0, partial.stderr);
  assert.match(partial.stdout, /Coverage incomplete/);
  assert.doesNotMatch(partial.stdout, /%|diagram/);
  assert.deepEqual(partial.data.coverage, {complete:false, unchecked:['diagram on p. 1']});
  assert.equal(partial.data.research.recommended, false);
  const slide = run(t, 'score', {...reference, unchecked:[]}, []);
  assert.match(slide.stdout, /No definitions or reusable formulas to score/);
  assert.doesNotMatch(slide.stdout, /%/);
});

test('a second failure withholds credit, unsupported additions are flagged and only failed items may be rechecked once', t => {
  const reference = {pages:[1], unchecked:[], items:[
    {id:'mass', label:'Mass', kind:'definition', page:1},
    {id:'ratio', label:'Ratio', kind:'formula', page:1}
  ], gaps:[]};
  const pass = {fidelity:true, context:true};
  const uncertain = {fidelity:false, context:true, reason:'Unclear symbol on p. 1', uncertain:true};
  const corrected = {id:'a', kind:'definition', reference:'mass', fidelity:true, context:false,
    reason:'Wrong passage', recheck:pass};
  const failed = {id:'b', kind:'formula', reference:'ratio', ...uncertain, recheck:uncertain};
  const invented = {id:'extra', kind:'definition', ...pass};
  const score = result(t, 'score', reference, [corrected, failed, invented]);
  assert.equal(score.correct, 1);
  assert.deepEqual(score.misses, ['Ratio']);
  assert.deepEqual(score.uncertain, ['Unclear symbol on p. 1']);
  assert.match(score.unsupported[0], /extra/);
  for (const invalid of [
    {...corrected, ...pass}, {...failed, recheck:{...uncertain, recheck:pass}},
    {...invented, fidelity:'true'}, {...invented, uncertain:true}
  ]) {
    const output = run(t, 'score', reference, [invalid]);
    assert.notEqual(output.status, 0);
    assert.equal(output.data, undefined);
  }
});

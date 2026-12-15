'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const conditions = {scope:'private sample', evidenceSha256:'b'.repeat(64),
  goal:'private goal', settings:{model:'private example', temperature:0}};
const reference = {source:'human', heldOut:true, conditions, cases:[
  {id:'private concept', type:'item', expected:'definition'},
  {id:'private exercise', type:'exercise', expected:'verified'}
]};

function run(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-compare-'));
  t.after(() => fs.rmSync(cwd, {recursive:true, force:true}));
  const write = (name, obj) => fs.writeFileSync(path.join(cwd, name), JSON.stringify(obj));
  const read = name => JSON.parse(fs.readFileSync(path.join(cwd, name), 'utf8'));
  const cli = (...args) => {
    const output = spawnSync(process.execPath, [path.resolve(__dirname,'../compare-study-skills.cjs'), ...args], {cwd, encoding:'utf8'});
    assert.doesNotMatch(output.stdout + output.stderr, /private|sensitive/i);
    return output;
  };
  function freeze(input = reference) {
    write('reference.json', input);
    return cli('freeze','reference.json','pin.json');
  }
  function compare(input) {
    write('runs.json', input);
    return cli('compare','pin.json','runs.json');
  }
  return {write, read, freeze, compare};
}

test('freeze a held-out human reference once without printing content or replacing the original', t => {
  const api = run(t);
  const result = api.freeze();
  assert.equal(result.status, 0, result.stderr);
  const pin = api.read('pin.json');
  assert.match(pin.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(pin.reference, reference);
  assert.notEqual(api.freeze({...reference, cases:reference.cases.slice(1)}).status, 0);
  assert.deepEqual(api.read('pin.json'), pin);
});

function examples(api) {
  assert.equal(api.freeze().status, 0);
  const pin = api.read('pin.json');
  return {mode:'synthetic', runs:Array.from({length:6}, (_, index) => ({
    version:index < 3 ? 'private old' : 'private new', runId:'run-' + index,
    contextId:'context-' + index, independent:true, startedAt:new Date().toISOString(),
    referenceSha256:pin.sha256, conditions:structuredClone(conditions),
    unsupported:{first:1, final:0},
    cases:[
      {id:'private concept', first:index === 3 ?
        {classification:null, judgment:'omitted'} : {classification:'definition', judgment:'correct'},
       ...index === 3 && {repair:{classification:'definition', judgment:'correct'}}},
      {id:'private exercise', first:{classification:'verified', judgment:index < 3 ? 'wrong' : 'correct'}}
    ]
  }))};
}

test('show a stable wrong answer, an omission repaired and a classification change separately', t => {
  const api = run(t);
  const output = api.compare(examples(api));
  assert.equal(output.status, 0, output.stderr);
  const report = JSON.parse(output.stdout);
  assert.equal(report.mode, 'synthetic');
  assert.match(report.limit, /synthetic/i);
  const [before, after] = report.versions;
  assert.deepEqual(before.first.accuracy, [3,6]);
  assert.deepEqual(before.first.wrongAnswers, [3,3]);
  assert.deepEqual(before.first.classificationChanges, [0,2]);
  assert.deepEqual(before.first.consistentlyWrong, [1,2]);
  assert.deepEqual(before.first.unsupportedAdditions, [3,9]);
  assert.deepEqual(after.first.accuracy, [5,6]);
  assert.deepEqual(after.first.omissions, [1,6]);
  assert.deepEqual(after.first.classificationChanges, [1,2]);
  assert.deepEqual(after.final.accuracy, [6,6]);
  assert.deepEqual(after.final.classificationChanges, [0,2]);
  assert.deepEqual(after.final.unsupportedAdditions, [0,6]);
  assert.deepEqual(after.repairs, [1,1]);
});

test('reject a reference with no human review, no holdout, duplicate cases or absent settings', t => {
  const api = run(t);
  for (const invalid of [{heldOut:false}, {source:'generated'}, {cases:[]},
    {cases:[reference.cases[0], reference.cases[0]]}, {conditions:{...conditions, settings:{}}}]) {
    assert.notEqual(api.freeze({...reference, ...invalid}).status, 0);
  }
});

test('require three fresh runs per version on the frozen examples under identical conditions', t => {
  const api = run(t);
  const inputs = examples(api);
  for (const change of [
    rows => rows.pop(),
    rows => {rows[0].version = rows[5].version;},
    rows => {rows[4].runId = rows[0].runId;},
    rows => {rows[4].contextId = rows[0].contextId;},
    rows => {rows[0].independent = false;},
    rows => {rows[1].startedAt = '2000-01-01T00:00:00Z';},
    rows => {rows[1].referenceSha256 = 'a'.repeat(64);},
    rows => {rows[1].conditions.goal = null;},
    rows => {rows[1].conditions.settings.temperature = 1;},
    rows => {rows[1].conditions.evidenceSha256 = 'a'.repeat(64);},
    rows => {rows[0].conditions.scope = 'sensitive';}
  ]) {
    const copy = structuredClone(inputs);
    change(copy.runs);
    const result = api.compare(copy);
    assert.notEqual(result.status, 0, String(change));
    assert.equal(result.stdout, '');
  }
  const pin = api.read('pin.json');
  pin.reference.cases[0].expected = 'sensitive';
  api.write('pin.json', pin);
  assert.notEqual(api.compare(inputs).status, 0);
});

test('missing observations, extra cases and retries of a correct case cannot inflate accuracy', t => {
  const api = run(t);
  const inputs = examples(api);
  for (const change of [
    run => run.cases.pop(),
    run => {run.cases[1].id = 'sensitive';},
    run => {run.cases[1].id = run.cases[0].id;},
    run => {run.cases[1].first = {classification:'verified', judgment:'omitted'};},
    run => {run.cases[1].first = {classification:'verified', judgment:'maybe'};},
    run => {run.cases[1].repair = {classification:'verified', judgment:'correct'};},
    run => {run.unsupported.first = -1;}
  ]) {
    const copy = structuredClone(inputs);
    change(copy.runs[4]);
    assert.notEqual(api.compare(copy).status, 0, String(change));
  }
  const wrongClass = inputs.runs[4].cases[1].first;
  wrongClass.classification = 'unverified';
  const after = JSON.parse(api.compare(inputs).stdout).versions[1];
  assert.deepEqual(after.final.accuracy, [5,6]);
  assert.deepEqual(after.final.wrongAnswers, [0,3]);
});

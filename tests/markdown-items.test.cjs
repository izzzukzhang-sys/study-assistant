'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {normalize} = require('../src/reading/markdown-items.js');

test('Seminar keeps the prompt as a mention and leaves the explanation absent', () => {
  const item = normalize({id:'thermal-lag', type:'concept', evidenceId:'prompt',
    fields:{Term:'Thermal lag', Status:'Mention', Role:'core', Sense:'Heat transfer'}});
  assert.equal(item.kind, 'mention');
  assert.equal(item.evidenceId, 'prompt');
  assert.equal(item.explanation, undefined);
});

const concept = fields => normalize({type:'concept', fields:{
  Term:'Density', Sense:'Mass per volume', Role:'core', Status:'Definition',
  ...fields
}});

test('a definition, an inferred meaning and a missing definition stay distinct in context', () => {
  const defined = concept({Definition:'Mass per unit volume', 'AI explanation':'Compare equal volumes.'});
  assert.equal(defined.kind, 'definition');
  assert.equal(defined.explanation, 'Compare equal volumes.');
  assert.equal(concept({Role:'supporting', Status:'Inferred meaning', 'Inferred meaning':'A likely use.'}).kind, 'inferred');
  assert.equal(concept({Role:'assumed prerequisite', Status:'Definition unavailable',
    'Search extent':'Chapter 1 only', 'Place of need':'Page 4'}).kind, 'unavailable');
  assert.equal(concept({Role:'incidental', Status:'Mention'}).kind, 'mention');
  for (const fields of [
    {Status:'Mention', Definition:'An unverified definition.'},
    {Status:'Definition unavailable'}, {Status:'Inferred meaning'}, {Definition:''},
    {Role:'high priority', Definition:'Mass per unit volume'}
  ]) assert.throws(() => concept(fields), /concept|definition|sense|role|meaning|search extent/i);
});

const density = {Equation:'ρ = m/V', Variables:'m in g, V in cm³, ρ in g/cm³',
  Conditions:'Same sample with positive volume.', Interpretation:'Mass per unit volume.',
  'Notation check':'Pass','Reasoning check':'Pass','Units check':'Pass','Numerical check':'12 / 4 = 3'};
const equation = fields => normalize({type:'equation', fields});

test('accept a reviewed relationship and its worked use separately, withholding unclear notation', () => {
  assert.equal(equation(density).kind, 'formula');
  assert.equal(equation({...density, Status:'Substitution', Equation:'12 g / 4 cm³ = 3 g/cm³'}).kind, 'substitution');
  const unclear = {Status:'Uncertain notation'};
  assert.equal(equation(unclear).uncertain, true);
  assert.throws(() => equation({...unclear, Equation:'V²'}), /uncertain/i);
  assert.throws(() => equation({...unclear, 'AI explanation':'Assume a square.'}), /uncertain/i);
  for (const fail of [{'Notation check':'Fail'}, {'Units check':'Pending'}, {'Reasoning check':''},
    {'Numerical check':'4 / 12 = 3'}, {'Numerical check':'12 / 0 = 3'}, {'Numerical check':'run(3)'},
    {Variables:''}, {Derivation:'An unlabeled derivation.'}]) {
    assert.throws(() => equation({...density, ...fail}), /equation|calculation|variables|derivation/i);
  }
});

test('a chart must pass visual review or keep only the original and the reason', () => {
  const fields = {Caption:'Mass and volume', Description:'Line through origin',
    Interpretation:'Mass increases with volume', 'Visual type':'Chart'};
  const visual = extra => normalize({type:'visual', fields:{...fields, ...extra}});
  const chart = {Asset:'assets/mass.png', Transformations:'Redrawn in original units', 'Visual check':'Pass'};
  assert.equal(visual(chart).kind, 'visual');
  for (const reason of ['Incorrect axis scale', 'No values available']) {
    assert.equal(visual({'Source only':reason}).fields.Asset, undefined);
    assert.throws(() => visual({...chart, 'Source only':reason}), /visual/i);
  }
  for (const invalid of [{'Visual check':'Wrong scale'}, {'Scale check':'Fail'}, {Description:''},
    {Asset:'https://example.org/chart.png'}, {Asset:'assets/../../other.png'}, {Asset:'assets/script.svg'}]) {
    assert.throws(() => visual({...chart, ...invalid}), /visual|asset|description/i);
  }
});

const prompt = {Set:'Measurement', Number:'1', Question:'What is the density of 12 g in 4 cm³?'};
const independent = {...prompt, Method:'Divide mass by positive volume.', Reasoning:'12 ÷ 4 = 3',
  Answer:'3 g/cm³', Check:'Multiplication recovers 12 g.', 'Key search':'PDF pages 4–6',
  'Method check':'Pass', 'Precision check':'Pass', 'Key status':'Absent',
  'Check type':'Calculation', 'Reverse calculation':'3 * 4 = 12'};
const agrees = {...independent, 'Key status':'Agrees', 'Published answer':'3 g/cm³',
  Reconciliation:'Same solution and precision.'};
const exercise = fields => normalize({type:'exercise', origin:'textbook', fields});

test('only independently checked solutions with a completed key search are scoreable', () => {
  for (const [fields, label, eligible] of [
    [independent,'Independently verified',true],
    [agrees,'Textbook confirmed',true],
    [{...agrees, 'Key status':'Conflicts', 'Published answer':'4 g/cm³',
      Reconciliation:'The key gives a different mass after reversing the calculation.'}, 'Disputed', false],
    [{...agrees, 'Method check':'Fail'}, 'Unverified', false],
    [{...independent, 'Key status':'Pending'}, 'Unverified', false],
    [{...independent, 'Precision check':'Pending'}, 'Unverified', false],
    [{...prompt, Obstacle:'The volume is unreadable.'}, 'Unresolved', false]
  ]) {
    const item = exercise(fields);
    assert.equal(item.verification, label);
    assert.equal(item.scoreable, eligible);
  }
});

test('do not pass a mismatched calculation, an unlocated key or a missing exercise identity', () => {
  for (const invalid of [
    {Answer:'4 g/cm³'}, {'Reverse calculation':'3 * 4 = 13'}, {'Reverse calculation':'4 * 3 = 12'},
    {'Key status':'Agrees'}, {'Key search':''}, {'Published answer':'No key'}, {Number:''}, {Question:''}
  ]) assert.throws(() => exercise({...independent, ...invalid}), /calculation|key|published answer|number|question/i);
});

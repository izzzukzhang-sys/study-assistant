'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const StudyPackage = require('../src/reading/study-package.js');
const { openPDF } = require('../src/reading/package-pdf.cjs');

async function seminar(t) {
  const root = path.join(__dirname, 'fixtures/study-package');
  const bytes = await fs.readFile(path.join(root, 'Seminar.pdf'));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pdf = await openPDF(bytes);
  t.after(() => pdf.close());
  const reads = [];
  const read = async name => {
    reads.push(name);
    return fs.readFile(path.join(root, 'seminar', name), 'utf8');
  };
  return { ...pdf, read, digest, reads };
}

test('opening the Seminar outline defers the prompt until selected and checks it against the original PDF', async t => {
  const source = await seminar(t);
  const opened = await StudyPackage.open(source);
  assert.deepEqual(source.reads.sort(), ['book.json', 'report.json']);
  assert.deepEqual(opened.readings.map(r => r.title), ['Discussion']);
  assert.equal(StudyPackage.score(opened.report), 'No definitions or reusable formulas to score');
  const reading = await opened.loadReading('discussion');
  assert.equal(reading.sections[0].items[0].kind, 'mention');
  assert.equal(reading.evidence[0].match, 'Explain thermal lag.');
  await assert.rejects(StudyPackage.open({...source, digest:'0'.repeat(64)}), /PDF/);
});

function replace(source, file, edit) {
  return {...source, read: async name => {
    const raw = await source.read(name);
    if (name !== file) return raw;
    const copy = JSON.parse(raw);
    edit(copy);
    return JSON.stringify(copy);
  }};
}

test('ill-formed reports and foreign gap references never become an active package', async t => {
  const source = await seminar(t);
  for (const edit of [
    report => { report.correct = 1; },
    report => { report.gaps[0].readingId = 'removed'; },
    report => { report.coverage.unchecked = ['Page 1']; },
    report => { report.research.decision = 'pending'; },
    report => { report.research.recommended = false; report.research.decision = 'skipped'; },
    report => { report.gaps = []; }
  ]) await assert.rejects(StudyPackage.open(replace(source,'report.json',edit)), /report|gap|research/i);
});

test('an approved result needs an actual citation to its critical gap', async t => {
  const source = await seminar(t);
  const report = replace(source, 'report.json', r => { r.research.decision = 'supplemented'; });
  const add = url => replace(report, 'readings/discussion.json', r => {
    r.supplements = [{gapId:'meaning', title:'Additional reading', text:'The cited explanation.', url}];
  });
  await assert.rejects(StudyPackage.checkAll(report), /supplement/i);
  await assert.rejects(StudyPackage.checkAll(add('javascript:void(0)')), /supplement/i);
  const desk = await StudyPackage.checkAll(add('https://example.org/article'));
  assert.equal(StudyPackage.score(desk.report), 'No definitions or reusable formulas to score');
  assert.equal(desk.report.gaps.length, 1);
});

test('delivery refuses a score claiming a definition when only a mention was delivered', async t => {
  const source = await seminar(t);
  const overstated = replace(source, 'report.json', r => { r.correct = r.eligible = 1; });
  await assert.rejects(StudyPackage.checkAll(overstated), /score/i);
});

test('delivery rejects invalid locators, duplicate items, dangling evidence and unapproved supplements', async t => {
  const source = await seminar(t);
  const invalid = [
    r => { r.sections[0].items = []; r.selfChecks = []; },
    r => { r.evidence[0].box = [0,0,0,1]; },
    r => { r.evidence[0].page = 2; },
    r => { r.evidence[0].match = 'absent text'; },
    r => { r.sections[0].items.push(r.sections[0].items[0]); },
    r => { r.selfChecks[0].evidenceId = 'unknown'; },
    r => { r.supplements.push({gapId:'meaning',title:'Topic',text:'Details',url:'https://example.org/'}); }
  ];
  for (const edit of invalid) {
    const changed = replace(source,'readings/discussion.json',edit);
    const desk = await StudyPackage.open(changed);
    await assert.rejects(desk.loadReading('discussion'), /PDF|reading|item|evidence|supplement/i);
    await assert.rejects(StudyPackage.checkAll(changed));
  }
});

test('locator comparisons keep case and distinguish exponents from baseline and subscript digits', async t => {
  const source = await seminar(t);
  const withMath = {...source, getText:async () => 'x²'};
  const match = value => replace(withMath,'readings/discussion.json', r => { r.evidence[0].match = value; });
  for (const value of ['X²','x2','x₂']) await assert.rejects(StudyPackage.checkAll(match(value)), /cited text/);
  await StudyPackage.checkAll(match('x²'));
});

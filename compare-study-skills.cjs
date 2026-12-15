'use strict';

const {isDeepStrictEqual} = require('node:util');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

const text = value => typeof value === 'string' && value.length && value === value.trim();
const unique = values => values.every(text) && new Set(values).size === values.length;

class ComparisonError extends Error {}
function check(condition, message) {
  if (!condition) throw new ComparisonError(message);
}

function validateReference({source, heldOut, conditions, cases}) {
  check(source === 'human' && heldOut === true && text(conditions?.scope) &&
    (text(conditions.goal) || conditions.goal === null) && /^[a-f0-9]{64}$/.test(conditions.evidenceSha256) &&
    text(conditions.settings?.model), 'Supply a held-out human reference with scope, evidence, goal and model settings.');
  check(Array.isArray(cases) && cases.length && unique(cases.map(row => row.id)) &&
    cases.every(row => ['item','exercise'].includes(row.type) && text(row.expected)),
    'List each expected classification once in the human reference.');
}

const passes = (observation, expected) =>
  observation.judgment === 'correct' && observation.classification === expected;
function validateCases(reference, {cases, unsupported}) {
  const expected = new Map(reference.cases.map(row => [row.id, row.expected]));
  const observation = value => value?.judgment === 'omitted' ? value.classification === null :
    ['correct','wrong'].includes(value?.judgment) && text(value.classification);
  check(Array.isArray(cases) && cases.length === expected.size && unique(cases.map(row => row.id)) &&
    cases.every(row => expected.has(row.id) && observation(row.first) &&
      (row.repair === undefined || (!passes(row.first, expected.get(row.id)) && observation(row.repair)))),
    'Include every held-out case exactly once, including omissions. Repair a failed case at most once.');
  check(['first','final'].every(stage => Number.isSafeInteger(unsupported?.[stage]) && unsupported[stage] >= 0),
    'Count unsupported additions at both stages.');
}

function summarize(reference, runs) {
  const observations = runs.map(run => new Map(run.cases.map(row => [row.id, row])));
  const total = reference.cases.length * runs.length;
  const exercises = reference.cases.filter(row => row.type === 'exercise').length * runs.length;
  let repairs = 0, fixed = 0;
  function stage(name) {
    let correct = 0, omitted = 0, wrongAnswers = 0, changed = 0, consistentlyWrong = 0;
    const additions = runs.reduce((sum, run) => sum + run.unsupported[name], 0);
    for (const entry of reference.cases) {
      const labels = new Set();
      let incorrect = 0;
      for (const rows of observations) {
        const {first, repair} = rows.get(entry.id);
        const result = name === 'final' && repair ? repair : first;
        labels.add(result.classification);
        const pass = passes(result, entry.expected);
        if (pass) correct++;
        else if (result.judgment === 'omitted') omitted++;
        else {
          incorrect++;
          if (entry.type === 'exercise' && result.judgment === 'wrong') wrongAnswers++;
        }
        if (name === 'final' && repair) {
          repairs++;
          if (pass) fixed++;
        }
      }
      if (labels.size > 1) changed++;
      if (incorrect === runs.length) consistentlyWrong++;
    }
    return {accuracy:[correct,total], omissions:[omitted,total],
      unsupportedAdditions:[additions,total - omitted + additions], wrongAnswers:[wrongAnswers,exercises],
      classificationChanges:[changed,reference.cases.length], consistentlyWrong:[consistentlyWrong,reference.cases.length]};
  }
  const first = stage('first'), final = stage('final');
  return {first, final, repairs:[repairs,total - first.accuracy[0]], successfulRepairs:[fixed,repairs]};
}

function compare(pin, {mode, runs}) {
  const {reference, frozenAt, sha256} = pin;
  check(sha256 === digest({reference, frozenAt}), 'The frozen reference changed.');
  validateReference(reference);
  check(['synthetic','recorded'].includes(mode) && Array.isArray(runs) && runs.length === 6 &&
    unique(runs.map(r => r.runId)) && unique(runs.map(r => r.contextId)) && runs.every(r => r.independent === true),
    'Require six independent run and context IDs and a synthetic or recorded comparison.');
  const versions = [...new Set(runs.map(r => r.version))];
  check(versions.length === 2 && versions.every(v => text(v) && runs.filter(r => r.version === v).length === 3),
    'Require three runs for each of two skill versions.');
  for (const run of runs) {
    check(run.referenceSha256 === sha256 && text(run.startedAt) &&
      Date.parse(run.startedAt) >= Date.parse(frozenAt) && Date.parse(run.startedAt) <= Date.now() &&
      isDeepStrictEqual(run.conditions, reference.conditions),
      'Keep the reference, scope, goal, model settings and evidence fixed. Start after freezing.');
    validateCases(reference, run);
  }
  return {mode, limit:mode === 'synthetic' ? 'Synthetic replay only. No empirical estimate.' :
    'Reported runs only. Three runs do not establish population accuracy.',
    versions:versions.map(version => summarize(pin.reference, runs.filter(r => r.version === version)))};
}

function main(args) {
  const [action, source, target] = args;
  check(args.length === 3 && ['freeze','compare'].includes(action),
    'Use freeze REFERENCE.json PIN.json or compare PIN.json RUNS.json.');
  if (action === 'freeze') {
    const reference = read(source);
    validateReference(reference);
    const snapshot = {reference, frozenAt:new Date().toISOString()};
    const sha256 = digest(snapshot);
    fs.writeFileSync(target, JSON.stringify({...snapshot, sha256}) + '\n', {flag:'wx', mode:0o600});
    console.log(sha256);
  } else if (action === 'compare') {
    console.log(JSON.stringify(compare(read(source), read(target)), null, 2));
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof ComparisonError ? error.message : 'Check input files and choose a new destination for a frozen reference.');
  process.exitCode = 1;
}

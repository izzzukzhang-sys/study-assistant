'use strict';

const {createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');

const rule = 'study-markdown/v1';
const text = value => typeof value === 'string' && value.trim().length > 0;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function freeze(reference) {
  check(digest(reference?.source) && text(reference.scope) && typeof reference.independent === 'boolean'
    && !Object.hasOwn(reference, 'frozenHash'), 'Supply an unfrozen source inventory with its scope and independence status.');
  const {score} = require('../../study-package.cjs');
  score(reference, []);
  if (reference.types) {
    const {requested, reviewed, absent} = reference.types;
    const uniqueTypes = list => Array.isArray(list) && list.every(type => typeof type === 'string' && /^[a-z-]+$/.test(type))
      && new Set(list).size === list.length;
    check(uniqueTypes(requested) && requested.length && uniqueTypes(reviewed) && uniqueTypes(absent)
      && reviewed.every(type => requested.includes(type)) && absent.every(type => reviewed.includes(type)),
      'List requested, reviewed and absent content types consistently.');
  }
  const frozenHash = createHash('sha256').update(JSON.stringify(reference)).digest('hex');
  return {...reference, frozenHash};
}

function metrics(inventory, items, report, attempts) {
  const present = [...new Set(items.map(item => item.type || item.kind))];
  const {requested, reviewed, absent} = inventory.types || {requested:present, reviewed:present, absent:[]};
  check(!absent.some(type => present.includes(type)), 'A delivered type cannot be marked absent.');
  const list = types => types.join(', ') || 'None';
  const ratio = (list, predicate) => list.filter(predicate).length + '/' + list.length;
  const exercises = items.filter(item => item.kind === 'exercise');
  const visuals = items.filter(item => item.kind === 'visual');
  const links = items.reduce((count, item) => count + item.dependencies.length, 0);
  const results = {
    Inventory:inventory.independent ? 'Independent source review' : 'Independence lost — drafts seen',
    'Requested types':list(requested),
    'Reviewed types':list(reviewed),
    'No relevant material':list(absent),
    'Missed references':report.eligible ? report.misses.length + '/' + report.eligible : 'None eligible',
    'Unsupported additions':report.unsupported.length + '/' + attempts,
    'Uncertain items':report.uncertain.length + '/' + attempts,
    'Unchecked locations':String(inventory.unchecked.length),
    'Unresolved gaps':report.gaps.length ? ratio(report.gaps, gap => gap.outcome !== 'supplemented') : 'None'
  };
  if (exercises.length) {
    results['Verified exercises'] = ratio(exercises, item =>
      ['Independently verified','Textbook confirmed'].includes(item.verification));
    results['Reverse calculations'] = ratio(exercises, item => text(item.fields?.['Reverse calculation'])) + ' exercises';
    for (const label of ['Disputed','Unverified','Unresolved']) {
      results[label + ' answers'] = ratio(exercises, item => item.verification === label);
    }
  }
  if (visuals.length) results['Checked visual reconstructions'] = ratio(visuals, item => item.fields?.['Visual check'] === 'Pass');
  if (links) results['Required links'] = links + '/' + links + ' resolved';
  return results;
}

function dependencies(items, id) {
  const byId = items instanceof Map ? items : new Map(items.map(item => [item.id, item]));
  const ids = require('./study-markdown.js').dependencyIds(byId, id);
  return Object.fromEntries(ids.map(key => [key, byId.get(key).hash]));
}

function passing(row, producer) {
  check(row?.rule === rule && digest(row.hash) && Number.isSafeInteger(row.revision) && row.revision > 0
    && text(row.reviewer) && text(producer) && row.reviewer.trim().toLowerCase() !== producer.trim().toLowerCase()
    && text(row.method) && text(row.reason) && typeof row.fidelity === 'boolean' && typeof row.context === 'boolean',
    'Require an independent review with method, reason, revision and current rule.');
  return row.fidelity && row.context && !row.uncertain;
}

function checkedRevision(first, producer) {
  const passed = passing(first, producer);
  if (!Object.hasOwn(first, 'recheck')) {
    check(passed && !first.withheld, 'Send a failed item to its owner for one repair and recheck.');
    return first;
  }
  const next = first.recheck;
  check(!passed && next && !Object.hasOwn(next, 'recheck'), 'Only a failed item may have one recheck.');
  check(next.id === first.id && next.revision > first.revision && first.hash !== next.hash
    && next.repairedBy === producer, 'Only the owner can repair the same item in a new revision.');
  const repaired = passing(next, producer);
  check(repaired !== Boolean(first.withheld), 'After a failed recheck, withhold the claim from delivery.');
  return next;
}

function review({book, items, reference, checks, decision}) {
  const {score, decide} = require('../../study-package.cjs');
  const {frozenHash, ...inventory} = reference;
  const start = book.start ?? 1;
  const end = book.end ?? book.source.pages;
  check(freeze(inventory).frozenHash === frozenHash && inventory.source === book.source.sha256
    && ['startAnchor','endAnchor','startY','endY'].every(key => inventory[key] === book[key])
    && inventory.scope === book.scope && inventory.pages.length === end - start + 1
    && new Set(inventory.pages).size === inventory.pages.length
    && inventory.pages.every(page => page >= start && page <= end),
    'The frozen inventory must match this source and scope.');
  const withheld = checks.filter(row => row.withheld);
  const byId = new Map(checks.filter(row => !row.withheld).map(row => [row.id, row]));
  const graph = new Map(items.map(item => [item.id, item]));
  check(new Set(checks.map(row => row.id)).size === checks.length
    && byId.size === items.length && graph.size === items.length,
    'Supply exactly one review per learning item.');
  const approvals = [];
  const candidates = items.map(item => {
    const {id, revision, hash, kind} = item;
    const row = checkedRevision(byId.get(id), item.producer);
    check(row.revision === revision && row.hash === hash,
      'Review the exact item revision before delivery.');
    const deps = dependencies(graph, id);
    check(isDeepStrictEqual(row.dependencies, deps), 'Recheck changed dependencies before delivery.');
    approvals.push({id, revision, hash, dependencies:deps, rule});
    return {id, kind, reference:row.reference, fidelity:true, context:true};
  });
  const unchecked = [...inventory.unchecked];
  if (inventory.types) {
    for (const name of inventory.types.requested) {
      if (!inventory.types.reviewed.includes(name)) unchecked.push('Not reviewed · ' + name);
    }
  }
  if (!inventory.independent) unchecked.push('Coverage was not independently reviewed.');
  const gaps = inventory.gaps.map(({id, readingId, description, critical}) => ({id, readingId, description, critical}));
  const certain = candidates.filter((_, i) => !items[i].uncertain && items[i].fields?.Status !== 'Source only');
  const {report, supplements} = decide(score({...inventory, unchecked, gaps}, certain), decision);
  for (const item of items) {
    if (item.uncertain) report.uncertain.push(item.title || item.id);
  }
  for (const first of withheld) {
    const final = checkedRevision(first, first.producer);
    if (final.uncertain) report.uncertain.push('Uncertain notation withheld after review.');
    else report.unsupported.push('Unsupported claim withheld after review.');
  }
  const supported = new Set(supplements.map(entry => entry.gapId));
  report.gaps = gaps.map(gap => {
    let outcome = gap.critical ? report.research.decision : 'skipped';
    if (outcome === 'supplemented' && !supported.has(gap.id)) outcome = 'unresolved';
    return {...gap, outcome};
  });
  report.metrics = metrics(inventory, items, report, checks.length);
  return {report, supplements, approvals};
}

module.exports = {freeze, dependencies, review};

'use strict';

const { passages, goals, connections, planFor, pageLabel } = Study;
const storagePrefix = 'study-assistant/v1/' + BookSource.digest + '/';
let pdfURL = null;
const memory = new Map();
let canSave = true;

function storageError() {
  canSave = false;
  document.querySelector('#save-status').textContent = 'Browser storage is unavailable. Progress lasts for this session.';
}
function load(key) {
  if (canSave) {
    try {
      const value = localStorage.getItem(storagePrefix + key);
      if (value !== null) memory.set(key, value);
      else memory.delete(key);
    } catch { storageError(); }
  }
  return memory.get(key);
}
function save(key, value) {
  memory.set(key, value);
  if (canSave) {
    try { localStorage.setItem(storagePrefix + key, value); }
    catch { storageError(); }
  }
}
function passageStatus(id) {
  if (load('read/' + id)) return 'Read';
  return load('visited/' + id) ? 'Visited' : 'Unread';
}
function savedChoice(record, key) {
  const value = load(key);
  return Object.hasOwn(record, value) ? value : Object.keys(record)[0];
}
let goalId = savedChoice(goals, 'goal');
let startId = savedChoice(goals[goalId].starts, 'start/' + goalId);
let mode = 'map';
let evidence = null;
const order = () => planFor(goalId, startId);
const recommended = () => order().find(id => passageStatus(id) !== 'Read');
let selected = recommended() || goals[goalId].target;
const root = document.querySelector('#workspace');
const goalMenu = document.querySelector('#goal');
const startMenu = document.querySelector('#start');

// All passage text and identifiers come from the verified edition in study.js.
function pdfLink(id, label, className = '') {
  if (!pdfURL) {
    const prompt = className === 'primary' ? 'Choose Book 1 for ' + pageLabel(id) : label;
    return '<button data-attach class="' + (className || 'text-action') + '" title="Choose your Book 1 PDF">' + prompt + '</button>';
  }
  return '<a class="' + className + '" data-visit="' + id + '" target="_blank" rel="noopener" href="' +
    pdfURL + '#page=' + passages[id].page + '">' + label + '</a>';
}
function setMenus() {
  goalMenu.replaceChildren(...Object.entries(goals).map(([key, g]) => new Option(g.name, key)));
  startMenu.replaceChildren(...Object.entries(goals[goalId].starts).map(([key, s]) => new Option(s.label, key)));
  goalMenu.value = goalId;
  startMenu.value = startId;
}
function evidencePanel() {
  if (evidence === null) return '';
  const link = connections[evidence];
  return '<div class="evidence"><div class="section-title"><h3>' +
    (link.inferred ? 'Inferred connection' : 'Textbook connection') +
    '</h3><button type="button" class="text-action" data-close>Close</button></div><p>' + link.reason +
    '</p><div class="refs">' + [link.from, link.to].map(id => pdfLink(id, passages[id].name + ' · ' + pageLabel(id))).join('') +
    '</div></div>';
}
function mapPanel() {
  const p = passages[selected];
  const branches = connections.flatMap((link,index) => {
    if (link.from !== selected && link.to !== selected) return [];
    const outgoing = link.from === selected;
    const other = outgoing ? link.to : link.from;
    const sentence = passages[link.from].name + ' ' + link.label + ' ' + passages[link.to].name;
    return '<div class="branch"><button data-edge="' + index +
      '" class="edge" aria-label="View connection evidence: ' + sentence + (link.inferred ? ' (inferred)' : '') + '" title="' + sentence + '" aria-expanded="' + (evidence === index) +
      '"><span>' + (outgoing ? '↓ ' : '↑ ') + link.label + '</span>' + (link.inferred ? '<small>Inferred</small>' : '') +
      '</button><button class="neighbor" data-explore="' + other + '">' + passages[other].name +
      '<small>' + pageLabel(other) + '</small></button></div>';
  });
  return '<section class="panel map" aria-label="Passage connections"><div class="map-head"><h2>Concept map</h2></div>' +
    '<div class="graph"><div class="center-node"><strong class="node-title">' + p.name +
    '</strong><small>Reading ' + p.reading + ' · ' + pageLabel(selected) + '</small></div><div class="branches">' +
    branches.join('') + '</div></div>' + evidencePanel() + '</section>';
}
function passagePanel(next) {
  const p = passages[selected];
  const state = passageStatus(selected);
  const heading = selected === next ? 'Recommended next' : 'Exploring the book';
  const finish = state === 'Visited' ? '<button class="secondary" data-finish>Finish and continue</button>' : '';
  const resume = next && selected !== next ? '<button class="text-action" data-resume>Return to next passage</button>' : '';
  return '<section class="panel reading"><p class="eyebrow">' + heading + ' · Reading ' + p.reading +
    '</p><h2 id="passage-title" tabindex="-1">' + p.name + '</h2><p>' + p.task + '</p><h3>Why here?</h3><p class="muted">' + p.why +
    '</p><div class="actions">' + pdfLink(selected,'Read ' + pageLabel(selected),'primary') + finish +
    '</div><span class="state">' + state + '</span><div>' + resume + '</div></section>';
}
function routePanel(ids, next) {
  return '<section class="panel route"><div class="section-title"><h3>' + (next ? 'Your reading order' : 'Route complete') +
    '</h3></div><ol>' + ids.map(id => '<li><button data-explore="' + id + '"' + (id === next ? ' aria-current="step"' : '') +
      ' title="' + passages[id].name + '">' + (passageStatus(id) === 'Read' ? '✓ ' : '') + pageLabel(id) + '</button></li>').join('') + '</ol></section>';
}
function checklist(ids) {
  const byPage = Object.keys(passages).sort((a,b) => passages[a].page - passages[b].page);
  return '<section class="panel coverage"><p class="eyebrow">Book 1 · Pilot passages</p><h2>Book checklist</h2><div class="table-scroll"><table>' +
    '<thead><tr><th>Reading</th><th>Passage</th><th>PDF</th><th>Progress</th></tr></thead><tbody>' +
    byPage.map(id => '<tr><td>' + passages[id].reading + '</td><td><button class="text-action" data-explore="' + id + '">' +
      passages[id].name + '</button>' + (ids.includes(id) ? '<br><small>On your route</small>' : '') + '</td><td>' +
      pdfLink(id,pageLabel(id)) + '</td><td>' + passageStatus(id) + '</td></tr>').join('') + '</tbody></table></div></section>';
}
function render() {
  const ids = order();
  const read = ids.filter(id => passageStatus(id) === 'Read').length;
  const next = recommended();
  document.querySelector('#progress-label').textContent = read + ' of ' + ids.length + (ids.length === 1 ? ' passage read' : ' passages read');
  const bar = document.querySelector('#progress');
  bar.max = ids.length;
  bar.value = read;
  document.querySelector('#map-tab').setAttribute('aria-current', mode === 'map' ? 'page' : 'false');
  document.querySelector('#coverage-tab').setAttribute('aria-current', mode === 'coverage' ? 'page' : 'false');
  root.innerHTML = mode === 'coverage' ? checklist(ids) :
    '<div class="desk">' + mapPanel() + passagePanel(next) + '</div>' + routePanel(ids,next);
}
function resume() {
  selected = recommended() || goals[goalId].target;
  mode = 'map';
  evidence = null;
  render();
}
goalMenu.onchange = () => {
  goalId = goalMenu.value;
  save('goal', goalId);
  startId = savedChoice(goals[goalId].starts, 'start/' + goalId);
  setMenus();
  resume();
};
startMenu.onchange = () => {
  startId = startMenu.value;
  save('start/' + goalId, startId);
  resume();
};
document.querySelector('#map-tab').onclick = resume;
document.querySelector('#coverage-tab').onclick = () => { mode = 'coverage'; render(); };
function recordVisit(button) {
  save('visited/' + button.dataset.visit,'1');
  // Keep the actual anchor alive while the browser starts the PDF navigation.
  setTimeout(render, 0);
}
root.onauxclick = event => {
  const link = event.target.closest('a[data-visit]');
  if (event.button === 1 && link) recordVisit(link);
};
root.onclick = event => {
  const button = event.target.closest('button,a');
  if (!button) return;
  const data = button.dataset;
  if ('attach' in data) { document.querySelector('#attach').click(); return; }
  if ('visit' in data) {
    recordVisit(button);
    return;
  }
  if ('finish' in data && passageStatus(selected) === 'Visited') {
    save('read/' + selected,'1');
    resume();
    document.querySelector('#passage-title').focus();
    return;
  }
  if ('resume' in data) { resume(); document.querySelector('#passage-title').focus(); return; }
  const previousEdge = evidence;
  if ('explore' in data) { selected = data.explore; mode = 'map'; evidence = null; }
  if ('edge' in data) { const index = Number(data.edge); evidence = evidence === index ? null : index; }
  if ('close' in data) evidence = null;
  render();
  if ('edge' in data) root.querySelector('[data-edge="' + data.edge + '"]')?.focus();
  if ('close' in data) root.querySelector('[data-edge="' + previousEdge + '"]')?.focus();
  if ('explore' in data) document.querySelector('#passage-title').focus();
};
window.addEventListener('storage', event => {
  if (event.key === null || event.key.startsWith(storagePrefix)) {
    const nextGoal = savedChoice(goals,'goal');
    const nextStart = savedChoice(goals[nextGoal].starts,'start/' + nextGoal);
    if (goalId === nextGoal && startId === nextStart) { render(); return; }
    goalId = nextGoal;
    startId = nextStart;
    setMenus();
    resume();
  }
});
setMenus();
render();
BookSource.connect(document.querySelector('#attach'), document.querySelector('#file-status'), url => {
  pdfURL = url;
  render();
});

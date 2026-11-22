'use strict';

let { passages, goals, connections } = Study;
let storagePrefix = 'study-assistant/v1/' + BookSource.digest + '/';
let whole = null, verifiedCFA = true;
const pageLabel = id => Study.pageLabel(id, passages);
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const readingLabel = p => escapeHTML(typeof p.reading === 'number' ? 'Reading '+p.reading : p.reading);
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
const order = () => Study.planFor(goalId, startId,{goals,passages});
let practiceSession = String(Date.now()) + '-' + Math.random();
try {
  practiceSession = sessionStorage.getItem('study-practice-session') || practiceSession;
  sessionStorage.setItem('study-practice-session', practiceSession);
} catch {}


function practiceAttempts() {
  return JSON.parse(load('practice/discounting') || '[]');
}

function practiceProgress() {
  if (!verifiedCFA || !pdfURL) return {};
  return Practice.progress(practiceAttempts(), practiceSession);
}

function recommended() {
  const next = order().find(id => passageStatus(id) !== 'Read');
  if (next === 'npv' && passageStatus('present') === 'Read') {
    const progress = practiceProgress();
    if (progress.qualified && (progress.question || progress.delayed?.correct === false) &&
        !load('practice/reviewed')) return 'present';
  }
  return next;
}
let selected = recommended() || goals[goalId].target;
const root = document.querySelector('#workspace');
const goalMenu = document.querySelector('#goal');
const startMenu = document.querySelector('#start');

function pdfLink(id, label, className = '', page = passages[id].page) {
  if (!pdfURL) {
    const prompt = className === 'primary' ? 'Open PDF for ' + pageLabel(id) : label;
    return '<button data-attach class="' + (className || 'text-action') + '">' + escapeHTML(prompt) + '</button>';
  }
  return '<a class="' + className + '" data-visit="' + id + '" target="_blank" rel="noopener" href="' +
    pdfURL + '#page=' + page + '">' + escapeHTML(label) + '</a>';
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
    (link.term ? 'Shared vocabulary' : link.inferred ? 'Inferred connection' : 'Textbook connection') +
    '</h3><button type="button" class="text-action" data-close>Close</button></div><p>' + escapeHTML(link.reason) +
    '</p><div class="refs">' + [link.from, link.to].map((id,i) => {
      if (!link.term) return pdfLink(id, passages[id].name + ' · ' + pageLabel(id));
      const page = i ? link.toPage : link.fromPage;
      return '<div>'+pdfLink(id, passages[id].name+' · p. '+page,'',page)+'<blockquote>'+
        escapeHTML(BookIndex.excerpt(whole.pages[page-1].text,link.term))+'</blockquote></div>';
    }).join('') +
    '</div></div>';
}
function mapPanel() {
  const p = passages[selected];
  const branches = connections.flatMap((link,index) => {
    if (link.from !== selected && link.to !== selected) return [];
    const outgoing = link.from === selected;
    const other = outgoing ? link.to : link.from;
    const sentence = escapeHTML(passages[link.from].name + ' ' + link.label + ' ' + passages[link.to].name);
    return '<div class="branch"><button data-edge="' + index +
      '" class="edge" aria-label="View connection evidence: ' + sentence + (link.inferred ? ' (inferred)' : '') + '" title="' + sentence + '" aria-expanded="' + (evidence === index) +
      '"><span>' + (link.term ? '↔ ' : outgoing ? '↓ ' : '↑ ') + escapeHTML(link.label) + '</span>' + (link.inferred ? '<small>Inferred</small>' : '') +
      '</button><button class="neighbor" data-explore="' + other + '">' + escapeHTML(passages[other].name) +
      '<small>' + pageLabel(other) + '</small></button></div>';
  });
  return '<section class="panel map" aria-label="Passage connections"><div class="map-head"><h2>Concept map</h2></div>' +
    '<div class="graph"><div class="center-node"><strong class="node-title">' + escapeHTML(p.name) +
    '</strong><small>' + readingLabel(p) + ' · ' + pageLabel(selected) + '</small></div><div class="branches">' +
    (branches.join('') || '<small>No cross-reading match found for this section.</small>') + '</div></div>' + evidencePanel() + '</section>';
}
function practicePanel(next) {
  if (selected !== 'present' || !verifiedCFA || !pdfURL) return '';
  const progress = practiceProgress();
  const question = progress.question;
  const review = next === 'present' && passageStatus('present') === 'Read';
  const attempts = practiceAttempts();
  const feedback = attempts.at(-1);
  const feedbackHTML = feedback ? '<p role="status">' + (feedback.correct ? 'Correct. ' : 'Review this calculation. ') +
    escapeHTML(feedback.explanation) + '</p>' : '';
  let task = '<p>Two correct applications recorded. A fresh check will be available in a later session.</p>';
  if (progress.delayed) {
    task = progress.delayed.correct ? '<p>Later application passed.</p>' :
      '<p>Review the discounting example before continuing to NPV.</p>';
  } else if (question) {
    task = '<p data-attempt-count="' + attempts.length + '">' + escapeHTML(question.prompt) + '</p><div class="actions">' +
      question.choices.map((choice, index) => '<button class="secondary" data-answer="' + index +
        '">' + escapeHTML(choice) + '</button>').join('') + '</div>';
  }
  const continueButton = review && progress.delayed && !progress.delayed.correct
    ? '<button class="secondary" data-practice-reviewed>Finish discounting review</button>' : '';
  return '<div class="evidence"><h3>' + (progress.qualified ? 'Discounting check' : 'Discounting practice') +
    '</h3>' + feedbackHTML + task + continueButton + '</div>';
}

function passagePanel(next) {
  const p = passages[selected];
  const state = passageStatus(selected);
  const heading = selected === next ? 'Recommended next' : 'Exploring the book';
  const finish = state === 'Visited' ? '<button class="secondary" data-finish>Finish and continue</button>' : '';
  const terms = p.terms?.length ? '<h3>Trace a term across the book</h3><div class="term-list">'+p.terms.map(term=>'<button class="secondary" data-term="'+escapeHTML(term)+'">'+escapeHTML(term)+'</button>').join('')+'</div>' : '';
  const resume = next && selected !== next ? '<button class="text-action" data-resume>Return to next passage</button>' : '';
  return '<section class="panel reading"><p class="eyebrow">' + heading + ' · ' + readingLabel(p) +
    '</p><h2 id="passage-title" tabindex="-1">' + escapeHTML(p.name) + '</h2>' + (p.source ? '<h3>From the PDF</h3>' : '')+'<p>' + escapeHTML(p.task) + '</p><h3>Why here?</h3><p class="muted">' + escapeHTML(p.why) +
    '</p><div class="actions">' + pdfLink(selected,'Read ' + pageLabel(selected),'primary') + finish +
    '</div><span class="state">' + state + '</span><div>' + resume + '</div>'+terms+practicePanel(next)+'</section>';
}
function routePanel(ids, next) {
  return '<section class="panel route"><div class="section-title"><h3>' + (next ? 'Your reading order' : 'Route complete') +
    '</h3></div><ol>' + ids.map(id => '<li><button data-explore="' + id + '"' + (id === next ? ' aria-current="step"' : '') +
      ' title="' + escapeHTML(passages[id].name) + '">' + (passageStatus(id) === 'Read' && id !== next ? '✓ ' : '') + pageLabel(id) + '</button></li>').join('') + '</ol></section>';
}
function checklist(ids) {
  const byPage = Object.keys(Study.passages).sort((a,b) => passages[a].page - passages[b].page);
  return '<section class="panel coverage"><p class="eyebrow">Book 1 · Pilot passages</p><h2>Book checklist</h2><div class="table-scroll"><table>' +
    '<thead><tr><th>Reading</th><th>Passage</th><th>PDF</th><th>Progress</th></tr></thead><tbody>' +
    byPage.map(id => '<tr><td>' + passages[id].reading + '</td><td><button class="text-action" data-explore="' + id + '">' +
      passages[id].name + '</button>' + (ids.includes(id) ? '<br><small>On your route</small>' : '') + '</td><td>' +
      pdfLink(id,pageLabel(id)) + '</td><td>' + passageStatus(id) + '</td></tr>').join('') + '</tbody></table></div></section>';
}
let query = '', resultLimit = 25, explanationsFirst = true;
function sectionForPage(n) {
  const group = whole.groups.find(g => g.page<=n && g.end>=n);
  return group.sections.find(s => s.page<=n && s.end>=n);
}
function searchResults() {
  const term = query.trim().toLowerCase();
  if (!term) return '';
  const hits = BookIndex.search(whole.pages,term,explanationsFirst);
  const results = hits.slice(0,resultLimit).map(({page:n,rank,position}) => {
    const s=sectionForPage(n);
    return '<li><div>'+pdfLink(s.id,'PDF p. '+n,'',n)+' · <button class="text-action" data-section="'+s.id+'">'+escapeHTML(s.name)+'</button></div><small>'+
      ['Possible definition','Emphasized term','Mention'][rank]+'</small><p>'+escapeHTML(BookIndex.excerpt(whole.pages[n-1].text,term,260,position))+'</p></li>';
  });
  return '<p class="muted">'+hits.length+' matching '+(hits.length===1?'page':'pages')+'</p><ul class="hits">'+results.join('')+
    '</ul>'+(hits.length>resultLimit?'<button class="secondary" data-more>Show more pages</button>':'');
}
function wholeBook(ids) {
  const groups=whole.groups.map(g => '<details class="book-group"><summary>'+escapeHTML(g.title)+' <small>· pp. '+g.page+'–'+g.end+'</small></summary><ul>'+
    g.sections.map(s=>'<li><button class="text-action" data-section="'+s.id+'">'+escapeHTML(s.name)+'</button><span>'+
       pdfLink(s.id,pageLabel(s.id))+' · '+passageStatus(s.id)+'</span></li>').join('')+'</ul></details>').join('');
  return '<section class="panel coverage"><h2>Whole book</h2><p class="muted">'+whole.pages.length+' PDF pages · '+
    whole.groups.reduce((sum,g)=>sum+g.sections.length,0)+' indexed sections · '+whole.links.length+' shared-term connections</p>'+
    '<label class="book-search">Search all pages<input id="book-search" type="search" placeholder="Find a term or phrase…" value="'+escapeHTML(query)+'"></label>'+
    '<label id="sort-label"'+(query.trim()?'':' hidden')+'>Search order <select id="search-order"><option value="explain">Explanations first</option><option value="page"'+(explanationsFirst?'':' selected')+'>Page order</option></select></label>'+
    '<div id="book-results">'+searchResults()+'</div><div id="book-groups"'+(query.trim()?' hidden':'')+'>'+groups+'</div></section>'+
    (verifiedCFA ? '<details class="worked-list"><summary>Worked CFA reading plans</summary>'+checklist(ids)+'</details>' : '');
}
function refreshResults() {
  root.querySelector('#book-results').innerHTML=searchResults();
  root.querySelector('#book-groups').hidden=Boolean(query.trim());
  root.querySelector('#sort-label').hidden=!query.trim();
}
root.addEventListener('change',event=>{
  if (event.target.id==='search-order') { explanationsFirst=event.target.value==='explain'; resultLimit=25; refreshResults(); }
});
root.addEventListener('input',event=>{
  if (event.target.id==='book-search') { query=event.target.value; resultLimit=25; refreshResults(); }
});
function render() {
  const openRows = mode==='coverage' ? [...root.querySelectorAll('details')].map(row=>row.open) : [];
  const ids = order();
  const read = ids.filter(id => passageStatus(id) === 'Read').length;
  const next = recommended();
  document.querySelector('#progress-label').textContent = read + ' of ' + ids.length + (ids.length === 1 ? ' passage read' : ' passages read');
  const bar = document.querySelector('#progress');
  bar.max = ids.length;
  bar.value = read;
  document.querySelector('#map-tab').setAttribute('aria-current', mode === 'map' ? 'page' : 'false');
  document.querySelector('#coverage-tab').setAttribute('aria-current', mode === 'coverage' ? 'page' : 'false');
  root.innerHTML = mode === 'coverage' ? (whole ? wholeBook(ids) : checklist(ids)) :
    '<div class="desk">' + mapPanel() + passagePanel(next) + '</div>' + routePanel(ids,next);
  if (openRows.length) root.querySelectorAll('details').forEach((row,i)=>{row.open=Boolean(openRows[i]);});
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
  if ('answer' in data && selected === 'present') {
    const question = practiceProgress().question;
    if (!question) return;
    const attempts = practiceAttempts();
    if (Number(root.querySelector('[data-attempt-count]')?.dataset.attemptCount) !== attempts.length) {
      render();
      return;
    }
    const attempt = {
      id: question.id, correct: Number(data.answer) === question.answer,
      unaided: true, session: practiceSession, time: Date.now(),
      explanation: question.explanation
    };
    save('practice/discounting', JSON.stringify([...attempts, attempt]));
    render();
    root.querySelector('.reading [role="status"]')?.setAttribute('tabindex', '-1');
    root.querySelector('.reading [role="status"]')?.focus();
    return;
  }
  if ('practiceReviewed' in data) {
    save('practice/reviewed', '1');
    resume();
    return;
  }
  if ('term' in data) {
    query=data.term; resultLimit=25; mode='coverage'; render();
    document.querySelector('#book-search').focus(); return;
  }
  if ('more' in data) { resultLimit+=25; refreshResults(); return; }
  if ('section' in data) {
    const id=data.section;
    goalId=Object.keys(goals).find(key=>goals[key].sections?.includes(id));
    const index=goals[goalId].sections.indexOf(id);
    startId=index ? 'at-'+index : 'begin';
    save('goal',goalId); save('start/'+goalId,startId);
    setMenus(); resume();
    selected=id; render();
    document.querySelector('#passage-title').focus();
    return;
  }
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
BookSource.connect(document.querySelector('#attach'), document.querySelector('#file-status'), book => {
  pdfURL = book.url;
  whole = book.index;
  verifiedCFA = book.digest === BookSource.digest;
  storagePrefix='study-assistant/v1/'+book.digest+'/';
  ({passages,goals,connections}=BookIndex.catalog(whole,verifiedCFA ? Study : null));
  goalId=savedChoice(goals,'goal');
  startId=savedChoice(goals[goalId].starts,'start/'+goalId);
  selected=recommended() || goals[goalId].target;
  evidence=null; query=''; resultLimit=25;
  document.querySelector('#book-name').textContent=book.title;
  document.title=book.title+' · Study Assistant';
  mode=book.showContents ? 'coverage' : 'map';
  root.replaceChildren();
  setMenus();
  render();
});

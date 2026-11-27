'use strict';

let passages, goals, connections;
let storagePrefix;
let whole = null, verifiedCFA = false;
let chapterSummaries;
const pageLabel = id => Study.pageLabel(id, passages);
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const readingLabel = p => escapeHTML(typeof p.reading === 'number' ? 'Reading '+p.reading : p.reading);
let pdfURL = null;
const learning = LearningStore.create({
  getStorage: () => localStorage,
  onUnavailable: storageError,
  parseAttempts: Practice.parseAttempts
});

function storageError() {
  document.querySelector('#save-status').textContent = 'Browser storage is unavailable. Progress lasts for this session.';
}
function load(key) {
  return learning.get(storagePrefix + key);
}
function save(key, value) {
  learning.set(storagePrefix + key, value);
}
function passageStatus(id) {
  if (load('read/' + id)) return 'Read';
  return load('visited/' + id) ? 'Visited' : 'Unread';
}
function savedChoice(record, key) {
  const value = load(key);
  return Object.hasOwn(record, value) ? value : Object.keys(record)[0];
}
let goalId, startId, selected;
let mode = 'map';
let conceptView = {};
let conceptMapBook;
let correlationBook, correlationState;
const correlationStarPrefix = 'correlation/star/';
let evidence = null;
const order = () => Study.planFor(goalId, startId,{goals,passages});
let practiceSession = String(Date.now()) + '-' + Math.random();
try {
  practiceSession = sessionStorage.getItem('study-practice-session') || practiceSession;
  sessionStorage.setItem('study-practice-session', practiceSession);
} catch {}


function practiceAttempts() {
  return learning.attempts(storagePrefix);
}

function practicePlan(attempts = practiceAttempts()) {
  if (!verifiedCFA || !pdfURL) return null;
  const reviewed = new Set([load('practice/reviewed')]);
  for (const attempt of attempts) {
    if (attempt.eventId && load('practice/reviewed/' + attempt.eventId)) reviewed.add(attempt.eventId);
  }
  return Practice.plan(attempts, practiceSession, reviewed);
}

function recommended() {
  const next = order().find(id => passageStatus(id) !== 'Read');
  if (next === 'npv' && passageStatus('present') === 'Read') {
    if (practicePlan()?.blocksReading) return 'present';
  }
  return next;
}
const root = document.querySelector('#workspace');
const goalMenu = document.querySelector('#goal');
const startMenu = document.querySelector('#start');
const appShell = document.querySelector('#app-shell');
const deskContent = document.querySelector('#desk-content');
const sidebarNav = document.querySelector('#workspace-nav');
const sidebarToggle = document.querySelector('#sidebar-toggle');
const compactLayout = window.matchMedia('(max-width: 760px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const conceptTab = document.querySelector('#concept-tab');
const correlationTab = document.querySelector('#correlation-tab');
const notebookTab = document.querySelector('#notebook-tab');
const notebookRoot = document.querySelector('#notebook-workspace');
let notebook;

function pdfLink(id, label, className = '', page = passages[id].page) {
  return '<a class="' + className + '"' + (id ? ' data-visit="' + id + '"' : '') + ' target="_blank" rel="noopener" href="' +
    pdfURL + '#page=' + page + '">' + escapeHTML(label) + '</a>';
}
function setMenus() {
  if (verifiedCFA) {
    const routes = document.createElement('optgroup');
    const readings = document.createElement('optgroup');
    const reference = document.createElement('optgroup');
    routes.label = 'CFA study routes';
    readings.label = 'Book readings';
    reference.label = 'Reference';
    for (const [key, goal] of Object.entries(goals)) {
      const group = !goal.sections ? routes : /^Reading \d+\b/.test(goal.name) ? readings : reference;
      group.append(new Option(goal.name,key));
    }
    goalMenu.replaceChildren(routes,readings,reference);
  } else {
    goalMenu.replaceChildren(...Object.entries(goals).map(([key, goal]) => new Option(goal.name,key)));
  }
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
      const position = i ? link.toPosition : link.fromPosition;
      return '<div>'+pdfLink(id, passages[id].name+' · p. '+page,'',page)+'<blockquote>'+
        escapeHTML(BookIndex.excerpt(whole.pages[page-1].text,link.term,260,position))+'</blockquote></div>';
    }).join('') +
    '</div></div>';
}
function mapPanel() {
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
  return '<section class="panel map" aria-label="Passage connections"><div class="map-head"><h2>Passage connections</h2></div>' +
    '<div class="graph"><div class="branches">' +
    (branches.join('') || '<small>No cross-reading match found for this section.</small>') + '</div></div>' + evidencePanel() + '</section>';
}
function practicePanel() {
  if (selected !== 'present' || !verifiedCFA || !pdfURL) return '';
  const attempts = practiceAttempts();
  const plan = practicePlan(attempts);
  const question = plan.question;
  const feedback = plan.delayed || attempts.at(-1);
  const feedbackHTML = feedback ? '<p role="status">' + (feedback.correct ? 'Correct. ' : 'Review this calculation. ') +
    escapeHTML(feedback.explanation) + '</p>' : '';
  let task = '<p>Two correct applications recorded. A fresh check will be available in a later session.</p>';
  if (plan.phase === 'review') {
    task = '<p>Review the discounting example before continuing to NPV.</p>';
  } else if (plan.phase === 'ready') {
    task = plan.delayed.correct ? '<p>Later application passed.</p>' :
      '<p>Discounting review completed. Continue to NPV when you are ready.</p>';
  } else if (question) {
    task = '<p data-attempt-count="' + attempts.length + '">' + escapeHTML(question.prompt) + '</p><div class="actions">' +
      question.choices.map((choice, index) => '<button class="secondary" data-answer="' + index +
        '">' + escapeHTML(choice) + '</button>').join('') + '</div>';
  }
  const continueButton = plan.phase === 'review'
    ? '<button class="secondary" data-practice-reviewed="' + escapeHTML(plan.delayed.eventId || '1') + '">Finish discounting review</button>' : '';
  return '<div class="evidence"><h3>' + (plan.phase === 'practice' ? 'Discounting practice' : 'Discounting check') +
    '</h3>' + feedbackHTML + task + continueButton + '</div>';
}

function passagePanel(next) {
  const p = passages[selected];
  const state = passageStatus(selected);
  const finish = state === 'Visited' ? '<button class="secondary" data-finish>Finish and continue</button>' : '';
  const terms = p.terms?.length ? '<div class="reading-terms"><h3>Trace a term across the book</h3><div class="term-list">'+
    p.terms.map(term=>'<button class="secondary" data-term="'+escapeHTML(term)+'">'+escapeHTML(term)+'</button>').join('')+'</div></div>' : '';
  const resume = next && selected !== next ? '<button class="text-action" data-resume>Return to next passage</button>' : '';
  const label = p.reading !== p.name ? '<p class="reading-meta">' + readingLabel(p) + '</p>' : '';
  const status = state === 'Unread' ? '' : '<span class="state">' + state + '</span>';
  const afterHeading = p.task.slice(p.name.length);
  const body = p.source && p.task.slice(0,p.name.length).toLowerCase() === p.name.toLowerCase() && /^[\s:–—-]/.test(afterHeading)
    ? afterHeading.replace(/^[\s:–—-]+/,'') || p.task : p.task;
  return '<section class="panel reading">' + label + '<h1 id="passage-title" tabindex="-1">' + escapeHTML(p.name) + '</h1>' +
    '<p class="reading-text">' + escapeHTML(body) + '</p>' +
    (p.source ? '' : '<h3>Why here?</h3><p class="muted reading-text">' + escapeHTML(p.why) + '</p>') +
    '<div class="actions">' + pdfLink(selected,'Read ' + pageLabel(selected),'primary') +
    '<button class="secondary" data-formulas>Extract formulas</button>' + finish + status +
    '</div>' + (resume ? '<div class="reading-resume">' + resume + '</div>' : '') + terms + practicePanel() + '</section>';
}
function explanationExcerpt(page, position, term) {
  const excerpt=BookIndex.excerpt(whole.pages[page-1].text,term,260,position);
  const literal=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return excerpt.split(new RegExp('('+literal+')','giu')).map((piece,index)=>
    index%2 ? '<mark>'+escapeHTML(piece)+'</mark>' : escapeHTML(piece)).join('');
}

function explanationsPanel() {
  if (!whole || !passages[selected].source) return '';
  const suggestions = BookIndex.suggestExplanations(whole, selected);
  if (!suggestions.length) return '';
  return '<section class="panel explanations" aria-label="Possible explanations" data-passage="' + selected +
    '"><h2>Possible explanations</h2>' +
    suggestions.map((suggestion, index) => {
      const {term, fromPage, fromPosition, toPage, toPosition, to} = suggestion;
      return '<details class="explanation" data-explanation="' + escapeHTML(term) + '"' + (index === 0 ? ' open' : '') +
        '><summary><strong>' + escapeHTML(term) + '</strong><span class="explanation-pages">PDF p. ' + fromPage + ' → p. ' + toPage +
        '</span></summary><div class="explanation-sources"><div class="explanation-source"><h3>Current passage</h3><blockquote>' +
        explanationExcerpt(fromPage,fromPosition,term) + '</blockquote>' +
        pdfLink(selected,'Open use · PDF p. ' + fromPage,'',fromPage) + '</div>' +
        '<span class="explanation-direction" aria-hidden="true">→</span>' +
        '<div class="explanation-source explanation-destination"><h3>Suggested explanation</h3><p>' + escapeHTML(passages[to].name) +
        '</p><blockquote>' + explanationExcerpt(toPage,toPosition,term) + '</blockquote>' +
        pdfLink(to,'Read explanation · PDF p. ' + toPage,'',toPage) + '</div></div></details>';
    }).join('') + '</section>';
}
function routePanel(ids, next) {
  return '<section class="panel route"><div class="section-title"><h3>' + (next ? 'Your reading order' : 'Route complete') +
    '</h3></div><ol>' + ids.map(id => '<li><button data-explore="' + id + '"' + (id === next ? ' aria-current="step"' : '') +
      '><span>' + (passageStatus(id) === 'Read' && id !== next ? '✓ ' : '') + escapeHTML(passages[id].name) +
      '</span><small>' + pageLabel(id) + '</small></button></li>').join('') + '</ol></section>';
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
function searchResults() {
  const term = query.trim();
  if (!term) return '';
  const hits = BookIndex.search(whole.pages,term,explanationsFirst);
  const results = hits.slice(0,resultLimit).map(({page:n,rank,position}) => {
    const s=BookIndex.sectionAt(whole,n,position);
    const source=s ? pdfLink(s.id,'PDF p. '+n,'',n)+' · <button class="text-action" data-explore="'+s.id+'">'+escapeHTML(s.name)+'</button>' :
      '<a target="_blank" rel="noopener" href="'+pdfURL+'#page='+n+'">PDF p. '+n+'</a>';
    return '<li><div>'+source+'</div><small>'+
      ['Possible definition','Emphasized term','Mention'][rank]+'</small><p>'+escapeHTML(BookIndex.excerpt(whole.pages[n-1].text,term,260,position))+'</p></li>';
  });
  return '<p class="muted">'+hits.length+' matching '+(hits.length===1?'page':'pages')+'</p><ul class="hits">'+results.join('')+
    '</ul>'+(hits.length>resultLimit?'<button class="secondary" data-more>Show more pages</button>':'');
}
function wholeBook(ids) {
  const groups=whole.groups.map(g => {
    const summary=chapterSummaries.get(g);
    return '<details class="book-group"><summary>'+escapeHTML(g.title)+' <small>· pp. '+g.page+'–'+g.end+'</small></summary>'+
      (summary ? '<p class="chapter-summary">'+escapeHTML(summary)+'</p>' : '')+'<ul>'+
      g.sections.map(s=>'<li><button class="text-action" data-section="'+s.id+'">'+escapeHTML(s.name)+'</button><span>'+
         pdfLink(s.id,pageLabel(s.id))+' · '+passageStatus(s.id)+'</span></li>').join('')+'</ul></details>';
  }).join('');
  return '<section class="panel coverage"><h1>Whole book</h1>'+
    '<label class="book-search">Search all pages<span class="search-input"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-search"/></svg><input id="book-search" type="search" placeholder="Find a term or phrase…" value="'+escapeHTML(query)+'"></span></label>'+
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
  if (event.target.id==='correlation-search') searchVocabulary(event.target.value);
});
function searchVocabulary(query, selected) {
  const matches = ConceptCorrelation.search(correlationBook,query);
  Object.assign(correlationState,{query,matches,selected:selected || matches[0]?.key,
    limit:ConceptCorrelation.pageSize,relatedLimit:ConceptCorrelation.relatedPageSize});
  refreshVocabulary();
}
function refreshVocabulary(preserveEvidence = false) {
  const searchHome = !correlationState.query.trim();
  root.querySelector('.correlation').classList.toggle('is-home',searchHome);
  root.querySelector('#correlation-clear').hidden = searchHome;
  const results = root.querySelector('#correlation-content');
  const open = preserveEvidence ? [...results.querySelectorAll('details')].map(row=>row.open) : [];
  const listScroll = preserveEvidence ? results.querySelector('.correlation-results')?.scrollTop : 0;
  results.innerHTML=ConceptCorrelation.content(correlationBook,correlationState,pdfLink,escapeHTML);
  const evidenceRows = results.querySelectorAll('details');
  open.forEach((expanded,index)=>{ evidenceRows[index].open=expanded; });
  if (listScroll) results.querySelector('.correlation-results').scrollTop=listScroll;
}
function readCorrelationStars() {
  return new Set(correlationBook.ordered.filter(entry=>load(correlationStarPrefix+entry.key)==='1').map(entry=>entry.key));
}
function updateCorrelationStar(key) {
  if (load(correlationStarPrefix+key)==='1') correlationState.starred.add(key);
  else correlationState.starred.delete(key);
  if (mode !== 'correlation') return;
  if (!correlationState.query.trim()) {
    const stars = [...root.querySelectorAll('[data-correlation-star]')];
    const focused = stars.indexOf(document.activeElement);
    refreshVocabulary();
    if (focused >= 0) {
      const remaining = root.querySelectorAll('[data-correlation-star]');
      (remaining[Math.min(focused,remaining.length-1)] || root.querySelector('#correlation-search')).focus({preventScroll:true});
    }
    return;
  }
  for (const star of root.querySelectorAll('[data-correlation-star]')) {
    if (star.dataset.correlationStar===key) star.setAttribute('aria-pressed',String(correlationState.starred.has(key)));
  }
}
function render({preserveSearchFocus = false} = {}) {
  const changeView = root.dataset.view && root.dataset.view !== mode;
  const focusedSearch = preserveSearchFocus && root.contains(document.activeElement) &&
    ['book-search','search-order','correlation-search'].includes(document.activeElement.id) ? document.activeElement : null;
  const searchSelection = focusedSearch?.type === 'search'
    ? [focusedSearch.selectionStart, focusedSearch.selectionEnd, focusedSearch.selectionDirection] : null;
  const openRows = mode==='coverage' && root.querySelector('.coverage')
    ? [...root.querySelectorAll('details')].map(row=>row.open) : [];
  const previousExplanations = root.querySelector('.explanations');
  const expandedTerms = previousExplanations?.dataset.passage === selected
    ? new Set([...previousExplanations.querySelectorAll('details[open]')].map(row=>row.dataset.explanation)) : null;
  const ids = order();
  const read = ids.filter(id => passageStatus(id) === 'Read').length;
  const next = recommended();
  document.querySelector('#progress-label').textContent = read + ' of ' + ids.length + (ids.length === 1 ? ' passage read' : ' passages read');
  const bar = document.querySelector('#progress');
  bar.max = ids.length;
  bar.value = read;
  conceptTab.setAttribute('aria-current', mode === 'concepts' ? 'page' : 'false');
  correlationTab.setAttribute('aria-current',mode === 'correlation' ? 'page' : 'false');
  document.querySelector('#map-tab').setAttribute('aria-current', mode === 'map' ? 'page' : 'false');
  document.querySelector('#coverage-tab').setAttribute('aria-current', mode === 'coverage' ? 'page' : 'false');
  document.querySelector('#route-settings').hidden = mode !== 'map';
  notebookTab.setAttribute('aria-current', mode === 'notebook' ? 'page' : 'false');
  notebookRoot.hidden = mode !== 'notebook';
  root.hidden = mode === 'notebook';
  root.dataset.view=mode;
  if (mode === 'notebook') {
    notebook.open(notebookRoot);
    if (changeView) window.scrollTo(0,0);
    return;
  }
  root.innerHTML = mode === 'coverage' ? wholeBook(ids) :
    mode === 'concepts' ? BookConceptMap.render(conceptMapBook,pdfLink,escapeHTML) :
    mode === 'correlation' ? ConceptCorrelation.render(correlationBook,correlationState,pdfLink,escapeHTML) :
    '<div class="desk"><div class="reading-column">' + passagePanel(next) + explanationsPanel() + '</div>' +
    '<aside class="route-column" aria-label="Reading context">' + routePanel(ids,next) + mapPanel() + '</aside></div>';
  if (mode === 'concepts') BookConceptMap.updateSelection(root,conceptView);
  if (openRows.length) root.querySelectorAll('details').forEach((row,i)=>{row.open=Boolean(openRows[i]);});
  if (expandedTerms) root.querySelectorAll('.explanation').forEach(row=>{row.open=expandedTerms.has(row.dataset.explanation);});
  if (focusedSearch) {
    const control = document.getElementById(focusedSearch.id);
    control?.focus({preventScroll:true});
    if (searchSelection) control?.setSelectionRange(...searchSelection);
  }
  if (changeView) {
    window.scrollTo(0,0);
    if (!reducedMotion.matches) {
      root.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],
        {duration:170,easing:'ease-out'});
    }
  }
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
function setSidebarOpen(open, restoreFocus = true) {
  if (open === appShell.classList.contains('sidebar-open')) return;
  appShell.classList.toggle('sidebar-open',open);
  sidebarToggle.setAttribute('aria-expanded',String(open));
  deskContent.inert=open;
  if (open) sidebarNav.querySelector('[aria-current="page"]')?.focus();
  else if (restoreFocus) sidebarToggle.focus();
}
sidebarToggle.onclick = () => setSidebarOpen(true);
document.querySelector('#sidebar-close').onclick = () => setSidebarOpen(false);
document.querySelector('#sidebar-shade').onclick = () => setSidebarOpen(false);
compactLayout.addEventListener('change', () => setSidebarOpen(false,false));
document.addEventListener('keydown', event => { if (event.key === 'Escape') setSidebarOpen(false); });
document.querySelector('#map-tab').onclick = () => { resume(); setSidebarOpen(false); };
conceptTab.onclick = () => {
  mode = 'concepts';
  render();
  setSidebarOpen(false);
};
correlationTab.onclick = () => {
  if (!correlationBook) {
    correlationBook=ConceptCorrelation.create(whole,verifiedCFA);
    correlationState={query:'',starred:readCorrelationStars()};
  }
  mode = 'correlation';
  render();
  setSidebarOpen(false);
};
document.querySelector('#coverage-tab').onclick = () => { mode = 'coverage'; render(); setSidebarOpen(false); };
notebookTab.onclick = () => { mode = 'notebook'; render(); setSidebarOpen(false); };
function navigateConceptMap(data) {
  if ('mapTopic' in data) {
    conceptView = conceptView.topic === data.mapTopic && !conceptView.reading ? {} : {topic:data.mapTopic};
  } else if ('mapReading' in data) {
    const reading=Number(data.mapReading);
    conceptView = conceptView.reading === reading ? {} : {topic:data.readingTopic,reading};
  } else return false;
  BookConceptMap.updateSelection(root,conceptView);
  return true;
}
function recordVisit(button) {
  save('visited/' + button.dataset.visit,'1');
  // Keep the actual anchor alive while the browser starts the PDF navigation.
  if (mode === 'map' || mode === 'coverage') setTimeout(render,0);
}
root.onauxclick = event => {
  const link = event.target.closest('a[data-visit]');
  if (event.button === 1 && link) recordVisit(link);
};
root.onclick = event => {
  const button = event.target.closest('button,a');
  if (!button) return;
  const data = button.dataset;
  if ('formulas' in data) { readingIdentity.openFormulas(); return; }
  if (mode === 'concepts' && navigateConceptMap(data)) return;
  if (button.id==='correlation-clear') {
    const search = root.querySelector('#correlation-search');
    search.value='';
    searchVocabulary('');
    search.focus();
    return;
  }
  if ('correlationStar' in data) {
    const key = data.correlationStar;
    save(correlationStarPrefix+key,button.getAttribute('aria-pressed')==='true' ? '0' : '1');
    updateCorrelationStar(key);
    return;
  }
  if ('correlationTerm' in data) {
    if (!correlationState.query.trim()) {
      const search = root.querySelector('#correlation-search');
      search.value=correlationBook.entries.get(data.correlationTerm).name;
      searchVocabulary(search.value,data.correlationTerm);
    } else {
      correlationState.selected=data.correlationTerm;
      correlationState.relatedLimit=ConceptCorrelation.relatedPageSize;
      const scrollTop = root.querySelector('.correlation-results').scrollTop;
      refreshVocabulary();
      root.querySelector('.correlation-results').scrollTop=scrollTop;
    }
    root.querySelector('#correlation-term')?.focus({preventScroll:!compactLayout.matches});
    return;
  }
  if ('correlationMore' in data) {
    const firstNew = correlationState.limit;
    correlationState.limit+=ConceptCorrelation.pageSize;
    refreshVocabulary(true);
    root.querySelectorAll('.correlation-results [data-correlation-term]')[firstNew]?.focus();
    return;
  }
  if ('correlationRelatedMore' in data) {
    const firstNew = correlationState.relatedLimit;
    correlationState.relatedLimit+=ConceptCorrelation.relatedPageSize;
    refreshVocabulary(true);
    root.querySelectorAll('.correlation-context [data-correlation-term]')[firstNew]?.focus();
    return;
  }
  if ('answer' in data && selected === 'present') {
    const attempts = practiceAttempts();
    const question = practicePlan(attempts)?.question;
    if (!question) return;
    if (Number(root.querySelector('[data-attempt-count]')?.dataset.attemptCount) !== attempts.length) {
      render();
      return;
    }
    const attempt = {
      id: question.id, correct: Number(data.answer) === question.answer,
      unaided: true, session: practiceSession, time: Date.now(),
      explanation: question.explanation
    };
    learning.recordAttempt(storagePrefix, attempt);
    render();
    root.querySelector('.reading [role="status"]')?.setAttribute('tabindex', '-1');
    root.querySelector('.reading [role="status"]')?.focus();
    return;
  }
  if ('practiceReviewed' in data) {
    save(data.practiceReviewed === '1' ? 'practice/reviewed' : 'practice/reviewed/' + data.practiceReviewed, '1');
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
  if ('visit' in data) {
    recordVisit(button);
    return;
  }
  if (button.matches('a')) return;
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
  if (whole && (event.key === null || event.key.startsWith(storagePrefix))) {
    const starPrefix = storagePrefix+correlationStarPrefix;
    if (event.key?.startsWith(starPrefix)) {
      if (correlationState) updateCorrelationStar(event.key.slice(starPrefix.length));
      return;
    }
    if (event.key === null && correlationState) correlationState.starred=readCorrelationStars();
    const nextGoal = savedChoice(goals,'goal');
    const nextStart = savedChoice(goals[nextGoal].starts,'start/' + nextGoal);
    if (goalId === nextGoal && startId === nextStart) { render({preserveSearchFocus:true}); return; }
    goalId = nextGoal;
    startId = nextStart;
    setMenus();
    if (mode === 'concepts' || mode === 'correlation' || mode === 'notebook') render();
    else resume();
  }
});
const readingIdentity = ReadingIdentity.connect({
  current: () => ({
    page:passages[selected].page, passage:selected, goal:goalId, start:startId
  }),
  readSaved: () => load('reading-position'),
  savePosition: raw => save('reading-position',raw),
  resume(mark) {
    const sameIndex = whole.version === mark.indexVersion;
    if (sameIndex && Object.hasOwn(goals,mark.goal) && Object.hasOwn(goals[mark.goal].starts,mark.start)) {
      goalId = mark.goal;
      startId = mark.start;
      save('goal',goalId);
      save('start/'+goalId,startId);
      setMenus();
    }
    const contains = p => p.page <= mark.page && mark.page <= (p.end || p.page);
    const exact = sameIndex && Object.hasOwn(passages,mark.passage) && contains(passages[mark.passage]);
    const candidates = exact ? [] : Object.keys(passages).filter(id => passages[id].source && contains(passages[id]));
    const passage = exact ? mark.passage : candidates.length === 1 ? candidates[0] : null;
    if (passage) selected = passage;
    mode = passage ? 'map' : 'coverage';
    evidence = null;
    render();
    return Boolean(passage);
  }
});
BookSource.connect({
  input:document.querySelector('#attach'), folder:document.querySelector('#book-folder'),
  shelf:document.querySelector('#book-shelf'), shelfLabel:document.querySelector('#shelf-label'),
  status:document.querySelector('#file-status')
}, book => {
  readingIdentity.setBook(book);
  notebook?.dispose();
  notebook = NotebookController.create(book,readingIdentity.openFormulas);
  pdfURL = book.url;
  whole = book.index;
  conceptMapBook = book;
  verifiedCFA = book.digest === BookSource.digest;
  storagePrefix='study-assistant/v1/'+book.digest+'/';
  ({passages,goals,connections}=BookIndex.catalog(whole,verifiedCFA ? Study : null));
  chapterSummaries=new Map(whole.groups.map(group => [group, BookIndex.chapterSummary(whole,group,verifiedCFA ? Study.readingSummaries : null)]));
  goalId=savedChoice(goals,'goal');
  startId=savedChoice(goals[goalId].starts,'start/'+goalId);
  selected=recommended() || goals[goalId].target;
  conceptView={};
  correlationBook=null;
  correlationState=null;
  evidence=null; query=''; resultLimit=25;
  document.querySelector('#book-name').textContent=book.title;
  document.title=book.title+' · Study Assistant';
  mode=book.showContents ? 'coverage' : 'map';
  root.replaceChildren();
  appShell.classList.add('has-book');
  setMenus();
  render();
  sidebarNav.hidden=false;
  deskContent.hidden=false;
  document.querySelector('#book-picker').classList.remove('is-empty');
  setSidebarOpen(false);
  window.scrollTo(0,0);
});

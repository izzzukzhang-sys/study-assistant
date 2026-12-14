'use strict';

let passages, goals, connections;
let storagePrefix;
let whole = null, verifiedCFA = false;
let chapterSummaries;
let openChapters = new Set();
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
function savedChoice(record, key, fallback = Object.keys(record)[0]) {
  const value = load(key);
  return Object.hasOwn(record, value) ? value : fallback;
}
let goalId, startId, selected;
let mode = 'map';
let conceptView = {};
let conceptMapBook;
let exercises;
let correlationBook, correlationState;
const correlationStarPrefix = 'correlation/star/';
let evidence = null;
const order = () => goalId ? Study.planFor(goalId, startId,{goals,passages}) : [];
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

function recommended(ids = order()) {
  const next = ids.find(id => passageStatus(id) !== 'Read');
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
const mapTab = document.querySelector('#map-tab');
const notebookTab = document.querySelector('#notebook-tab');
const exercisesTab = document.querySelector('#exercises-tab');
const notebookRoot = document.querySelector('#notebook-workspace');
const readingPlanControls = document.querySelector('#reading-plan-controls');
const readingPlanToggle = document.querySelector('#reading-plan-toggle');
const readingPlanInput = document.querySelector('#reading-plan-import');
const readingPlanStatus = document.querySelector('#reading-plan-status');
let importedPlan = null, planImportRequest = 0;
let notebook;

function pdfLink(id, label, className = '', page = passages[id].page) {
  return '<a class="' + className + '"' + (id ? ' data-visit="' + id + '"' : '') + ' target="_blank" rel="noopener" href="' +
    pdfURL + '#page=' + page + '">' + escapeHTML(label) + '</a>';
}
function textbookLink(url,{page,box},label,referenceLabel=label) {
  return '<a href="'+url+'#page='+page+'" target="_blank" rel="noopener" data-source-page="'+page+'" data-source-label="'+
    escapeHTML(referenceLabel)+'"'+(box ? ' data-source-box="'+box.join(',')+'"' : '')+'>'+escapeHTML(label)+'</a>';
}
function loadReadingPlan() {
  const raw = load(ReadingPlan.storageKey);
  if (!raw) return null;
  try { return ReadingPlan.parse(raw, conceptMapBook); }
  catch { return null; }
}
function formulaLinks(book,entry) {
  const references=FormulaExtraction.forConcept(book.index,entry);
  if (!references.length) return '';
  const links=references.map((reference,i)=>{
    const label='Open formula'+(reference.number ? ' ('+reference.number+')' : references.length>1 ? ' '+(i+1) : '');
    const note=reference.notation==='unverified' ? ' <span class="muted">· Unverified notation</span>' : '';
    return '<li>'+textbookLink(book.url,reference,label+' · PDF p. '+reference.page,entry.title+' · '+label)+note+'</li>';
  });
  return '<section class="formula-references" aria-label="Formula references"><h4>Formula references</h4><ul>'+links.join('')+'</ul></section>';
}
function exercisesPanel() {
  const heading='<section class="panel textbook-exercises"><h1>Exercises</h1>';
  if (!exercises) return heading+'<p role="status">Finding exercise pages…</p></section>';
  if (exercises.error) return heading+'<p role="status">The exercise index could not be opened. Reopen this textbook to retry.</p></section>';
  if (!exercises.groups.length) return heading+'<p>No exercise sets found in the checked pages.</p></section>';
  return heading+exercises.groups.map(group=>'<details class="book-group"><summary>'+escapeHTML(group.title)+'</summary>'+
    group.sets.map(set=>'<section class="exercise-set"><h3>'+textbookLink(pdfURL,set,set.label+' · PDF p. '+set.page,set.label)+'</h3>'+
      (set.questions.length ? '<ul>'+set.questions.map(question=>'<li>'+textbookLink(pdfURL,question,question.label+' · PDF p. '+question.page,
        set.label+' · '+question.label)+'</li>').join('')+'</ul>' : '')+'</section>').join('')+'</details>').join('')+'</section>';
}
const isTextbookReading = goal => /^Reading \d+\b/.test(goal.name);
function savedGoal() {
  const firstReading = verifiedCFA ? Object.keys(goals).find(key=>isTextbookReading(goals[key])) : undefined;
  return savedChoice(goals, 'goal', firstReading);
}
function setMenus() {
  if (verifiedCFA) {
    const routes = document.createElement('optgroup');
    const readings = document.createElement('optgroup');
    const reference = document.createElement('optgroup');
    routes.label = 'Guided examples';
    readings.label = 'Textbook readings';
    reference.label = 'Reference';
    for (const [key, goal] of Object.entries(goals)) {
      const group = !goal.sections ? routes : isTextbookReading(goal) ? readings : reference;
      group.append(new Option(goal.name,key));
    }
    goalMenu.replaceChildren(...[readings,routes,reference].filter(group=>group.children.length));
  } else {
    goalMenu.replaceChildren(...Object.entries(goals).map(([key, goal]) => new Option(goal.name,key)));
  }
  startMenu.replaceChildren(...Object.entries(goals[goalId]?.starts || {}).map(([key, s]) => new Option(s.label, key)));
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
    finish + status +
    '</div>' + (resume ? '<div class="reading-resume">' + resume + '</div>' : '') + terms + practicePanel() + '</section>';
}
function explanationExcerpt(page, position, term, quote) {
  const passage=quote || BookIndex.excerpt(whole.pages[page-1].text,term,260,position);
  const literal=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return passage.split(new RegExp('('+literal+')','giu')).map((piece,index)=>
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
        '</p><blockquote>' + explanationExcerpt(toPage,toPosition,term,suggestion.toQuote) + '</blockquote>' +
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
  const byPage = Object.keys(Study.forBook(conceptMapBook?.digest)?.passages || {}).sort((a,b) => passages[a].page - passages[b].page);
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
  const hits = BookIndex.search(whole.pages,term,explanationsFirst,whole.groups);
  const results = hits.slice(0,resultLimit).map(({page:n,rank,position,quote}) => {
    const s=BookIndex.sectionAt(whole,n,position);
    const source=s ? pdfLink(s.id,'PDF p. '+n,'',n)+' · <button class="text-action" data-explore="'+s.id+'">'+escapeHTML(s.name)+'</button>' :
      '<a target="_blank" rel="noopener" href="'+pdfURL+'#page='+n+'">PDF p. '+n+'</a>';
    return '<li><div>'+source+'</div><small>'+
      ['Possible definition','Emphasized term','Mention'][rank]+'</small><p>'+escapeHTML(quote || BookIndex.excerpt(whole.pages[n-1].text,term,260,position))+'</p></li>';
  });
  return '<p class="muted">'+hits.length+' matching '+(hits.length===1?'page':'pages')+'</p><ul class="hits">'+results.join('')+
    '</ul>'+(hits.length>resultLimit?'<button class="secondary" data-more>Show more pages</button>':'');
}
function chapterList(index,url,partial=false) {
  const pageLink=(page,label)=>'<a target="_blank" rel="noopener" href="'+url+'#page='+page+'">'+escapeHTML(label)+'</a>';
  return [...index.groups].sort((a,b)=>(a.order??0)-(b.order??0)).map(g=>{
    const {unverified:gaps,recovered,unchecked}=ImportCoverage.range(index.pages,g.page,g.end);
    const state=unchecked.length ? (gaps.length ? 'Processing · gaps' : 'Processing') : gaps.length ? 'Has gaps' : 'Ready';
    const boundary=g.boundary==='inferred' ? ' · Estimated from headings' : g.boundary==='page-range' ? ' · Chapter boundaries unknown' : '';
    const summary=!partial && chapterSummaries.get(g);
    const nested=[], nodes=new Map();
    for (const section of [...g.sections].sort((a,b)=>(a.order??0)-(b.order??0))) {
      const node={section,children:[]};
      (nodes.get(section.parentOrder)?.children || nested).push(node);
      if (section.order!==undefined) nodes.set(section.order,node);
    }
    function list(nodes) {
      return '<ul>'+nodes.map(({section:s,children})=>'<li>'+
        (partial || !passages[s.id].route ? pageLink(s.page,s.name)+'<span>PDF p. '+s.page+'</span>' :
          '<button class="text-action" data-section="'+s.id+'">'+escapeHTML(s.name)+'</button><span>'+
          pdfLink(s.id,pageLabel(s.id))+' · '+passageStatus(s.id)+'</span>')+
        (children.length ? list(children) : '')+'</li>').join('')+'</ul>';
    }
    const key=g.page+'-'+g.title;
    return '<details class="book-group" data-chapter="'+escapeHTML(key)+'"'+(openChapters.has(key)?' open':'')+'><summary>'+escapeHTML(g.title)+' <small>· pp. '+g.page+'–'+g.end+
      ' · '+state+boundary+'</small></summary>'+pageLink(g.page,'Open chapter · PDF p. '+g.page)+
      (gaps.length ? '<p>Text unverified on PDF '+(gaps.length===1?'page ':'pages ')+gaps.map(n=>pageLink(n,n)).join(', ')+'.</p>' : '')+
      (recovered.length ? '<p>Text recovered by OCR on PDF '+(recovered.length===1?'page ':'pages ')+recovered.map(n=>pageLink(n,n)).join(', ')+'.</p>' : '')+
      (summary ? '<p class="chapter-summary">'+escapeHTML(summary)+'</p>' : '')+list(nested)+'</details>';
  }).join('');
}
function wholeBook(ids) {
  const groups=chapterList(whole,pdfURL);
  const profiles=FieldProfiles.latest();
  const current=whole.profile;
  const label=profile=>escapeHTML(profile.label+' · v'+profile.version);
  const options=profiles.map(profile=>'<option value="'+profile.id+'"'+(profile.id===current?.id?' selected':'')+'>'+label(profile)+'</option>').join('');
  return '<section class="panel coverage"><h1>Whole book</h1>'+
    '<details class="field-settings"><summary>Field profile · '+(current ? label(current) : 'Earlier import')+'</summary>'+
    '<label>Profile for reprocessing <select id="field-profile">'+options+'</select></label> '+
    '<button class="secondary" data-reprocess>Reprocess textbook</button> '+
    '<button class="secondary" data-profile-template>Download selected profile</button> '+
    '<label class="field-archive">Add or update a profile <input id="profile-file" type="file" accept=".json,application/json"></label>'+
    '<p role="status" class="field-status"></p></details>'+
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
root.addEventListener('change',async event=>{
  if (event.target.id==='search-order') { explanationsFirst=event.target.value==='explain'; resultLimit=25; refreshResults(); }
  if (event.target.id==='profile-file' && event.target.files.length) {
    try {
      const profile=FieldProfiles.save(JSON.parse(await event.target.files[0].text()));
      render();
      root.querySelector('.field-settings').open=true;
      root.querySelector('#field-profile').value=profile.id;
      root.querySelector('.field-status').textContent=profile.label+' v'+profile.version+' saved to the archive.';
    } catch (error) { root.querySelector('.field-status').textContent=error.message; }
    finally { event.target.value=''; }
  }
});
root.addEventListener('input',event=>{
  if (event.target.id==='book-search') { query=event.target.value; resultLimit=25; refreshResults(); }
  if (event.target.id==='correlation-search') searchVocabulary(event.target.value);
});
root.addEventListener('submit',event=>{
  if (event.target.id!=='correlation-form') return;
  event.preventDefault();
  const input = event.target.querySelector('#correlation-search');
  if (input.value!==correlationState.query) searchVocabulary(input.value);
  (root.querySelector('#correlation-term') || input).focus();
});
function searchVocabulary(query, selected) {
  const matches = ConceptCorrelation.search(correlationBook,query);
  Object.assign(correlationState,{query,matches,selected:selected || ConceptCorrelation.initialSelection(matches,query),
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
  const openRows = (mode==='coverage' && root.querySelector('.coverage') || mode==='exercises' && root.querySelector('.textbook-exercises'))
    ? [...root.querySelectorAll('details')].map(row=>row.open) : [];
  const previousExplanations = root.querySelector('.explanations');
  const expandedTerms = previousExplanations?.dataset.passage === selected
    ? new Set([...previousExplanations.querySelectorAll('details[open]')].map(row=>row.dataset.explanation)) : null;
  const ids = order();
  const read = ids.filter(id => passageStatus(id) === 'Read').length;
  const next = mode === 'map' ? recommended(ids) : null;
  document.querySelector('#progress-label').textContent = read + ' of ' + ids.length + (ids.length === 1 ? ' passage read' : ' passages read');
  const bar = document.querySelector('#progress');
  bar.max = ids.length;
  bar.value = read;
  conceptTab.setAttribute('aria-current', mode === 'concepts' ? 'page' : 'false');
  correlationTab.setAttribute('aria-current',mode === 'correlation' ? 'page' : 'false');
  const showingPlan = mode === 'reading-plan';
  mapTab.setAttribute('aria-current', mode === 'map' || showingPlan ? 'page' : 'false');
  document.querySelector('#coverage-tab').setAttribute('aria-current', mode === 'coverage' ? 'page' : 'false');
  document.querySelector('#route-settings').hidden = mode !== 'map' || !goalId;
  readingPlanControls.hidden = mode !== 'map' && !showingPlan;
  readingPlanToggle.hidden = showingPlan ? !goalId : !importedPlan;
  readingPlanToggle.textContent = showingPlan ? 'Back to textbook route' : 'Open reading plan';
  document.querySelector('#reading-plan-import-label').textContent = importedPlan ? 'Replace reading plan' : 'Import reading plan';
  notebookTab.setAttribute('aria-current', mode === 'notebook' ? 'page' : 'false');
  exercisesTab.setAttribute('aria-current', mode === 'exercises' ? 'page' : 'false');
  notebookRoot.hidden = mode !== 'notebook';
  root.hidden = mode === 'notebook';
  root.dataset.view=mode;
  if (mode === 'notebook') {
    notebook.open(notebookRoot);
    if (changeView) window.scrollTo(0,0);
    return;
  }
  root.innerHTML = mode === 'coverage' ? wholeBook(ids) :
    mode === 'exercises' ? exercisesPanel() :
    showingPlan ? ReadingPlan.render(importedPlan,escapeHTML,(reference,label,locator)=>textbookLink(pdfURL,reference,label,locator)) :
    mode === 'concepts' ? BookConceptMap.render(conceptMapBook,pdfLink,escapeHTML,entry=>formulaLinks(conceptMapBook,entry)) :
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
  if (open) (sidebarNav.hidden ? document.querySelector('#open-package') : sidebarNav.querySelector('[aria-current="page"]'))?.focus();
  else if (restoreFocus) sidebarToggle.focus();
}
sidebarToggle.onclick = () => setSidebarOpen(true);
document.querySelector('#sidebar-close').onclick = () => setSidebarOpen(false);
document.querySelector('#sidebar-shade').onclick = () => setSidebarOpen(false);
compactLayout.addEventListener('change', () => setSidebarOpen(false,false));
document.addEventListener('keydown', event => { if (event.key === 'Escape') setSidebarOpen(false); });
mapTab.onclick = () => {
  if (goalId && mode !== 'reading-plan') resume();
  else { mode = 'reading-plan'; render(); }
  setSidebarOpen(false);
};
readingPlanToggle.onclick = () => {
  mode = mode === 'reading-plan' ? 'map' : 'reading-plan';
  render();
  root.querySelector('#reading-plan-title, #passage-title')?.focus();
};
readingPlanInput.onchange = async () => {
  const file = readingPlanInput.files[0];
  readingPlanInput.value = '';
  if (!file) return;
  const book = conceptMapBook;
  const request = ++planImportRequest;
  const current = () => book === conceptMapBook && request === planImportRequest && importPreview.hidden;
  try {
    if (file.size > ReadingPlan.maxBytes) throw new Error('Choose a Markdown reading plan of 64 KB or less.');
    const raw = await file.text();
    if (!current()) return;
    const plan = ReadingPlan.parse(raw, book);
    save(ReadingPlan.storageKey,raw);
    importedPlan = plan;
    mode = 'reading-plan';
    render();
    root.querySelector('#reading-plan-title').focus();
    readingPlanStatus.textContent = 'Reading plan imported.';
  } catch (error) {
    if (current()) readingPlanStatus.textContent = error.message;
  }
};
conceptTab.onclick = () => {
  mode = 'concepts';
  render();
  setSidebarOpen(false);
};
correlationTab.onclick = () => {
  if (!correlationBook) {
    correlationBook=ConceptCorrelation.create(conceptMapBook);
    correlationState={query:'',starred:readCorrelationStars()};
  }
  mode = 'correlation';
  render();
  setSidebarOpen(false);
};
document.querySelector('#coverage-tab').onclick = () => { mode = 'coverage'; render(); setSidebarOpen(false); };
notebookTab.onclick = () => { mode = 'notebook'; render(); setSidebarOpen(false); };
exercisesTab.onclick = () => { mode = 'exercises'; render(); setSidebarOpen(false); };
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
  if (!button || button.matches('button[type="submit"]')) return;
  const data = button.dataset;
  if ('reprocess' in data || 'profileTemplate' in data) {
    const selectedProfile=root.querySelector('#field-profile').value;
    const profile=FieldProfiles.latest().find(item=>item.id===selectedProfile);
    if ('reprocess' in data) conceptMapBook.reprocess(profile);
    else NotebookController.download(profile,profile.id+'-v'+profile.version+'.json');
    return;
  }
  if ('conceptRecord' in data) {
    const term=BookIndex.vocabulary(whole).terms.get(data.conceptRecord);
    if (term) {
      correlationTab.click();
      root.querySelector('#correlation-search').value=term.term;
      searchVocabulary(term.term,term.key);
    }
    return;
  }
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
    ({goalId,startId}=passages[id].route);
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
    if (event.key === null || event.key === storagePrefix + ReadingPlan.storageKey) {
      importedPlan = loadReadingPlan();
      if (event.key !== null) {
        if (mode === 'map' || mode === 'reading-plan') render();
        return;
      }
    }
    const starPrefix = storagePrefix+correlationStarPrefix;
    if (event.key?.startsWith(starPrefix)) {
      if (correlationState) updateCorrelationStar(event.key.slice(starPrefix.length));
      return;
    }
    if (event.key === null && correlationState) correlationState.starred=readCorrelationStars();
    const nextGoal = savedGoal();
    const nextStart = nextGoal ? savedChoice(goals[nextGoal].starts,'start/' + nextGoal) : undefined;
    if (goalId === nextGoal && startId === nextStart) { render({preserveSearchFocus:true}); return; }
    goalId = nextGoal;
    startId = nextStart;
    setMenus();
    if (mode !== 'map' || !goalId) render();
    else resume();
  }
});
const readingIdentity = ReadingIdentity.connect({
  current: () => ({
    page:passages[selected]?.page || 1, passage:selected || '', goal:goalId || '', start:startId || ''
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
deskContent.addEventListener('click',event=>{
  const link=event.target.closest('a[data-source-page]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const {sourcePage,sourceBox,sourceLabel}=link.dataset;
  readingIdentity.openReference({page:Number(sourcePage),box:sourceBox?.split(',').map(Number),label:sourceLabel});
});
const importPreview=document.createElement('section');
importPreview.className='panel coverage';
importPreview.setAttribute('aria-label','Textbook import');
importPreview.hidden=true;
root.before(importPreview);
let previewBook;
function previewConcepts() {
  const search=importPreview.querySelector('#import-concept-search');
  const results=importPreview.querySelector('.import-concepts');
  const term=search.value.toLowerCase().trim();
  const focused=results.contains(document.activeElement) ? document.activeElement.dataset.previewKey : null;
  results.dataset.query=term;
  results.replaceChildren();
  const book=previewBook;
  if (!term || !book.checked) return;
  const empty={text:'',terms:[],headings:[],formulas:[]};
  const index={pages:Array.from(book.pages,page=>page || empty),groups:book.groups,links:[],profile:book.profile};
  const preview={...book,index,coveragePages:book.pages};
  const sourceLink=(_id,label,_class,page)=>'<a href="'+book.url+'#page='+page+'" target="_blank" rel="noopener">'+escapeHTML(label)+'</a>';
  const vocabulary=BookIndex.vocabulary(index);
  const names=[...vocabulary.terms.values()].filter(concept=>[concept.term,...(concept.aliases || [])]
    .some(name=>name.toLowerCase().includes(term))).slice(0,12);
  if (!names.length) results.textContent='No matching concept in the pages checked so far.';
  for (const concept of names) {
    const button=document.createElement('button');
    button.type='button';
    button.className='secondary';
    button.textContent='Export '+concept.term+(concept.scope ? ' · '+concept.scope : '')+' for chat';
    button.dataset.previewKey=concept.key;
    button.onclick=()=>NotebookController.exportPreview(preview,concept,book.coverage);
    const source=ConceptCorrelation.evidence(preview,concept.key);
    const item=document.createElement('article');
    item.innerHTML=ConceptCorrelation.definitionEvidence(source.meaning,sourceLink,escapeHTML,{...source,coverage:book.coverage});
    item.prepend(button);
    results.append(item);
    if (focused===concept.key) button.focus({preventScroll:true});
  }
}
function showImportPreview(book) {
  if (!book) {
    if (importPreview.hidden) return;
    importPreview.hidden=true;
    importPreview.replaceChildren();
    previewBook=null;
    if (packageReader.active) {
      showPackage(packageReader.active);
      return;
    }
    if (whole) {
      document.querySelector('#book-name').textContent=conceptMapBook.title;
      document.title=conceptMapBook.title+' · Study Assistant';
      document.querySelector('#reading-position').hidden=false;
      sidebarNav.hidden=false;
      render();
    } else {
      deskContent.hidden=true;
      appShell.classList.remove('has-book');
      document.querySelector('#book-picker').classList.add('is-empty');
    }
    return;
  }
  if (importPreview.hidden) {
    document.querySelector('#package-workspace').hidden=true;
    planImportRequest++;
    openChapters.clear();
    document.querySelector('#book-name').textContent=book.title;
    document.title=book.title+' · Study Assistant';
    deskContent.hidden=false;
    appShell.classList.add('has-book');
    document.querySelector('#book-picker').classList.remove('is-empty');
    sidebarNav.hidden=true;
    document.querySelector('#route-settings').hidden=true;
    readingPlanControls.hidden=true;
    document.querySelector('#reading-position').hidden=true;
    root.hidden=notebookRoot.hidden=true;
    setSidebarOpen(false);
    importPreview.innerHTML='<h1>Importing textbook</h1><p><a class="primary" target="_blank" rel="noopener">Open textbook PDF</a></p>'+
      '<p role="status"></p><details class="import-help"><summary>Export a concept for chat</summary>'+
      '<form><label>Search checked pages <input id="import-concept-search" type="search"></label> <button class="secondary">Find concepts</button></form>'+
      '<div class="import-concepts" aria-live="polite"></div></details><div class="import-chapters"></div>';
    importPreview.querySelector('a').href=book.url+'#page=1';
    importPreview.querySelector('form').onsubmit=event=>{event.preventDefault(); previewConcepts();};
    importPreview.querySelector('#import-concept-search').oninput=()=>{
      const results=importPreview.querySelector('.import-concepts');
      results.replaceChildren();
      delete results.dataset.query;
    };
    importPreview.hidden=false;
  }
  previewBook=book;
  importPreview.querySelector('[role=status]').textContent=ImportCoverage.describe(book.coverage);
  if (importPreview.querySelector('.import-concepts').dataset.query) previewConcepts();
  const chapters=importPreview.querySelector('.import-chapters');
  const focus=chapters.contains(document.activeElement) ? document.activeElement : null;
  const focusedChapter=focus?.closest('details')?.dataset.chapter;
  for (const item of chapters.querySelectorAll('details')) {
    if (item.open) openChapters.add(item.dataset.chapter);
    else openChapters.delete(item.dataset.chapter);
  }
  const contents=chapterList(book,book.url,true);
  if (chapters.innerHTML!==contents) {
    chapters.innerHTML=contents;
    if (focusedChapter) {
      const chapter=[...chapters.children].find(item=>item.dataset.chapter===focusedChapter);
      const replacement=[...(chapter?.querySelectorAll('a,summary') || [])].find(item=>
        item.tagName===focus.tagName && (item.tagName==='SUMMARY' || item.href===focus.href && item.textContent===focus.textContent));
      replacement?.focus({preventScroll:true});
    }
  }
}
function curationStorage() { try { return window.localStorage; } catch { return null; } }
function loadStudyCatalog(book) {
  const curated = Study.forBook(book.digest);
  verifiedCFA = Boolean(curated);
  ({passages,goals,connections} = BookIndex.catalog(whole,curated));
  chapterSummaries = new Map(whole.groups.map(group => [group,BookIndex.chapterSummary(whole,group,curated?.readingSummaries)]));
  goalId = savedGoal();
  startId = goalId ? savedChoice(goals[goalId].starts,'start/'+goalId) : undefined;
  selected = recommended() || goals[goalId]?.target || Object.keys(passages)[0];
  conceptView = {};
  correlationBook = null;
  correlationState = null;
  evidence = null;
  setMenus();
}
document.querySelector('#private-study-import').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0], book = conceptMapBook;
  const status = document.querySelector('#private-study-status');
  input.value = '';
  if (!file) return;
  try {
    if (file.size > 512 * 1024) throw Error('Choose a smaller private study pack.');
    const raw = await file.text();
    if (book !== conceptMapBook) return;
    const remembered = PrivateCuration.install(raw,book,curationStorage());
    loadStudyCatalog(book);
    render();
    status.textContent = remembered ? 'Private study pack loaded on this browser.' : 'Private study pack loaded for this session.';
  } catch(error) { status.textContent = error.message; }
});
function showPackage(title) {
  planImportRequest++;
  notebook?.dispose();
  notebook = whole = conceptMapBook = null;
  root.hidden = notebookRoot.hidden = sidebarNav.hidden = readingPlanControls.hidden = true;
  document.querySelector('#route-settings').hidden = document.querySelector('#reading-position').hidden = true;
  document.querySelector('#book-name').textContent = title;
  document.title = title + ' · Study Assistant';
  document.querySelector('#book-picker').classList.remove('is-empty');
  bookSource.clearSelection();
  document.querySelector('#file-status').textContent = '';
  document.querySelector('#package-workspace').hidden = deskContent.hidden = false;
  appShell.classList.add('has-book');
  setSidebarOpen(false);
}
const bookSource = BookSource.connect({
  input:document.querySelector('#attach'), folder:document.querySelector('#book-folder'),
  shelf:document.querySelector('#book-shelf'), shelfLabel:document.querySelector('#shelf-label'),
  status:document.querySelector('#file-status')
}, async book => {
  packageReader.close();
  importPreview.hidden=true;
  importPreview.replaceChildren();
  previewBook=null;
  document.querySelector('#reading-position').hidden=false;
  readingIdentity.setBook(book);
  notebook?.dispose();
  notebook = NotebookController.create(book,entry=>formulaLinks(book,entry));
  pdfURL = book.url;
  whole = book.index;
  conceptMapBook = book;
  exercises=null;
  book.exercises.then(groups=>({groups}),()=>({error:true})).then(result=>{
    if (conceptMapBook!==book) return;
    exercises=result;
    if (mode==='exercises') render();
  });
  PrivateCuration.activate(book,curationStorage());
  document.querySelector('#private-study-status').textContent = '';
  storagePrefix='study-assistant/v1/'+book.digest+'/';
  importedPlan=loadReadingPlan();
  readingPlanStatus.textContent='';
  loadStudyCatalog(book);
  query=''; resultLimit=25;
  document.querySelector('#book-name').textContent=book.title;
  document.title=book.title+' · Study Assistant';
  mode=book.showContents || !goalId ? 'coverage' : 'map';
  root.replaceChildren();
  appShell.classList.add('has-book');
  render();
  sidebarNav.hidden=false;
  deskContent.hidden=false;
  document.querySelector('#book-picker').classList.remove('is-empty');
  setSidebarOpen(false);
  window.scrollTo(0,0);
  if (book.reprocessed) await notebook.prepare();
},showImportPreview);
const packageReader = PackageReader.connect({showPackage, openSource:readingIdentity.openSource, escapeHTML, pdfLink:bookSource.pdfLink});

'use strict';

const NotebookView = (() => {
  const tiers = {core:'Core concepts', support:'Supporting notes', index:'Source index', pending:'Needs review', personal:'Personal notes'};
  const singular = {core:'Core concept', support:'Supporting note', index:'Source index', pending:'Needs review', personal:'Personal note'};
  const depthLabels = {brief:'Brief definition', explain:'Explanation', worked:'Worked explanation'};
  const origins = {local:'Local extraction', model:'GPT extraction', personal:'Your concept'};
  const relationLabels = {prerequisiteFor:'Prerequisite for', supports:'Supports', conditionFor:'Condition for'};
  const actionIcons = {new:'concept-plus', file:'book-notebook', idea:'plus', edit:'edit', candidate:'edit', export:'download', context:'download'};
  function actionIcon(name) {
    return '<svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-'+name+'"/></svg>';
  }
  const pageSize = 35;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
  const tierOf = entry => entry.origin === 'personal' ? 'personal' : entry.tier;
  const scoreText = score => Number.isFinite(score) ? String(Number(score.toFixed(1))) : '—';
  const priority = entry => Math.min(100, (entry.importance || 0) + (entry.boost || 0));
  const sortEntries = (a,b) => Number(Boolean(b.pinned))-Number(Boolean(a.pinned)) || priority(b)-priority(a) || a.title.localeCompare(b.title);
  const normalize = text => String(text || '').trim().toLowerCase();

  function create({root, getState, onAction, sourceLink, formulaLinks, getEvidence}) {
    const shell = document.createElement('section');
    shell.className = 'nb-shell';
    shell.setAttribute('aria-label','Notebook');
    let query = '', filter = '', selected = '', limit = pageSize, panel = '';
    let editor = '', showAnswer = true, notice = '', failed = false;
    let nameDraft = '', newTextDraft = '', goalDraft = '';
    const explanationDrafts = new Map(), ideaDrafts = new Map(), openDetails = new Set(), saving = new Set();
    let state, entries, byId, byTitle, byConcept, incoming;

    function data() {
      state = getState();
      entries = [...state.entries].sort(sortEntries);
      byId = new Map(entries.map(entry => [entry.id, entry]));
      byTitle = new Map();
      byConcept = new Map();
      incoming = new Map();
      for (const entry of entries) {
        if (entry.conceptKey) {
          const matches = byConcept.get(entry.conceptKey) || [];
          matches.push(entry);
          byConcept.set(entry.conceptKey,matches);
        }
        for (const name of [entry.title, ...(entry.aliases || [])]) {
          const key = normalize(name);
          const matches = byTitle.get(key) || [];
          matches.push(entry);
          byTitle.set(key,matches);
        }
        for (const rel of entry.relations || []) {
          const key = rel.targetKey ? ['concept',rel.targetKey].join('/') : normalize(rel.target);
          const matches = incoming.get(key) || [];
          matches.push({entry, rel});
          incoming.set(key,matches);
        }
      }
    }
    function visible() {
      const find = normalize(query);
      return entries.filter(entry => (!filter || tierOf(entry) === filter || (filter === 'pinned' && entry.pinned)) &&
        (!find || [entry.title, entry.scope, ...(entry.aliases || []), entry.explanation, ...(entry.ideas || [])].some(text=>normalize(text).includes(find))));
    }
    function link(page, label) {
      if (!Number.isInteger(page) || page < 1) return '';
      const url = sourceLink(page);
      if (!url || !/^(blob:|https?:|file:|#page=)/i.test(url)) return '';
      return '<a target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(label || 'PDF p. '+page)+'<svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-external"/></svg></a>';
    }
    function details(key, label, body) {
      return '<details class="nb-details" data-nb-open="'+esc(key)+'"'+(openDetails.has(key)?' open':'')+'><summary>'+esc(label)+'</summary>'+body+'</details>';
    }
    function catalog(items) {
      if (!items.length) return '<p class="nb-empty">'+(entries.length?'No matching concepts.':'This book has no concepts yet.')+'</p>';
      return '<ul class="concept-list nb-list" aria-label="Concepts">'+items.slice(0,limit).map(entry=>{
        const active = entry.id===selected;
        const location = entry.scope || (entry.retained ? 'Earlier extraction' : state.chapters[entry.groupIndex]?.title);
        return '<li><button type="button" class="concept-list-entry" data-nb-select="'+esc(entry.id)+'" aria-pressed="'+active+'">'+
          '<span class="nb-list-title">'+(entry.pinned?'<span class="nb-pinned-marker" role="img" aria-label="Pinned" title="Pinned"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-pin"/></svg></span>':'')+esc(entry.title)+'</span>'+
          '<small>'+esc(singular[tierOf(entry)] || 'Concept')+(location?' · '+esc(location):'')+'</small></button></li>';
      }).join('')+'</ul>'+(items.length>limit?'<button type="button" class="text-action nb-more" data-nb-action="more">Show more concepts</button>':'');
    }
    function header() {
      return '<header class="nb-head"><h1>Notebook</h1><div class="nb-tools">'+
        tool('new','Add concept','primary')+tool('file','Notebook file')+'</div></header>'+
        (panel==='new' ? '<form class="nb-box nb-form" data-nb-form="add"><h2>Add concept</h2>'+
          '<label>Concept name<input name="name" required maxlength="300" value="'+esc(nameDraft)+'"></label>'+
          '<label>First explanation<textarea name="newText" required rows="4">'+esc(newTextDraft)+'</textarea></label>'+formButtons('Save concept','add')+'</form>' :
         panel==='file' ? '<div class="nb-box nb-file">'+tool('export','Export notebook')+(selected?tool('context','Export concept for chat'):'')+'<label class="secondary nb-file-picker">'+actionIcon('upload')+'Import notebook<input aria-label="Import notebook" type="file" accept=".json,application/json" data-nb-import></label></div>' : '');
    }
    function tool(action,label,kind='secondary') {
      const icon = actionIcons[action];
      return '<button type="button" class="'+kind+'" data-nb-action="'+action+'">'+(icon ? actionIcon(icon) : '')+esc(label)+'</button>';
    }
    function formButtons(save, action) {
      return '<div class="nb-buttons"><button type="submit" class="primary"'+(saving.has(action)?' disabled':'')+'>'+save+'</button>'+tool('close','Cancel')+'</div>';
    }
    function navigator(items) {
      return '<aside class="nb-nav" aria-label="Notebook concepts"><label class="nb-field">Find a concept<span class="search-input"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-search"/></svg><input name="search" type="search" value="'+esc(query)+'"></span></label>'+
        '<label class="nb-field">Show<select name="tier" class="plan-picker"><option value="">All concepts</option>'+
        Object.entries({...tiers,pinned:'Pinned'}).map(([key,name])=>'<option value="'+key+'"'+(filter===key?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'+
        '<div class="nb-count" id="nb-count">'+items.length+' '+(items.length===1?'concept':'concepts')+'</div><div id="nb-list">'+catalog(items)+'</div></aside>';
    }
    function citations(entry) {
      return entry.evidence.filter(item=>item.quote).map(item=>{
        const original=entry.anchors?.some(anchor=>anchor.page===item.page && anchor.quote===item.quote);
        return '<blockquote>'+esc(item.quote)+'<footer>'+(original?'Original citation · ':'')+link(item.page)+'</footer></blockquote>';
      }).join('');
    }
    function grades(label, dimensions, values) {
      if (!Array.isArray(values) || !values.length) return '';
      return '<h4>'+label+'</h4><dl class="nb-grades">'+dimensions.map((dim,i)=>{
        const grade = values[i];
        if (!grade) return '';
        return '<div><dt>'+esc(dim.label)+' <small>'+dim.weight+'%</small></dt><dd><b>'+
          (grade.grade===null?'Not assessed':esc(grade.grade)+' / 3')+'</b> '+esc(grade.reason)+
          (grade.quote?'<blockquote>'+esc(grade.quote)+'<footer>'+link(grade.page)+'</footer></blockquote>':'')+'</dd></div>';
      }).join('')+'</dl>';
    }
    function related(entry) {
      const lines=(entry.relations || []).map(rel=>{
        const named = (rel.targetKey ? byConcept.get(rel.targetKey) : byTitle.get(normalize(rel.target))) || [];
        const matches = named.filter(note=>note.groupIndex===entry.groupIndex);
        const target = matches.length===1 ? matches[0] : (named.length===1 ? named[0] : null);
        return '<li>'+esc(rel.label || relationLabels[rel.type] || 'Related to')+' '+
          (target && target.id!==entry.id?jump(target):esc(rel.target))+
          relationSource(rel)+'</li>';
      });
      const neighbors = new Map();
      const lookup = [entry.title,...(entry.aliases || [])].map(name=>[normalize(name),byTitle.get(normalize(name))]);
      if (entry.conceptKey) lookup.push(['concept/'+entry.conceptKey,byConcept.get(entry.conceptKey)]);
      for (const [key,targets] of lookup) {
        for (const item of incoming.get(key) || []) {
          if (item.entry.id!==entry.id && (item.entry.groupIndex===entry.groupIndex || targets?.length===1)) neighbors.set(item.entry.id,item);
        }
      }
      for (const {entry:neighbor,rel} of neighbors.values()) {
        const heading = rel.label ? jump(neighbor)+' '+esc(rel.label)+' '+esc(entry.title) :
          esc(rel.type==='prerequisiteFor'?'Builds on':rel.type==='conditionFor'?'Condition':'Supported by')+' '+jump(neighbor);
        lines.push('<li>'+heading+relationSource(rel)+'</li>');
      }
      return lines.length?details('related-'+entry.id,'Related concepts ('+lines.length+')','<ul class="nb-related">'+lines.join('')+'</ul>'):'';
    }
    function relationSource(rel) {
      return (rel.label?'<p>'+(rel.inferred?'Inferred connection':'Stated connection')+'</p>':'')+
        (rel.reason?'<p>'+esc(rel.reason)+'</p>':'')+(rel.page?link(rel.page):'');
    }
    function jump(entry) {
      return '<button type="button" class="text-action" data-nb-jump="'+esc(entry.id)+'">'+esc(entry.title)+'</button>';
    }
    function detail(entry) {
      if (!entry) return '<article class="nb-detail"><h2>Choose a concept</h2><p class="nb-caption">'+
        (entries.length?'Select a concept from the notebook.':'Add your first concept.')+'</p></article>';
      const id = entry.id, edit = editor==='explanation', custom = entry.origin==='personal', pending = entry.tier==='pending';
      const chapter = !entry.retained && state.chapters?.find(ch=>String(ch.id)===String(entry.groupIndex));
      const source = getEvidence(entry);
      const reveal = showAnswer || !entry.question || edit;
      const definition = reveal && (!custom || source.concept) ? ConceptCorrelation.definitionEvidence(
        source.meaning,(_,label,unused,page)=>link(page,label),esc,{...source,coverage:state.coverage}) : '';
      const local = entry.origin==='local' && !entry.personalRevision;
      const explanation = local ? entry.explanation.split('\n\n').filter(text=>text!==source.meaning.quote).join('\n\n') : entry.explanation;
      const label = entry.personalRevision ? 'Personal revision' : local ? 'Chapter excerpts' : 'Explanation';
      const formulas = formulaLinks(entry);
      const quoteHTML = citations(entry);
      return '<article class="nb-detail" aria-labelledby="nb-entry-title"><div class="nb-kicker">'+esc(singular[tierOf(entry)] || 'Concept')+
        (chapter?' <span>·</span> '+esc(chapter.title):'')+(entry.scope?' · '+esc(entry.scope):'')+'</div>'+
        '<div class="nb-title"><h2 id="nb-entry-title" tabindex="-1">'+esc(entry.title)+'</h2>'+
        '<button type="button" class="nb-pin" data-nb-action="pin" aria-pressed="'+Boolean(entry.pinned)+'" aria-label="'+(entry.pinned?'Unpin':'Pin')+' concept"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-pin"/></svg></button></div>'+
        '<div class="nb-metrics"><span>'+esc(origins[entry.origin] || entry.origin)+'</span>'+
        (!custom&&!pending?'<span>Importance <b>'+scoreText(entry.importance)+'</b></span><span>Depth <b>'+scoreText(entry.depth)+'</b> · '+esc(depthLabels[entry.depthLevel] || '')+'</span>':'')+'</div>'+
        (entry.retained?'<p class="nb-caption">Saved from an earlier extraction. Check the original PDF citations.</p>':'')+
        (pending?'<p class="nb-alert">'+esc(entry.reviewReason || 'Source evidence needs review.')+'</p>':'')+
        (entry.question?'<section class="nb-recall"><h3>Recall</h3><p>'+esc(entry.question)+'</p>'+
          '<button type="button" class="text-action" data-nb-action="recall" aria-expanded="'+showAnswer+'">'+(showAnswer?'Hide explanation':'Show explanation')+'</button></section>':'')+
        definition+
        (reveal?'<section class="nb-explanation"><div class="nb-subhead">'+(explanation || edit?'<h3>'+label+'</h3>':'')+
          (!edit?tool('edit','Edit explanation','text-action'):'')+'</div>'+
          (edit?'<form data-nb-form="explanation"><label>Your explanation<textarea rows="7" name="explanation" required>'+esc(explanationDrafts.get(id) ?? entry.explanation)+'</textarea></label>'+formButtons('Save explanation','explanation')+'</form>':
            (explanation?'<p class="nb-prose">'+esc(explanation)+'</p>':''))+'</section>':'')+
        (entry.generatedExplanation && reveal?details('candidate-'+id,'Extracted explanation','<p class="nb-prose">'+esc(entry.generatedExplanation)+'</p>'+tool('candidate','Edit this version','text-action')):'')+
        (quoteHTML?details('source-'+id,'Textbook evidence',quoteHTML+
          (formulas ? '' : '<p class="nb-caption">No formula located in the checked passages.</p>')):'')+
        formulas+
        related(entry)+
        (!custom && (entry.importanceGrades?.length || entry.depthGrades?.length)?details('grades-'+id,'Scoring details',
          grades('Importance',NotebookEngine.dimensions(entry.profileWeights,'importance',NotebookEngine.importanceDimensions),entry.importanceGrades)+
          grades('Explanation depth',NotebookEngine.dimensions(entry.profileWeights,'depth',NotebookEngine.depthDimensions),entry.depthGrades)):'')+
        '<label class="nb-priority">Study goal relevance<select name="boost"'+(!state.goal?' disabled':'')+'>'+
          [[0,'No adjustment'],[8,'Helpful · +8'],[15,'Directly relevant · +15']].map(([n,label])=>'<option value="'+n+'"'+((entry.boost || 0)===n?' selected':'')+'>'+label+'</option>').join('')+'</select>'+
          (!custom&&!pending?'<small>Study priority '+scoreText(priority(entry))+'</small>':'')+'</label>'+
        '<section class="nb-ideas"><div class="nb-subhead"><h3>My ideas</h3>'+tool('idea','Add idea','text-action')+'</div>'+
        ((entry.ideas || []).length?'<ul>'+entry.ideas.map(idea=>'<li class="nb-prose">'+esc(idea)+'</li>').join('')+'</ul>':'')+
        (editor==='idea'?'<form data-nb-form="idea"><label>New idea<textarea name="idea" required rows="3">'+esc(ideaDrafts.get(id) || '')+'</textarea></label>'+formButtons('Save idea','idea')+'</form>':'')+'</section></article>';
    }
    function goal() {
      return '<div class="nb-goal">'+(panel==='goal'?'<form data-nb-form="goal"><label>Study goal<input name="goal" value="'+esc(goalDraft)+'" maxlength="800"></label>'+formButtons('Save goal','goal')+'</form>':
        '<span><strong>Study goal</strong> '+esc(state.goal || 'General study')+'</span>'+tool('goal',state.goal?'Edit goal':'Set goal','text-action'))+'</div>';
    }
    function focus(name) {
      shell.querySelector('[name="'+name+'"]')?.focus();
    }
    function render() {
      if (!root.contains(shell)) root.replaceChildren(shell);
      const active = shell.contains(document.activeElement) ? document.activeElement : null;
      const activeName = active?.name;
      const range = activeName && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
      const scroll = shell.querySelector('#nb-list')?.scrollTop || 0;
      for (const el of shell.querySelectorAll('details[data-nb-open]')) {
        if (el.open) openDetails.add(el.dataset.nbOpen);
        else openDetails.delete(el.dataset.nbOpen);
      }
      data();
      const items=visible();
      if (!items.some(entry=>entry.id===selected)) {
        selected=items[0]?.id || '';
        editor='';
        showAnswer=true;
      }
      const message = notice || state.status || '';
      shell.innerHTML = header()+goal()+'<p class="nb-status'+(failed?' is-error':'')+'" role="status" aria-live="polite">'+esc(message)+'</p>'+
        '<div class="nb-layout">'+navigator(items)+detail(byId.get(selected))+'</div>';
      const list = shell.querySelector('#nb-list');
      if (list) list.scrollTop=scroll;
      if (activeName) {
        const next = shell.querySelector('[name="'+activeName+'"]');
        if (next) {
          next.focus({preventScroll:true});
          if (range && typeof next.setSelectionRange==='function') next.setSelectionRange(...range);
        }
      }
    }
    function choose(id, reveal) {
      selected=id; editor=''; showAnswer=true; notice=''; failed=false;
      if (reveal) { query=''; filter=''; }
      render();
      const heading = shell.querySelector('#nb-entry-title');
      if (heading) heading.focus({preventScroll:!window.matchMedia('(max-width:760px)').matches});
    }
    async function perform(action, success, after) {
      if (saving.has(action.type)) return;
      saving.add(action.type);
      notice=''; failed=false;
      try {
        const result = await onAction(action);
        if (after) after(result);
        notice=success || '';
      } catch (error) {
        notice=error?.message || 'Could not complete this notebook action.';
        failed=true;
      } finally {
        saving.delete(action.type);
        render();
      }
    }
    shell.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.hasAttribute('data-nb-select')) return choose(target.dataset.nbSelect,false);
      if (target.hasAttribute('data-nb-jump')) return choose(target.dataset.nbJump,true);
      if (target.hasAttribute('data-concept-record')) {
        const match=byConcept.get(target.dataset.conceptRecord)?.find(item=>!item.retained);
        if (match) { event.stopPropagation(); return choose(match.id,true); }
      }
      const action=target.dataset.nbAction, entry=byId.get(selected);
      if (!action) return;
      if (['new','file','goal'].includes(action)) {
        panel=panel===action?'':action; notice=''; failed=false;
        if (action==='goal') goalDraft=state.goal || '';
        render();
        if (panel==='new') focus('name');
        if (panel==='goal') focus('goal');
        return;
      }
      switch (action) {
        case 'close':
          if (target.closest('.nb-detail')) editor='';
          else panel='';
          break;
        case 'more': limit+=pageSize; break;
        case 'recall': showAnswer=!showAnswer; if (!showAnswer) editor=''; break;
        case 'edit':
        case 'candidate':
          if (action==='candidate') explanationDrafts.set(selected,entry.generatedExplanation);
          editor='explanation'; showAnswer=true; render(); focus('explanation'); return;
        case 'idea': editor='idea'; render(); focus('idea'); return;
        case 'pin': return perform({type:'pin',id:selected,value:!entry.pinned},entry.pinned?'Concept unpinned.':'Concept pinned.');
        case 'export': return perform({type:'export'},'Notebook exported.');
        case 'context': return perform({type:'context',id:selected},'Concept exported for chat.');
        default: return;
      }
      render();
    });
    shell.addEventListener('input', event => {
      const {name,value}=event.target;
      switch (name) {
        case 'search': query=value; limit=pageSize; render(); break;
        case 'goal': goalDraft=value; break;
        case 'name': nameDraft=value; break;
        case 'newText': newTextDraft=value; break;
        case 'idea': ideaDrafts.set(selected,value); break;
        case 'explanation': explanationDrafts.set(selected,value); break;
      }
    });
    shell.addEventListener('change', event => {
      const input=event.target;
      if (input.hasAttribute('data-nb-import') && input.files.length) {
        const file = input.files[0];
        input.value='';
        return perform({type:'import',file},'Notebook imported.');
      }
      if (input.name==='tier') { filter=input.value; limit=pageSize; render(); }
      if (input.name==='boost') return perform({type:'boost',id:selected,value:Number(input.value)},'Study priority saved.');
    });
    shell.addEventListener('submit', event => {
      const form=event.target, type=form.dataset.nbForm, id=selected;
      if (!type) return;
      event.preventDefault();
      const values=new FormData(form);
      for (const el of form.elements) {
        if (el.required && !String(el.value).trim()) { el.focus(); return; }
      }
      switch (type) {
        case 'explanation': return perform({type,id,text:values.get('explanation').trim()},'Explanation saved.',()=>{
          explanationDrafts.delete(id); if (selected===id) editor='';
        });
        case 'idea': return perform({type,id,text:values.get('idea').trim()},'Idea saved.',()=>{
          ideaDrafts.delete(id); if (selected===id) editor='';
        });
        case 'add': return perform({type,title:values.get('name').trim(),text:values.get('newText').trim()},'Concept saved.',newId=>{
          panel=''; editor=''; nameDraft=''; newTextDraft=''; query=''; filter=''; showAnswer=true;
          if (typeof newId==='string') selected=newId;
        });
        case 'goal': return perform({type,text:values.get('goal').trim()},'Study goal saved.',()=>{panel='';});
      }
    });
    return {render};
  }
  return {create};
})();

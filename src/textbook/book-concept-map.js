'use strict';

const BookConceptMap = (() => {
  function conceptName(id, pack) {
    return pack.concepts[id].name || pack.study.passages[id].name;
  }

  function openConcept(concept,escapeHTML) {
    return concept ? '<p><button type="button" class="text-action" data-concept-record="'+
      escapeHTML(concept.key)+'">Open book-wide concept</button></p>' : '';
  }

  function disclosure(id, label, content, className = '') {
    return '<section id="' + id + '" class="book-map-disclosure" aria-label="' + label + '" aria-hidden="true" inert>' +
      '<div class="book-map-disclosure-body"><div class="book-map-inline-detail ' + className + '">' +
      content + '</div></div></section>';
  }

  function bookOneTopics(book, pdfLink, escapeHTML, formulaLinks) {
    const {index} = book;
    const pack = PrivateCuration.forDigest(book.digest);
    const {topics,concepts,readingLabels} = pack;
    const coverage = ImportCoverage.summarize(book.coveragePages || index.pages);
    const readings = new Map(index.groups.map(group => [Number(group.title.match(/^Reading (\d+)\b/)?.[1]),group]));
    const glossary = BookIndex.vocabulary(index);
    const prepared = new Set();
    const entries = new Map(vocabulary(book.digest).map(({id,name,page})=>{
      const term = name.toLowerCase();
      const concept = glossary.resolve(term,undefined,{page});
      if (concept) prepared.add(concept.key);
      const result = ConceptCorrelation.evidence(book,concept?.key || term);
      const body = ConceptCorrelation.definitionEvidence(result.meaning,pdfLink,escapeHTML,{...result,coverage});
      const formulas = formulaLinks({title:name,aliases:concepts[id].aliases,preferredPage:page,evidence:[{page}]});
      return [id,{pages:[page,result.meaning.page],html:'<li><details name="topic-concepts"><summary>'+
        escapeHTML(name)+'</summary>'+body+formulas+openConcept(concept,escapeHTML)+'</details></li>'}];
    }));
    // The edition's short topic lists cover only some of the terms defined in each reading.
    const definitions = new Map();
    for (const concept of glossary.terms.values()) {
      if (prepared.has(concept.key)) continue;
      for (const source of concept.definitions) {
        const reading = index.groups[source.groupIndex];
        if (!definitions.has(reading)) definitions.set(reading,new Map());
        definitions.get(reading).set(concept.key,{concept,source});
      }
    }
    function readingDefinitions(reading) {
      const extra = definitions.get(reading);
      if (!extra?.size) return '';
      const rows = [...extra.values()].sort((a,b)=>a.source.page-b.source.page || a.source.position-b.source.position)
        .map(({concept,source})=>{
          const result = ConceptCorrelation.evidence(book,concept.key,source.id,source);
          const label = concept.scope ? concept.term+' ('+concept.scope+')' : concept.term;
          return '<li><details name="topic-concepts"><summary>'+escapeHTML(label)+'</summary>'+
            ConceptCorrelation.definitionEvidence(result.meaning,pdfLink,escapeHTML,{...result,coverage})+
            formulaLinks({title:concept.term,conceptKey:concept.key,evidence:[source]})+
            openConcept(concept,escapeHTML)+'</details></li>';
        });
      return '<h4>Definitions in this reading</h4><ul class="book-map-concept-list" aria-label="Definitions in this reading">'+rows.join('')+'</ul>';
    }
    function conceptList(ids,reading) {
      const items = ids.map(id=>entries.get(id)).filter(entry=>!reading ||
        entry.pages.some(page=>page>=reading.page && page<=reading.end));
      return items.length ? '<h4>Key concepts</h4><ul class="book-map-concept-list" aria-label="Key concepts">'+
        items.map(item=>item.html).join('')+'</ul>' : '';
    }
    return Object.entries(topics).map(([id, group]) => ({
      id, name:group.name, detail:conceptList(group.concepts),
      readings:group.readings.map(number => {
        const reading = readings.get(number);
        return {number, badge:'R'+number, label:readingLabels[number-1], summary:pack.study.readingSummaries[number],
          detail:reading ? readingDetail(reading,conceptList(group.concepts,reading)+readingDefinitions(reading),pdfLink,escapeHTML) : ''};
      })
    }));
  }

  function overview(mapTopics, escapeHTML) {
    const clusters = mapTopics.map(({id,name,detail,readings}) => {
      const nodes = readings.map(({number,badge,label,summary,detail}) => {
        const panel = 'map-reading-' + number;
        return '<li class="book-map-reading-node"><button type="button" class="book-map-reading" data-map-reading="' +
          number + '" data-reading-topic="' + id + '" aria-label="Reading ' + number + ': ' + escapeHTML(label) +
          '" aria-expanded="false" aria-controls="' + panel + '" aria-describedby="reading-summary-' + number + '"><small aria-hidden="true">' + escapeHTML(badge) +
          '</small><span aria-hidden="true">' + escapeHTML(label) + '</span><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-disclosure"/></svg></button>' +
          '<p class="book-map-reading-summary" id="reading-summary-' + number + '">' + escapeHTML(summary) + '</p>' +
          disclosure(panel,'Selected reading',detail) + '</li>';
      });
      return '<section class="book-map-cluster"><h3><button type="button" class="book-map-topic" data-map-topic="' +
        id + '" aria-expanded="false" aria-controls="map-topic-' + id + '">' + escapeHTML(name) + '</button></h3>' +
        disclosure('map-topic-' + id,'Selected topic',detail,'book-map-topic-detail') +
        '<ul class="book-map-branch">' + nodes.join('') + '</ul></section>';
    });
    const columns = [0, 1].map(column => '<div class="book-map-column">' +
      clusters.filter((_,index)=>index%2 === column).join('') + '</div>');
    return '<div class="book-map-board">' +
      '<div class="book-map-nodes" role="group" aria-label="Book topics">' + columns.join('') + '</div></div>';
  }

  function updateSelection(root, {topic,reading}) {
    for (const control of root.querySelectorAll('[data-map-topic], [data-map-reading]')) {
      const isTopic = 'mapTopic' in control.dataset;
      const expanded = isTopic ? control.dataset.mapTopic === topic && !reading : Number(control.dataset.mapReading) === reading;
      if (isTopic) control.closest('.book-map-cluster').classList.toggle('is-selected',control.dataset.mapTopic === topic);
      else control.closest('.book-map-reading-node').classList.toggle('is-expanded',expanded);
      if (control.getAttribute('aria-expanded') === String(expanded)) continue;
      control.setAttribute('aria-expanded',String(expanded));
      const panel = root.querySelector('#'+control.getAttribute('aria-controls'));
      panel.setAttribute('aria-hidden',String(!expanded));
      panel.inert = !expanded;
    }
  }

  function readingDetail(reading, conceptHTML, pdfLink, escapeHTML) {
    const modules = reading.sections.filter(section => /^Module \d+/i.test(section.name));
    return readingPanel(reading.title.replace(/^Reading \d+\s*/i,''),reading,reading.sections[0].id,conceptHTML,modules,pdfLink,escapeHTML);
  }

  function readingPanel(title, range, sectionId, conceptHTML, modules, pdfLink, escapeHTML) {
    return '<h4 class="book-map-reading-title">' + escapeHTML(title) + '</h4>' +
      '<div class="book-map-source">' + pdfLink(sectionId,'Open reading · pp. ' + range.page + '–' + range.end,'',range.page) + '</div>' +
      conceptHTML + (modules.length ? '<h4>Modules</h4><ul class="book-map-modules">' +
        modules.map(section=>'<li>'+pdfLink(section.id,section.name,'',section.page)+'</li>').join('') + '</ul>' : '');
  }

  function vocabulary(digest) {
    const pack = PrivateCuration.forDigest(digest);
    if (!pack?.study) return [];
    return Object.entries(pack.concepts).map(([id,concept])=>({
      id,name:conceptName(id,pack),summary:concept.summary,page:concept.page || pack.study.passages[id].page,calculation:concept.calculation
    }));
  }

  function extractedTopics(book, pdfLink, escapeHTML, formulaLinks) {
    const index = book.index;
    const coverage = ImportCoverage.summarize(book.coveragePages || index.pages);
    const glossary = BookIndex.vocabulary(index);
    const sectionNames = new Map(index.groups.flatMap(group => group.sections.map(section => [section.id, section.name])));
    function node(entry) {
      const concept = glossary.terms.get(entry.conceptKey);
      const result = ConceptCorrelation.evidence(book,concept?.key || entry.title.toLowerCase(),entry.sectionId,entry.evidence[0]);
      const pages = [...new Set(entry.evidence.map(anchor => anchor.page))];
      const uses = (concept?.uses || []).filter(source=>source.id!==entry.sectionId).map(({id,page})=>
        pdfLink(id,sectionNames.get(id)+' · PDF p. '+page,'',page));
      const relations = (concept?.relations || []).map(rel=>'<li>'+ConceptCorrelation.localRelationship(rel,
        glossary.terms.get(rel.from).term,glossary.terms.get(rel.to).term,pdfLink,escapeHTML)+'</li>');
      const name = concept?.scope ? entry.title+' ('+concept.scope+')' : entry.title;
      return '<li><details name="topic-concepts"><summary>'+escapeHTML(name)+'</summary>'+
        ConceptCorrelation.definitionEvidence(result.meaning,pdfLink,escapeHTML,{...result,coverage})+
        (result.meaning.kind==='gap' ? '<h4>Textbook passages</h4><p>'+escapeHTML(entry.explanation)+'</p>' : '')+
        pages.filter(page=>page!==result.meaning.page && page!==result.calculation?.page)
          .map(page=>pdfLink(null,'PDF p. '+page,'',page)).join(' · ')+
        formulaLinks(entry)+
        (relations.length ? '<h4>Concept relationships</h4><ul aria-label="Concept relationships">'+relations.join('')+'</ul>' : '')+
        (uses.length ? '<p>Also used in '+uses.join(' · ')+'</p>' : '')+
        openConcept(concept,escapeHTML)+
        '</details></li>';
    }
    const list = entries => entries.length ? '<h4>Key concepts</h4><ul class="book-map-concept-list" aria-label="Key concepts">' +
      entries.map(node).join('') + '</ul>' : '';
    function ranked(group) {
      return NotebookEngine.seed(index,index.groups.indexOf(group)).sort((a,b) =>
        Number(b.tier === 'core') - Number(a.tier === 'core') || b.importance - a.importance || a.title.localeCompare(b.title));
    }
    function topic(id,name,readings) {
      const unique = new Map();
      for (const entry of [...readings.map(r=>r.entries[0]).filter(Boolean), ...readings.flatMap(r=>r.entries)]) {
        const key = entry.conceptKey || entry.title.toLowerCase();
        if (!unique.has(key)) unique.set(key,entry);
        if (unique.size === 5) break;
      }
      return {id,name,readings,detail:list([...unique.values()]) || '<p>No key concepts could be extracted from these pages.</p>'};
    }
    function row(number,label,summary,range,sectionId,entries,modules) {
      const title = (range.title || range.name).replace(/^Reading \d+\s*/i,'');
      return {number,badge:'R'+number,label,summary,entries,
        detail:readingPanel(title,range,sectionId,list(entries),modules,pdfLink,escapeHTML)};
    }
    const optionalTopics = PrivateCuration.forDigest(book.digest);
    if (optionalTopics && !optionalTopics.study) {
      const bookTwoTopics = optionalTopics.topics;
      const byNumber = new Map(index.groups.map(group=>[Number(group.title.match(/^Reading (\d+)\b/)?.[1]),group]));
      if (bookTwoTopics.every(([,rows])=>rows.every(([n])=>byNumber.has(n)))) {
        return bookTwoTopics.map(([name,rows],i)=>topic('topic-'+i,name,rows.map(([number,label,summary,key])=>{
          const group = byNumber.get(number), entries = ranked(group);
          const preferred = entries.find(e=>e.title.toLowerCase()===key.toLowerCase());
          const picks = preferred ? [preferred,...entries.filter(e=>e!==preferred)] : entries;
          return row(number,label,summary,group,group.sections[0].id,picks.slice(0,4),group.sections.filter(s=>/^Module \d+/i.test(s.name)));
        })));
      }
    }
    // Some textbooks name each parent topic in the quiz bookmark after its readings.
    const numberedTopics = [], readingNumbers = new Set();
    let pending = [];
    for (const group of index.groups) {
      const reading = group.title.match(/^Reading (\d+)\s*[:–—-]?\s+(.+)/i);
      if (reading) {
        pending.push({number:Number(reading[1]), label:reading[2], group});
        readingNumbers.add(Number(reading[1]));
      }
      const quiz = group.title.match(/^Topic Quiz\s*:\s*(.+)/i);
      if (quiz && pending.length) {
        numberedTopics.push({name:quiz[1],rows:pending});
        pending = [];
      }
    }
    if (numberedTopics.length && !pending.length && readingNumbers.size === numberedTopics.reduce((n,t)=>n+t.rows.length,0)) {
      return numberedTopics.map(({name,rows},i)=>topic('topic-'+i,name,rows.map(({number,label,group})=>
        row(number,label,BookIndex.chapterSummary(index,group),group,group.sections[0].id,ranked(group).slice(0,4),
          group.sections.filter(s=>s.name!==group.title)))));
    }
    const groups = index.groups.filter(g=>!/^(?:opening pages|contents|learning outcome statements|topic quiz|formulas|index|references|bibliography)\b/i.test(g.title));
    const chapters = groups.length ? groups : index.groups;
    const flat = chapters.every(g=>g.sections.length===1);
    const allRows = [], clusters = [];
    let number = 0;
    for (const group of chapters) {
      const entries = ranked(group);
      const rows = group.sections.map(section=>{
        const picks = entries.filter(e=>e.sectionId===section.id || group.sections.length===1).slice(0,4);
        const summary = (group.sections.length===1 && BookIndex.chapterSummary(index,group)) ||
          (picks.length ? 'Explore ' + new Intl.ListFormat('en').format(picks.slice(0,3).map(e=>e.title)) + '.' :
            'Read ' + section.name + ' on PDF page ' + section.page + '.');
        return row(++number,section.name,summary,section,section.id,picks,[]);
      });
      if (flat) allRows.push(...rows);
      else clusters.push(topic('topic-'+clusters.length,group.title,rows));
    }
    return flat ? [topic('topic-0',book.title,allRows)] : clusters;
  }

  function render(book, pdfLink, escapeHTML, formulaLinks) {
    const mapTopics = PrivateCuration.forDigest(book.digest)?.study ? bookOneTopics(book,pdfLink,escapeHTML,formulaLinks) :
      extractedTopics(book,pdfLink,escapeHTML,formulaLinks);
    return '<section class="panel book-map" aria-label="Book concept map"><header class="book-map-head"><h1>Book concept map</h1></header>' +
      overview(mapTopics,escapeHTML) + '</section>';
  }

  return {render,updateSelection,vocabulary};
})();

'use strict';

const ConceptCorrelation = (() => {
  const pageSize = 24;
  const relatedPageSize = 8;
  const aliases = {
    present: ['pv'], npv: ['npv'], irr: ['irr'], money: ['mwr', 'money weighted return'],
    correlation: ['correlation'], wacc: ['wacc']
  };
  const normalize = text => text.trim().replace(/[\s-]+/g,' ').toLowerCase();

  // Keep edition-specific guidance attached to one sense. An abbreviation used
  // independently elsewhere in the book must not merge two vocabulary entries.
  const preparedByIndex = new WeakMap();
  function preparedConcepts({digest,index}) {
    if (!PrivateCuration.forDigest(digest)?.study) return;
    const revision = PrivateCuration.revision();
    const cached = preparedByIndex.get(index);
    if (cached?.revision===revision) return cached.records;
    const glossary = BookIndex.vocabulary(index), records = new Map();
    for (const concept of BookConceptMap.vocabulary(digest)) {
      const term = concept.name.toLowerCase();
      const current = glossary.resolve(term,undefined,{page:concept.page});
      if (!current && glossary.candidates(term).length) continue;
      const knownAliases = aliases[concept.id] || [];
      if (current && current.term!==term && !knownAliases.includes(current.term)) continue;
      if (current?.scope && !current.uses.some(use=>use.page===concept.page)) continue;
      const key = current?.key || term;
      const alternate = knownAliases.filter(alias=>glossary.candidates(alias).every(candidate=>
        candidate.key===key || !candidate.scope && !candidate.definitions.length && !candidate.inferences.length));
      records.set(key,{...concept,key,aliases:[...new Set([...(current?.aliases || []),...alternate])]});
    }
    preparedByIndex.set(index,{records,revision});
    return records;
  }

  function evidence(book,key,sectionId,source) {
    const {index} = book;
    const meaning = BookIndex.meaning(index,key,sectionId,source);
    const result = {meaning};
    if (meaning.candidates?.length) return result;
    const current = BookIndex.vocabulary(index).resolve(key,sectionId,source);
    const record = preparedConcepts(book)?.get(current?.key || key);
    if (record && meaning.kind==='gap') {
      result.preparedSummary = {text:record.summary,origin:'From your private study pack',page:record.page};
    }
    // A method belongs only to the result of the calculation.
    const method = current?.relations.find(rel=>rel.from===current.key && !rel.inferred &&
      /^is calculated (using|from)$/.test(rel.label) && (!record?.calculation || rel.page===record.page));
    if (method) {
      const {page,id,position,quote} = method;
      result.calculation = {page,id,position,quote};
    } else if (record?.calculation) {
      const use = current?.uses.find(item=>item.page===record.page);
      result.calculation = {page:record.page,id:use?.id};
    }
    return result;
  }

  function create(book) {
    const {index} = book;
    const vocabulary = BookIndex.vocabulary(index);
    const entries = new Map(), concepts = new Map();
    for (const [key,entry] of vocabulary.terms) {
      entries.set(key,{...entry,name:entry.term});
    }
    const prepared = preparedConcepts(book);
    for (const [key,concept] of prepared || []) {
      const entry = {...entries.get(key),...concept};
      entries.set(key,entry);
      concepts.set(concept.id,entry);
    }
    const links = prepared ? [...Study.forBook(book.digest).connections,...PrivateCuration.forDigest(book.digest).additionalLinks].filter(link=>
      concepts.has(link.from) && concepts.has(link.to)) : [];
    const ordered = [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name));
    return {index,digest:book.digest,coverage:ImportCoverage.summarize(book.coveragePages || index.pages),
      vocabulary,entries,concepts,links,ordered};
  }

  function initialSelection(matches,query) {
    // Exact matches sort first. Keep both senses available before the reader chooses one.
    const text = normalize(query);
    if (matches[1] && [matches[1].name,...matches[1].aliases].some(name=>normalize(name)===text)) return;
    return matches[0]?.key;
  }

  function search(book, text) {
    const query = normalize(text);
    if (!query) return [];
    const words = query.split(' ');
    return book.ordered.flatMap(entry => {
      const names = [entry.name,...entry.aliases].map(normalize);
      if (names.includes(query)) return [{entry,rank:0}];
      if (names.some(name=>name.startsWith(query))) return [{entry,rank:1}];
      if (names.some(name=>name.includes(query))) return [{entry,rank:2}];
      return names.some(name=>words.every(word=>name.split(' ').includes(word))) ? [{entry,rank:3}] : [];
    }).sort((a,b)=>a.rank-b.rank).map(match=>match.entry);
  }

  const nameOf = ({name,term,scope}) => (name || term)+(scope ? ' ('+scope+')' : '');

  function star(entry, state, escapeHTML) {
    return '<button type="button" class="correlation-star" data-correlation-star="'+escapeHTML(entry.key)+
      '" aria-label="Star '+escapeHTML(nameOf(entry))+'" aria-pressed="'+state.starred.has(entry.key)+
      '" title="Star '+escapeHTML(entry.name)+'"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-favorite"/></svg></button>';
  }

  function termList(entries, state, label, escapeHTML) {
    return '<ul class="concept-list correlation-results" aria-label="'+label+'">' + entries.map(entry=>
      '<li><button type="button" class="concept-list-entry" data-correlation-term="'+escapeHTML(entry.key)+'" aria-pressed="'+
      (entry.key===state.selected)+'">'+escapeHTML(nameOf(entry))+'</button>'+star(entry,state,escapeHTML)+'</li>').join('') + '</ul>';
  }

  function coverageText(coverage) {
    if (!coverage.unchecked.length && !coverage.unverified.length) return ImportCoverage.describe(coverage);
    const parts = [coverage.checked+' of '+coverage.total+' PDF pages checked.'];
    for (const [label,pages] of [['Unchecked',coverage.unchecked],['Text unverified on',coverage.unverified],['Text recovered on',coverage.recovered]]) {
      if (!pages.length) continue;
      const ranges = [];
      for (let i=0;i<pages.length;i++) {
        const first = pages[i];
        while (pages[i+1]===pages[i]+1) i++;
        ranges.push(first===pages[i] ? first : first+'–'+pages[i]);
      }
      parts.push(label+' PDF '+(pages.length===1 ? 'page ' : 'pages ')+ranges.join(', ')+'.');
    }
    return parts.join(' ');
  }

  function definitionEvidence(meaning,pdfLink,escapeHTML,{preparedSummary,calculation,coverage}={}) {
    const label = {stated:'Definition',inferred:'Inferred meaning',gap:'Definition unavailable'}[meaning.kind];
    const description = meaning.kind==='gap' ? '<p>The passages checked so far do not establish a meaning in this context.</p>' :
      meaning.interpretation ? '<p>'+escapeHTML(meaning.interpretation)+'</p>' : '';
    const alternatives = meaning.candidates?.length ? '<p>Choose a meaning to see its supporting passages.</p><ul>'+
      meaning.candidates.map(item=>'<li><button type="button" class="text-action" data-concept-record="'+escapeHTML(item.key)+'">'+
        escapeHTML(nameOf(item))+'</button>'+(item.quote ? '<blockquote>'+escapeHTML(item.quote)+'</blockquote>' : '')+
        (item.page ? pdfLink(item.id,'PDF p. '+item.page,'',item.page) : '')+'</li>').join('')+'</ul>' : '';
    const summary = meaning.kind==='gap' && preparedSummary && !alternatives ?
      '<section aria-label="Prepared summary"><h3>Prepared summary</h3><p class="muted">'+escapeHTML(preparedSummary.origin)+
      '</p><p>'+escapeHTML(preparedSummary.text)+'</p>'+
      (preparedSummary.page!==calculation?.page ? pdfLink(null,'Open source · PDF p. '+preparedSummary.page,'',preparedSummary.page) : '')+'</section>' : '';
    const method = calculation ? '<section aria-label="Calculation"><h3>Calculation</h3>'+
      (calculation.quote ? '<blockquote>'+escapeHTML(calculation.quote)+'</blockquote>' : '')+
      pdfLink(calculation.id,'PDF p. '+calculation.page,'',calculation.page)+'</section>' : '';
    return '<section aria-label="Definition" class="correlation-definition"><h3>'+label+'</h3>'+description+
      (meaning.quote ? '<blockquote>'+escapeHTML(meaning.quote)+'</blockquote>'+pdfLink(meaning.id,'PDF p. '+meaning.page,'',meaning.page) : '')+
      alternatives+(coverage ? '<p class="muted">'+escapeHTML(coverageText(coverage))+'</p>' : '')+'</section>'+summary+method;
  }

  function localRelationship(rel,sourceTerm,targetTerm,pdfLink,escapeHTML) {
    return '<p>'+escapeHTML(sourceTerm+' '+rel.label+' '+targetTerm)+(rel.inferred?' in this example':'')+'</p><details><summary>'+
      (rel.inferred?'Inferred connection':'Stated connection')+'</summary><blockquote>'+escapeHTML(rel.quote)+'</blockquote>'+
      pdfLink(rel.id,'PDF p. '+rel.page,'',rel.page)+'</details>';
  }

  function sources(entry, pdfLink) {
    if (!entry.uses?.length) return '';
    const pages = new Map();
    for (const source of entry.uses) if (!pages.has(source.page)) pages.set(source.page, source);
    return '<details class="correlation-sources"><summary>Textbook passages</summary><ul class="refs" aria-label="Textbook passages">'+
      [...pages.values()].map(source=>'<li>'+pdfLink(source.id,'PDF p. '+source.page,'',source.page)+'</li>').join('')+'</ul></details>';
  }

  function relationships(book, entry, state, pdfLink, escapeHTML) {
    const known = new Set();
    const cited = book.links.filter(link=>link.from===entry.id || link.to===entry.id).map(link=>{
      const from=book.concepts.get(link.from), to=book.concepts.get(link.to);
      const neighbor=link.from===entry.id ? to : from;
      known.add(neighbor.key);
      return '<li><div class="correlation-link-title"><button type="button" class="text-action" data-correlation-term="'+
        escapeHTML(neighbor.key)+'">'+escapeHTML(neighbor.name)+'</button>'+star(neighbor,state,escapeHTML)+
        '</div><p>'+escapeHTML(from.name+' '+link.label+' '+to.name)+'</p><details><summary>'+
        (link.inferred ? 'Inferred connection' : 'Textbook connection')+'</summary><p>'+escapeHTML(link.reason)+'</p><div class="refs">'+
        [from,to].map(concept=>pdfLink(null,concept.name+' · PDF p. '+concept.page,'',concept.page)).join('')+'</div></details></li>';
    });
    for (const rel of entry.relations || []) {
      const from = book.entries.get(rel.from);
      const to = book.entries.get(rel.to);
      const neighbor = from.key===entry.key ? to : from;
      if (neighbor.key===entry.key) continue;
      known.add(neighbor.key);
      cited.push('<li><div class="correlation-link-title"><button type="button" class="text-action" data-correlation-term="'+
        escapeHTML(neighbor.key)+'">'+escapeHTML(nameOf(neighbor))+'</button>'+star(neighbor,state,escapeHTML)+
        '</div>'+localRelationship(rel,from.name,to.name,pdfLink,escapeHTML)+'</li>');
    }
    const linked = new Map();
    for (const match of book.vocabulary.related(entry.key)) {
      if (!known.has(match.term)) linked.set(match.term,match);
    }
    const context = [...linked].sort((a,b)=>Number(b[1].samePage)-Number(a[1].samePage) || b[1].score-a[1].score).slice(0,state.relatedLimit).map(([key,match])=>{
      const pages = match.samePage ? [match.from] : [match.from,match.to];
      const neighbor = book.entries.get(key);
      return '<li><div class="correlation-link-title"><button type="button" class="text-action" data-correlation-term="'+escapeHTML(key)+'">'+
        escapeHTML(nameOf(neighbor))+'</button>'+star(neighbor,state,escapeHTML)+'</div><div class="refs">'+
        pages.map(source=>pdfLink(source.id,'PDF p. '+source.page,'',source.page)).join('')+'</div></li>';
    });
    return (cited.length ? '<h3>Concept relationships</h3><ul class="correlation-links" aria-label="Concept relationships">'+cited.join('')+'</ul>' : '')+
      (context.length ? '<h3>Found in the same passages</h3><ul class="correlation-links correlation-context" aria-label="Found in the same passages">'+context.join('')+'</ul>' : '')+
      (linked.size>state.relatedLimit ? '<button type="button" class="text-action correlation-more" data-correlation-related-more>Show more related terms</button>' : '')+
      (!cited.length && !context.length ? '<p class="muted">No related vocabulary found.</p>' : '');
  }

  function content(book, state, pdfLink, escapeHTML) {
    if (!state.query.trim()) {
      const favorites = book.ordered.filter(entry=>state.starred.has(entry.key));
      return '<section class="correlation-favorites" aria-labelledby="starred-title"><h2 id="starred-title">Starred concepts</h2>'+
        (favorites.length ? termList(favorites,state,'Starred concepts',escapeHTML) : '<p class="muted">Star a concept to find it here.</p>')+'</section>';
    }
    if (!state.matches.length) return '<p class="correlation-empty muted" role="status">No matching concepts.</p>';
    const entry = book.entries.get(state.selected);
    const result = evidence(book,entry?.key || state.query.trim().toLowerCase());
    return '<div class="correlation-layout"><div>'+termList(state.matches.slice(0,state.limit),state,'Vocabulary results',escapeHTML)+
      (state.matches.length>state.limit ? '<button type="button" class="text-action correlation-more" data-correlation-more>Show more terms</button>' : '')+
      '</div><div class="correlation-detail"><div class="correlation-title"><h2 id="correlation-term" tabindex="-1">'+escapeHTML(entry ? nameOf(entry) : state.query)+'</h2>'+
      (entry ? star(entry,state,escapeHTML) : '')+'</div>'+
      definitionEvidence(result.meaning,pdfLink,escapeHTML,{...result,coverage:book.coverage})+
      (entry ? sources(entry,pdfLink)+relationships(book,entry,state,pdfLink,escapeHTML) : '')+'</div></div>';
  }

  function render(book, state, pdfLink, escapeHTML) {
    return '<section class="panel correlation'+(state.query.trim() ? '' : ' is-home')+'" aria-label="Concept correlation">'+
      '<header class="correlation-header"><h1>Concept correlation</h1><form id="correlation-form" class="correlation-search" role="search">'+
      '<div class="search-input"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-search"/></svg>'+
      '<input id="correlation-search" type="search" aria-label="Search concepts" placeholder="Search concepts" value="'+escapeHTML(state.query)+'">'+
      '<button type="button" id="correlation-clear" aria-label="Clear search"'+(state.query.trim() ? '' : ' hidden')+'>×</button></div>'+
      '<button class="primary" type="submit">Search</button></form></header><div id="correlation-content">'+
      content(book,state,pdfLink,escapeHTML)+'</div></section>';
  }

  return {create,search,initialSelection,content,render,evidence,definitionEvidence,localRelationship,pageSize,relatedPageSize};
})();

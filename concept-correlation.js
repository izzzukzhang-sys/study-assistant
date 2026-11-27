'use strict';

const ConceptCorrelation = (() => {
  const pageSize = 24;
  const relatedPageSize = 8;
  const aliases = {
    present: ['pv'], npv: ['npv'], irr: ['irr'], money: ['mwr', 'money weighted return'],
    correlation: ['correlation'], wacc: ['wacc']
  };
  const additionalLinks = [
    {from:'correlation',to:'covariance',label:'helps calculate',
      reason:'Page 105 defines correlation. Page 192 calculates covariance from correlation and the two standard deviations.'},
    {from:'covariance',to:'portfolio-risk',label:'contributes to',
      reason:'Pages 191–192 use covariance between pairs of assets to calculate portfolio variance.'},
    {from:'variance',to:'portfolio-risk',label:'contributes to',
      reason:'Page 96 introduces variance. Page 191 includes individual asset variances in the calculation of portfolio risk.'},
    {from:'correlation',to:'portfolio-risk',label:'affects',inferred:true,
      reason:'Page 105 defines correlation. Pages 191–192 use the relationship between asset returns to calculate portfolio variance.'},
    {from:'exchange-rate',to:'forward-premium',label:'provides the spot benchmark for',
      reason:'Page 369 introduces exchange rate quotes. Page 386 measures a forward premium or discount relative to the spot rate.'}
  ];
  const normalize = text => text.trim().replace(/[\s-]+/g,' ').toLowerCase();

  function create(index, verifiedCFA) {
    const vocabulary = BookIndex.vocabulary(index);
    const entries = new Map(), canonical = new Map(), concepts = new Map();
    for (const [term,entry] of vocabulary.terms) {
      entries.set(term,{...entry,key:term,name:term,aliases:[],bookTerms:[term]});
    }
    if (verifiedCFA) {
      for (const concept of BookConceptMap.vocabulary()) {
        const key = concept.name.toLowerCase();
        const alternate = aliases[concept.id] || [];
        const bookTerms = [key,...alternate].filter(term=>vocabulary.terms.has(term));
        const entry = {...concept,key,aliases:alternate,bookTerms};
        for (const term of bookTerms) {
          canonical.set(term,key);
          if (term !== key) entries.delete(term);
        }
        entries.set(key,entry);
        concepts.set(concept.id,entry);
      }
    }
    const links = verifiedCFA ? [...Study.connections,...additionalLinks] : [];
    const ordered = [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name));
    return {index,vocabulary,entries,canonical,concepts,links,ordered};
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

  function star(entry, state, escapeHTML) {
    return '<button type="button" class="correlation-star" data-correlation-star="'+escapeHTML(entry.key)+
      '" aria-label="Star '+escapeHTML(entry.name)+'" aria-pressed="'+state.starred.has(entry.key)+
      '" title="Star '+escapeHTML(entry.name)+'"><svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-favorite"/></svg></button>';
  }

  function termList(entries, state, label, escapeHTML) {
    return '<ul class="correlation-results" aria-label="'+label+'">' + entries.map(entry=>
      '<li><button type="button" data-correlation-term="'+escapeHTML(entry.key)+'" aria-pressed="'+
      (entry.key===state.selected)+'">'+escapeHTML(entry.name)+'</button>'+star(entry,state,escapeHTML)+'</li>').join('') + '</ul>';
  }

  function definition(book, entry, pdfLink, escapeHTML) {
    if (entry.summary) return '<section aria-label="Definition" class="correlation-definition"><h3>Definition</h3><p>' +
      escapeHTML(entry.summary) + '</p>' + pdfLink(null,'PDF p. '+entry.page,'',entry.page) + '</section>';
    const source = entry.definition || entry.uses[0];
    const label = entry.definition ? 'Definition' : 'In the textbook';
    return '<section aria-label="'+label+'" class="correlation-definition"><h3>'+label+'</h3><blockquote>' +
      escapeHTML(BookIndex.excerpt(book.index.pages[source.page-1].text,entry.term,260,source.position)) + '</blockquote>' +
      pdfLink(source.id,'PDF p. '+source.page,'',source.page) + '</section>';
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
    const linked = new Map();
    for (const term of entry.bookTerms) {
      for (const match of book.vocabulary.related(term)) {
        const key=book.canonical.get(match.term) || match.term;
        if (key===entry.key || known.has(key)) continue;
        if ((linked.get(key)?.score || 0) < match.score) linked.set(key,match);
      }
    }
    const context = [...linked].sort((a,b)=>Number(b[1].samePage)-Number(a[1].samePage) || b[1].score-a[1].score).slice(0,state.relatedLimit).map(([key,match])=>{
      const pages = match.samePage ? [match.from] : [match.from,match.to];
      const neighbor = book.entries.get(key);
      return '<li><div class="correlation-link-title"><button type="button" class="text-action" data-correlation-term="'+escapeHTML(key)+'">'+
        escapeHTML(neighbor.name)+'</button>'+star(neighbor,state,escapeHTML)+'</div><div class="refs">'+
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
    if (!state.matches.length) return '<p class="correlation-empty muted" role="status">No matching vocabulary.</p>';
    const entry = book.entries.get(state.selected);
    return '<div class="correlation-layout"><div>'+termList(state.matches.slice(0,state.limit),state,'Vocabulary results',escapeHTML)+
      (state.matches.length>state.limit ? '<button type="button" class="text-action correlation-more" data-correlation-more>Show more terms</button>' : '')+
      '</div><div class="correlation-detail"><div class="correlation-title"><h2 id="correlation-term" tabindex="-1">'+escapeHTML(entry.name)+'</h2>'+
      star(entry,state,escapeHTML)+'</div>'+definition(book,entry,pdfLink,escapeHTML)+relationships(book,entry,state,pdfLink,escapeHTML)+'</div></div>';
  }

  function render(book, state, pdfLink, escapeHTML) {
    return '<section class="panel correlation'+(state.query.trim() ? '' : ' is-home')+'" aria-label="Concept correlation">'+
      '<header class="correlation-header"><h1>Concept correlation</h1><div class="correlation-search">'+
      '<svg class="desk-icon" aria-hidden="true" focusable="false"><use href="#desk-i-search"/></svg><input id="correlation-search" type="search" aria-label="Search vocabulary"'+
      ' placeholder="Search a term or abbreviation" value="'+escapeHTML(state.query)+'"><button type="button" id="correlation-clear"'+
      ' aria-label="Clear search"'+(state.query.trim() ? '' : ' hidden')+'>×</button></div></header><div id="correlation-content">'+
      content(book,state,pdfLink,escapeHTML)+'</div></section>';
  }

  return {create,search,content,render,pageSize,relatedPageSize};
})();

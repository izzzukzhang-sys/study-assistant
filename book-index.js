'use strict';

const BookIndex = (() => {
  const version = 1;
  const clean = text => text.replace(/\s+/g, ' ').trim();
  const generic = /^(?:learning outcome|los\b|module\b|chapter\b|reading\b|figure\b|table\b|answer\b|example\b|professor|question\b|key concept|contents\b|solution\b|appendix\b|note\b)/i;

  function usableTerm(raw) {
    const t = clean(raw).replace(/\s+\([^)]*\)\s*$/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (t.length < 3 || t.length > 64 || t.split(' ').length > 7 || !/\p{L}{2}/u.test(t)) return '';
    if (generic.test(t) || /[!?:=;,]/.test(t) || /\b(?:and|or|by|for|the|in|is|of|at|to)$/i.test(t) || (t.length > 9 && t.toUpperCase() === t)) return '';
    return t;
  }

  function pageRecord(items, boldFonts) {
    let text = '', run = '', previous = '', line = '';
    const terms = new Set(), headings = [];
    function flush() {
      const term = usableTerm(run);
      if (term) terms.add(term.toLowerCase());
      run = '';
    }
    function endLine() {
      const candidate = clean(line);
      if (candidate.length > 3 && candidate.length < 125 && headings.length < 7) headings.push(candidate);
      line = '';
    }
    for (const item of items) {
      if (typeof item.str !== 'string') continue;
      if (item.fontName !== previous || !boldFonts.has(item.fontName)) flush();
      if (boldFonts.has(item.fontName)) run += item.str;
      previous = item.fontName;
      line += item.str;
      text += item.str;
      if (item.hasEOL) { text += ' '; flush(); endLine(); }
    }
    flush(); endLine();
    return {text: clean(text), terms: [...terms], headings};
  }

  function makeSections(pages, outline) {
    let groups = outline.filter(g => g.page >= 1 && g.page <= pages.length).sort((a,b) => a.page-b.page);
    if (!groups.length) {
      groups = pages.flatMap((p,i) => {
        const header = p.headings.find(s => /^(chapter|unit|reading|part)\s+[\dIVX]+\b/i.test(s));
        return header ? [{title:header, page:i+1, children:[]}] : [];
      }).filter((g,i,all) => !i || all[i-1].title !== g.title);
    }
    if (!groups.length) {
      for (let n = 1; n <= pages.length; n += 10) groups.push({title:'Pages ' + n + '–' + Math.min(n+9,pages.length),page:n,children:[]});
    }
    if (groups[0].page > 1) groups.unshift({title:'Opening pages',page:1,children:[]});
    return groups.map((group,i) => {
      const last = Math.max(group.page, (groups[i+1]?.page ?? pages.length+1)-1);
      const starts = group.children.filter(c => c.page >= group.page && c.page <= last).sort((a,b) => a.page-b.page);
      if (!starts.length || starts[0].page > group.page) starts.unshift({title:group.title,page:group.page});
      return {title:group.title, page:group.page, end:last, sections:starts.map((s,j) => ({
        id:'section-' + i + '-' + j, name:s.title, page:s.page, end:Math.max(s.page,(starts[j+1]?.page ?? last+1)-1)
      }))};
    });
  }

  function excerpt(text, term, max=260, position=term ? text.toLowerCase().indexOf(term.toLowerCase()) : 0) {
    let start = Math.max(0,position-55);
    if (start > 0 && text[start-1] !== ' ') start = text.indexOf(' ', start) + 1 || start;
    return (start ? '…' : '') + text.slice(start,start+max).trim() + (start+max < text.length ? '…' : '');
  }

  function search(pages, query, explanationsFirst) {
    const term=query.trim().toLowerCase();
    if (!term) return [];
    const results=[];
    for (const [i,page] of pages.entries()) {
      const lower=page.text.toLowerCase(), first=lower.indexOf(term);
      if (first<0) continue;
      let position=first, rank=page.terms.includes(term)?1:2;
      for (let at=first; at>=0; at=lower.indexOf(term,at+term.length)) {
        if (/^\s+(?:(?:is|are)\s+(?:defined as|the|a|an)\b|refers? to\b|means\b)/.test(lower.slice(at+term.length,at+term.length+40))) {
          rank=0; position=at; break;
        }
      }
      results.push({page:i+1,rank,position});
    }
    return explanationsFirst ? results.sort((a,b)=>a.rank-b.rank || a.page-b.page) : results;
  }

  function mapConnections(pages, groups) {
    const vocabulary = new Set(pages.flatMap(p => p.terms));
    for (const g of groups) {
      for (const s of g.sections) {
        const title = s.name.replace(/^(?:chapter|module|reading|part|unit)\s+[\d.IVX]+\s*[:–-]?\s*/i,'');
        const term = usableTerm(title);
        if (term && !/^pages? \d|^opening pages$/i.test(term)) vocabulary.add(term.toLowerCase());
      }
    }
    if (!vocabulary.size) return [];
    const escape = t => t.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&');
    const words = [...vocabulary].sort((a,b) => b.length-a.length);
    const patterns = [];
    for (let i=0; i<words.length; i+=400) {
      patterns.push(new RegExp('(?<![\\p{L}\\p{N}])(?:'+words.slice(i,i+400).map(escape).join('|')+')(?![\\p{L}\\p{N}])','giu'));
    }
    const locations = new Map();
    for (const [gi,group] of groups.entries()) {
      for (const section of group.sections) {
        if (/^(?:index|contents|formulas|appendices|topic quiz|learning outcome statements)\b/i.test(group.title) ||
            /^(?:answer key|key concepts|topic quiz)\b/i.test(section.name)) continue;
        const found = new Set();
        for (let n=section.page; n<=section.end; n++) {
          for (const pattern of patterns) {
            for (const match of pages[n-1].text.matchAll(pattern)) {
              const term=match[0].toLowerCase();
              if (found.has(term)) continue;
              found.add(term);
              if (!locations.has(term)) locations.set(term,[]);
              locations.get(term).push({id:section.id,group:gi,page:n});
            }
          }
        }
      }
    }
    const pairs = new Map();
    for (const [term,places] of locations) {
      if (places.length < 2 || places.length > 30) continue;
      for (let a=0; a<places.length; a++) for (let b=a+1; b<places.length; b++) {
        const first=places[a], second=places[b];
        if (first.group === second.group || first.page === second.page) continue;
        const key=first.id+'|'+second.id;
        const score=(1+Math.min(term.length,30)/18)/places.length;
        if (!pairs.has(key)) pairs.set(key,{first,second,term,best:score,score:0});
        const pair=pairs.get(key);
        pair.score+=score;
        if (score > pair.best) { pair.term=term; pair.best=score; pair.first=first; pair.second=second; }
      }
    }
    const counts=new Map(), links=[];
    for (const pair of [...pairs.values()].sort((a,b)=>b.score-a.score)) {
      const {first,second,term}=pair;
      if ((counts.get(first.id)||0)>=3 || (counts.get(second.id)||0)>=3) continue;
      counts.set(first.id,(counts.get(first.id)||0)+1);
      counts.set(second.id,(counts.get(second.id)||0)+1);
      links.push({from:first.id,to:second.id,label:'shares “'+term+'” with',term,
        fromPage:first.page,toPage:second.page,reason:'Both passages use “'+term+'”. Compare how they use it in context.'});
    }
    return links;
  }

  function catalog(index, curated) {
    const passages={...(curated?.passages || {})}, goals={...(curated?.goals || {})};
    for (const [i,g] of index.groups.entries()) {
      const ids=g.sections.map(s=>s.id);
      const starts={begin:{label:'Start at the beginning',offset:0}};
      for (const [j,s] of g.sections.entries()) {
        if (j) starts['at-'+j]={label:'Start at '+s.name,offset:j};
        const first=index.pages[s.page-1];
        const heading=s.name.match(/^(?:module|reading|chapter)\s+\d+(?:\.\d+)?\b/i)?.[0] || s.name;
        const at=first.text.toLowerCase().indexOf(heading.toLowerCase());
        const terms=new Set(), last=Math.min(s.end,s.page+2);
        for (let n=s.page;n<=last;n++) for (const term of index.pages[n-1].terms) terms.add(term);
        passages[s.id]={...s,source:true,reading:g.title,terms:[...terms].slice(0,8),task:excerpt(first.text.slice(Math.max(at,0)),'',330) || 'This page has no extractable text. Open the PDF to read it.',
          why:'This section belongs to '+g.title+' and begins on PDF page '+s.page+'.',requires:[]};
      }
      goals['group-'+i]={name:g.title,target:ids[0],sections:ids,starts};
    }
    return {passages,goals,connections:[...(curated?.connections || []),...index.links]};
  }
  return {version,pageRecord,makeSections,excerpt,search,mapConnections,catalog};
})();
if (typeof module !== 'undefined') module.exports = BookIndex;

'use strict';

const BookIndex = (() => {
  const version = 6;
  const sentences = new Intl.Segmenter(undefined, {granularity:'sentence'});
  const clean = text => text.replace(/\s+/g, ' ').trim();
  const generic = /^(?:learning outcome|los\b|module\b|chapter\b|reading\b|figure\b|table\b|answer\b|example\b|professor|question\b|key concept|contents\b|solution\b|appendix\b|note\b)/i;

  function usableTerm(raw) {
    const t = clean(raw).replace(/\s+\([^)]*\)\s*$/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (t.length < 3 || t.length > 64 || t.split(' ').length > 7 || !/\p{L}{2}/u.test(t)) return '';
    if (generic.test(t) || /[!?:=;,]/.test(t) || /\b(?:and|or|by|for|the|in|is|of|at|to)$/i.test(t) || (t.length > 9 && t.toUpperCase() === t)) return '';
    return t;
  }

  // PDF text items carry glyph positions, but a drawn fraction bar is not a
  // character. Keep a source pointer for a stacked RHS with a printed number.
  function stackedRightHandSide(items, labelIndex) {
    const label = items[labelIndex];
    const h = label.height, [,,,,labelX,labelY] = label.transform;
    const upper = [], lower = [], baseline = [];
    let leftEdge = Infinity, rightEdge = -Infinity;
    for (let i = labelIndex - 1; i >= 0; i--) {
      const item = items[i];
      if (typeof item.str !== 'string') return;
      if (!item.str.trim()) continue;
      const [a,b,c,,x,y] = item.transform || [];
      const right = x + item.width;
      if (!(a > 0 && b === 0 && c === 0 && right <= labelX && Math.abs(y-labelY) < h)) return;
      const equal = item.str.lastIndexOf('=');
      if (equal >= 0) {
        // The label and equality sign share a baseline. Both halves of the
        // stack must be to the right of the sign and overlap horizontally.
        const suffix = item.str.slice(equal+1);
        if (Math.abs(y-labelY) > h*.25 || labelX-rightEdge > h*8 || leftEdge-right > h*2 ||
            /[\p{L}\p{N}]{3,}/u.test(suffix)) return;
        if (/[\p{L}\p{N}]/u.test(suffix)) baseline.push({left:x,right});
        // A superscript and subscript can overlap each other beside a base.
        // Require two substantial operands with clear space at their midline.
        const operand = run => run.left >= right && run.height >= item.height*.8;
        const denominators = lower.filter(operand);
        if (upper.filter(operand).some(top => denominators.some(bottom => {
          const start = Math.max(top.left,bottom.left), end = Math.min(top.right,bottom.right);
          return start < end && !baseline.some(run => run.right > start-h*.35 && run.left < end+h*.35);
        }))) return i;
        return;
      }
      // Do not take a sentence or a different column into the equation.
      if (/[\p{L}]{4,}/u.test(item.str) || (rightEdge !== -Infinity && rightEdge-right > h*8)) return;
      leftEdge = Math.min(leftEdge,x);
      rightEdge = Math.max(rightEdge,right);
      const run = {left:x,right,height:item.height};
      if (y > labelY+h*.3) upper.push(run);
      else if (y < labelY-h*.3) lower.push(run);
      else baseline.push(run);
    }
  }

  function pageText(items) {
    const parts = [];
    let start = 0;
    function appendOriginal(end) {
      for (; start < end; start++) {
        const item = items[start];
        if (typeof item.str === 'string') parts.push(item.str + (item.hasEOL ? ' ' : ''));
      }
    }
    for (const [i,label] of items.entries()) {
      if (typeof label.str !== 'string') continue;
      const number = label.str.trim();
      if (!/^\(\d+(?:[.-]\d+)*[a-z]?\)$/i.test(number) || !label.hasEOL || !(label.height > 0) || !label.transform ||
          label.transform[0] <= 0 || label.transform[1] !== 0 || label.transform[2] !== 0) continue;
      const first = stackedRightHandSide(items,i);
      if (first === undefined || first < start) continue;
      appendOriginal(first);
      const lhs = items[first].str.slice(0,items[first].str.lastIndexOf('=')).trimEnd();
      parts.push(lhs + ' [see Eq. ' + number + ' in the original] ');
      start = i+1;
    }
    appendOriginal(items.length);
    return clean(parts.join(''));
  }

  function pageRecord(items, boldFonts) {
    let run = '', previous = '', line = '';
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
      if (item.hasEOL) { flush(); endLine(); }
    }
    flush(); endLine();
    return {text:pageText(items), terms: [...terms], headings};
  }

  function makeSections(pages, outline) {
    const lastPageBefore = next => {
      if (!next) return pages.length;
      const heading = headingSpan(pages[next.page-1],{name:next.title});
      return next.page - (heading?.start > 0 ? 0 : 1);
    };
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
      const childLimit = Math.max(group.page, (groups[i+1]?.page ?? pages.length+1)-1);
      const last = Math.max(group.page,lastPageBefore(groups[i+1]));
      const starts = group.children.filter(c => c.page >= group.page && c.page <= childLimit).sort((a,b) => a.page-b.page);
      if (!starts.length || starts[0].page > group.page) starts.unshift({title:group.title,page:group.page});
      return {title:group.title, page:group.page, end:last, sections:starts.map((s,j) => ({
        id:'section-' + i + '-' + j, name:s.title, page:s.page,
        end:Math.max(s.page,starts[j+1] ? lastPageBefore(starts[j+1]) : last)
      }))};
    });
  }

  function literalPattern(term) {
    return new RegExp(term.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&'),'giu');
  }

  function excerpt(text, term, max=260, position=term ? literalPattern(term).exec(text)?.index ?? -1 : 0) {
    let start = Math.max(0,position-55);
    if (start > 0 && text[start-1] !== ' ') start = text.indexOf(' ', start) + 1 || start;
    return (start ? '…' : '') + text.slice(start,start+max).trim() + (start+max < text.length ? '…' : '');
  }

  function search(pages, query, explanationsFirst) {
    const term=clean(query), lowerTerm=term.toLowerCase();
    if (!term) return [];
    const pattern=literalPattern(term);
    const results=[];
    for (const [i,page] of pages.entries()) {
      const matches=page.text.matchAll(pattern), first=matches.next().value;
      if (!first) continue;
      let position=first.index, rank=page.terms.includes(lowerTerm)?1:2;
      const headings=page.headings.filter(heading => clean(heading).toLowerCase()===lowerTerm ||
        /^(?:chapter|module|reading|part|unit)\s+[\dIVX]+\b/i.test(heading))
        .map(name=>headingSpan(page,{name})).filter(Boolean);
      for (let match=first; match; match=matches.next().value) {
        const start=headings.reduce((latest,heading)=>heading.end<=match.index ? Math.max(latest,heading.end) : latest,0);
        if (definitionAt(page.text.slice(start),match.index-start,match[0].length)) {
          rank=0; position=match.index; break;
        }
      }
      results.push({page:i+1,rank,position});
    }
    return explanationsFirst ? results.sort((a,b)=>a.rank-b.rank || a.page-b.page) : results;
  }

  function termPatterns(pages, groups) {
    const vocabulary = new Set(pages.flatMap(p => p.terms));
    const entries = sectionEntries(groups);
    for (const [i,page] of pages.entries()) {
      for (const {section,group,bodyStart,end} of passageRanges(page,i+1,entries)) {
        if (referenceSection.test(group.title) || referenceSection.test(section.name)) continue;
        for (const {segment} of sentences.segment(page.text.slice(bodyStart,end))) {
          const term = definedSubject(segment);
          if (term) vocabulary.add(term.toLowerCase());
        }
      }
    }
    for (const g of groups) {
      for (const s of g.sections) {
        const title = s.name.replace(/^(?:chapter|module|reading|part|unit)\s+[\d.IVX]+\s*[:–-]?\s*/i,'');
        const term = usableTerm(title);
        if (term && !/^pages? \d|^opening pages$/i.test(term)) vocabulary.add(term.toLowerCase());
      }
    }
    const escape = t => t.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&');
    const words = [...vocabulary].sort((a,b) => b.length-a.length);
    const patterns = [];
    for (let i=0; i<words.length; i+=400) {
      patterns.push(new RegExp('(?<![\\p{L}\\p{N}])(?:'+words.slice(i,i+400).map(escape).join('|')+')(?![\\p{L}\\p{N}])','giu'));
    }
    return patterns;
  }

  function mapConnections(pages, groups) {
    const locations = new Map(), seen = new Map();
    for (const {section,group,groupIndex,page,occurrences} of passageSources(pages,groups)) {
      if (/^(?:index|contents|formulas|appendices|topic quiz|learning outcome statements)\b/i.test(group.title) ||
          /^(?:answer key|key concepts|topic quiz)\b/i.test(section.name)) continue;
      if (!seen.has(section.id)) seen.set(section.id,new Set());
      const found = seen.get(section.id);
      for (const {term,position} of occurrences) {
        if (found.has(term)) continue;
        found.add(term);
        if (!locations.has(term)) locations.set(term,[]);
        locations.get(term).push({id:section.id,group:groupIndex,page,position});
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
        fromPage:first.page,fromPosition:first.position,toPage:second.page,toPosition:second.position,
        reason:'Both passages use “'+term+'”. Compare how they use it in context.'});
    }
    return links;
  }

  const explanationCache = new WeakMap();
  const referenceSection = /^(?:index|(?:table of )?contents|answer(?:s| key)?|solutions?|topic quiz|practice (?:questions|problems)|learning outcome statements|references|bibliography)\b/i;
  function definedSubject(sentence) {
    const match = sentence.match(/^([\s•▪◦]*(?:(?:the|an?)\s+)?)([\p{L}][\p{L}\p{N}’' -]{0,63}?)\s+(?:is|are|refers?|means)\b/iu);
    if (!match) return '';
    const [,prefix,term] = match;
    if (term.split(/\s+/).length > 5 || /^(?:it|this|these|they|there|which|what|we|you|here|that|those|if|when|whether|explain|suppose)\b/i.test(term)) return '';
    if (/^(?:examples?|questions?|answers?)$/i.test(term)) return '';
    if (/^\s*the\s+$/i.test(prefix) && /^(?:difference|result|reason|point)$/i.test(term) &&
        /^\s+(?:is|are)\s+(?:the|an?)\s/i.test(sentence.slice(prefix.length+term.length))) return '';
    return definitionAt(sentence,prefix.length,term.length) ? term : '';
  }
  function definitionAt(text, position, termLength, includeLocalExplanation=false) {
    const after = text.slice(position + termLength);
    const definition = /^\s+(?:(?:is|are)\s+(?:defined\s+as|the|an?)\s+|refers?\s+to\s+|means\s+)(?!not\b|never\b|no\b)\S/iu.test(after);
    const localExplanation = includeLocalExplanation && /^\s+measures\s+[^.!?;\n]+\s+and\s+(?:is|are)\s+(?:the|an?)\s+\S/iu.test(after);
    if (!definition && !localExplanation) return false;
    // The whole term must be the subject, not the tail of "expected value" or a question.
    const before = text.slice(0,position).split(/[.!?;\n]/).at(-1);
    if (!/^[\s•▪◦]*(?:(?:the|an?)\s+)?["“']?$/iu.test(before)) return false;
    const sentence = after.match(/^[^.!?;\n]*[.!?;\n]?/)[0];
    return !/\?|\b(?:false|incorrect|wrong|untrue|disputed)\b|\bnot\s+(?:true|correct)\b/iu.test(sentence);
  }

  function termOccurrences(text, patterns) {
    const matches = patterns.flatMap(pattern => [...text.matchAll(pattern)])
      .sort((a,b) => a.index-b.index || b[0].length-a[0].length);
    let end = 0;
    return matches.filter(match => {
      if (match.index < end) return false;
      end = match.index + match[0].length;
      return true;
    }).map(match => ({term:match[0].toLowerCase(), position:match.index, length:match[0].length}));
  }

  function genericQuantityUse(page, {term,position,length}) {
    if (/\s/.test(term) || page.terms.includes(term)) return false;
    // An ordinary quantity phrase alone is weak evidence of the term's technical sense.
    return /\b(?:a|an)\s+$/iu.test(page.text.slice(0,position)) &&
      /^\s+of\b/iu.test(page.text.slice(position+length));
  }

  function headingSpan(page, section) {
    const title = clean(section.name), escaped = title.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&');
    const matches = [...page.text.matchAll(new RegExp('(?<![\\p{L}\\p{N}])'+escaped+'(?![\\p{L}\\p{N}])','giu'))];
    const declared = page.headings.some(heading => clean(heading).toLowerCase() === title.toLowerCase());
    const spans = matches.flatMap(match => {
      const before = page.text.slice(0,match.index), after = page.text.slice(match.index+match[0].length);
      const boundary = /(?:^|[.!?]\s+)\s*$/.test(before);
      const numbered = before.match(/(?:^|\s)((?:\d+(?:\.\d+)*|(?:chapter|module|reading|part|unit)\s+[\d.IVX]+)\s*)$/i);
      const numberedTitle = /^(?:(?:chapter|module|reading|part|unit)\s+)?\d+(?:\.\d+)*\b/i.test(title);
      if (!(declared && (matches.length === 1 || match.index === 0)) && !numbered &&
          !(boundary && (numberedTitle || /^\s*[:–—-]/.test(after)))) return [];
      const end = match.index+match[0].length+after.match(/^\s*[:–—-]?\s*/)[0].length;
      return [{start:match.index-(numbered?.[1].length || 0),end}];
    });
    return spans.length === 1 ? spans[0] : null;
  }

  function passageRanges(page, number, entries) {
    const owners = entries.filter(({section}) => section.page<=number && section.end>=number);
    const boundaries = owners.map(entry => ({...entry, heading:entry.section.page===number
      ? headingSpan(page,entry.section) : {start:0,end:0}}));
    // Page-only bookmarks cannot establish ownership when their heading boundaries are missing.
    if (owners.length > 1 && boundaries.some((entry,i) => !entry.heading ||
        (i && entry.heading.start <= boundaries[i-1].heading.start))) return [];
    return boundaries.map((entry,i) => {
      const next = boundaries[i+1];
      let end = next?.heading.start ?? page.text.length;
      if (next && next.group !== entry.group && next.group.page === number) {
        const chapter = headingSpan(page,{name:next.group.title});
        if (chapter) end = Math.min(end,chapter.start);
      }
      return {...entry, start:entry.heading?.start || 0, bodyStart:entry.heading?.end || 0, end};
    });
  }

  function sectionEntries(groups) {
    return groups.flatMap((group,groupIndex) => group.sections.map(section => ({section,group,groupIndex})));
  }

  function chapterSummary(index, group, curated) {
    const reading = group.title.match(/^Reading (\d+)\b/i)?.[1];
    if (reading && curated?.[reading]) return curated[reading];
    if (/^(?:opening pages|contents|learning outcome|topic quiz|formulas|appendices|index)\b/i.test(group.title)) return '';
    const topics = [...new Set(group.sections.filter(section => section.name !== group.title)
      .map(section => clean(section.name.replace(/^(?:module|chapter|reading|unit)\s+[\d.IVX]+\s*[:–—-]?\s*/i,'')))
      .filter(topic => topic && !generic.test(topic)))].slice(0,3);
    if (topics.length) return 'This chapter covers ' + new Intl.ListFormat('en').format(topics) + '.';
    const entries = sectionEntries(index.groups);
    for (let n=group.page; n<=Math.min(group.end,group.page+2); n++) {
      const page = index.pages[n-1];
      for (const range of passageRanges(page,n,entries)) {
        if (range.group !== group) continue;
        for (const {segment} of sentences.segment(page.text.slice(range.bodyStart,range.end))) {
          const line = clean(segment);
          if (line.length >= 15 && line.length <= 240 && /[.!?。！？]$/.test(line) && !generic.test(line)) return line;
        }
      }
    }
    return '';
  }

  function chapterExcerpts(index, group) {
    const entries = sectionEntries(index.groups);
    const pages = [];
    for (let page = group.page; page <= group.end; page++) {
      const record = index.pages[page-1];
      const shared = index.groups.some(other => other !== group && other.page <= page && other.end >= page);
      const ranges = shared ? passageRanges(record,page,entries).filter(range => range.group === group) :
        [{start:0, end:record.text.length}];
      for (const {start,end} of ranges) {
        const text = record.text.slice(start,end).trim();
        if (text) pages.push({page,text});
      }
    }
    return pages;
  }

  function sectionAt(index, page, position) {
    const record = index.pages[page-1];
    if (!record || !Number.isInteger(page) || !Number.isInteger(position) || position < 0 || position >= record.text.length) return null;
    return passageRanges(record,page,sectionEntries(index.groups))
      .find(({start,end}) => position >= start && position < end)?.section || null;
  }

  function* passageSources(pages, groups, sectionPageLimit=Infinity) {
    const patterns = termPatterns(pages,groups);
    const entries = sectionEntries(groups);
    for (const [i,record] of pages.entries()) {
      const page = i+1, ranges = passageRanges(record,page,entries)
        .filter(({section}) => page-section.page < sectionPageLimit);
      if (!ranges.length) continue;
      const occurrences = termOccurrences(record.text,patterns);
      for (const range of ranges) {
        yield {...range, record, page, occurrences:occurrences.filter(({position,length}) =>
          position >= range.start && position+length <= range.end)};
      }
    }
  }

  function explanationEvidence(index) {
    const sections = new Map(), definitions = new Map();
    for (const {section,group,page,record,bodyStart,end,occurrences} of passageSources(index.pages,index.groups)) {
      if (referenceSection.test(group.title) || referenceSection.test(section.name)) continue;
      if (!sections.has(section.id)) sections.set(section.id,{section,uses:new Map()});
      const {uses} = sections.get(section.id), text = record.text.slice(bodyStart,end);
      for (const occurrence of occurrences) {
        const {term,position,length} = occurrence;
        if (position < bodyStart || genericQuantityUse(record,occurrence)) continue;
        if (!uses.has(term)) uses.set(term, {page, position, defined:false, explained:false});
        const use = uses.get(term);
        const definition = definitionAt(text,position-bodyStart,length);
        if (definition || definitionAt(text,position-bodyStart,length,true)) use.explained = true;
        if (use.defined || !definition) continue;
        use.defined = true;
        if (!definitions.has(term)) definitions.set(term, []);
        definitions.get(term).push({id:section.id,page,position});
      }
    }
    return {sections, definitions, suggestions:new Map()};
  }

  function evidenceFor(index) {
    if (!explanationCache.has(index)) explanationCache.set(index, explanationEvidence(index));
    return explanationCache.get(index);
  }

  function vocabulary(index) {
    const {sections,definitions} = evidenceFor(index);
    const terms = new Map();
    for (const [id,{uses}] of sections) {
      for (const [term,{page,position}] of uses) {
        if (!terms.has(term)) terms.set(term,{term,definition:definitions.get(term)?.[0],uses:[]});
        terms.get(term).uses.push({id,page,position});
      }
    }

    function related(term) {
      const uses = terms.get(term)?.uses || [];
      const matches = new Map();
      for (const use of uses) {
        for (const [neighbor,where] of sections.get(use.id).uses) {
          if (neighbor === term) continue;
          if (!matches.has(neighbor)) matches.set(neighbor,{term:neighbor,count:0,samePage:false});
          const match=matches.get(neighbor);
          match.count++;
          if (!match.from || (!match.samePage && use.page === where.page)) {
            match.from=use;
            match.to={id:use.id,page:where.page,position:where.position};
            match.samePage=use.page === where.page;
          }
        }
      }
      return [...matches.values()].map(match => ({...match,
        score:match.count/(uses.length+terms.get(match.term).uses.length-match.count)}))
        .sort((a,b)=>b.score-a.score || Number(b.samePage)-Number(a.samePage) || a.term.localeCompare(b.term));
    }

    return {terms,related};
  }

  function suggestExplanations(index, sectionId) {
    const {sections, definitions, suggestions} = evidenceFor(index);
    if (!sections.has(sectionId)) return [];
    if (suggestions.has(sectionId)) return suggestions.get(sectionId);
    const {section, uses} = sections.get(sectionId), candidates = [];
    for (const [term, use] of uses) {
      if (use.explained) continue;
      const elsewhere = (definitions.get(term) || [])
        .filter(d => d.id !== section.id)
        .sort((a,b) => Math.abs(a.page-use.page)-Math.abs(b.page-use.page) || a.page-b.page || a.position-b.position);
      const definition = elsewhere[0];
      if (!definition) continue;
      candidates.push({term, fromPage:use.page, fromPosition:use.position,
        toPage:definition.page, toPosition:definition.position, to:definition.id,
        reason:'This section uses “'+term+'” on PDF page '+use.page+'. PDF page '+definition.page+
          ' uses definition wording for the same term and may help explain it.'});
    }
    const emphasized = candidate => index.pages[candidate.fromPage-1].terms.includes(candidate.term) ||
      index.pages[candidate.toPage-1].terms.includes(candidate.term);
    candidates.sort((a,b) => Number(emphasized(b))-Number(emphasized(a)) ||
      a.fromPage-b.fromPage || a.fromPosition-b.fromPosition || a.term.localeCompare(b.term));
    const result = candidates.slice(0,3);
    suggestions.set(sectionId, result);
    return result;
  }

  function catalog(index, curated) {
    const passages={...(curated?.passages || {})}, goals={...(curated?.goals || {})};
    const previews = new Map();
    for (const {section,page,record,start,end,occurrences} of passageSources(index.pages,index.groups,3)) {
      if (!previews.has(section.id)) previews.set(section.id,{task:'',terms:new Set()});
      const preview = previews.get(section.id);
      if (page === section.page) preview.task=excerpt(record.text.slice(start,end),'',330);
      const present = new Set(occurrences.map(({term})=>term));
      for (const term of record.terms) if (present.has(term)) preview.terms.add(term);
    }
    for (const [i,g] of index.groups.entries()) {
      const ids=g.sections.map(s=>s.id);
      const starts={begin:{label:'Start at the beginning',offset:0}};
      for (const [j,s] of g.sections.entries()) {
        if (j) starts['at-'+j]={label:'Start at '+s.name,offset:j};
        const preview=previews.get(s.id);
        passages[s.id]={...s,source:true,reading:g.title,terms:[...(preview?.terms || [])].slice(0,8),task:preview?.task || 'Open the PDF to read this section.',
          why:'This section belongs to '+g.title+' and begins on PDF page '+s.page+'.',requires:[]};
      }
      goals['group-'+i]={name:g.title,target:ids[0],sections:ids,starts};
    }
    return {passages,goals,connections:[...(curated?.connections || []),...index.links]};
  }
  return {version,pageRecord,makeSections,chapterSummary,chapterExcerpts,excerpt,search,definedSubject,sectionAt,mapConnections,vocabulary,suggestExplanations,catalog};
})();
if (typeof module !== 'undefined') module.exports = BookIndex;

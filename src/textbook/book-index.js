'use strict';

const BookIndex = (() => {
  const fieldProfiles = typeof module!=='undefined' && module.exports ? require('./field-profiles.js') : FieldProfiles;
  const version = 7;
  const sentences = new Intl.Segmenter(undefined, {granularity:'sentence'});
  const clean = text => text.replace(/\s+/g, ' ').trim();
  const generic = /^(?:learning outcome|los\b|module\b|chapter\b|reading\b|figure\b|table\b|answer\b|example\b|professor|question\b|key concept|contents\b|solution\b|appendix\b|note\b)/i;
  const chapterHeading=/^(chapter|unit|reading|part)\s+(?:\d+|[IVXLCDM]+)\b/i;
  const isSectionHeading=title=>!/[.!?]$|\bcheck your understanding\b/i.test(title) &&
    (/^(?:module|section)\s+[\d.IVX]+\b/i.test(title) || /^\d+(?:\.\d+)+(?:\s*[|:–—-]\s*|\s+)\p{Lu}/u.test(title));
  const contentsHeading=/^(?:(?:table of )?contents|chapter outline)$/i;
  const isReferenceLabel=text=>/^(?:equations?(?:\s+\d+(?:\.\d+)*)?|strategy|calculating|(?:the )?following|above|below)$|^(?:because|although|since)\s+(?:the|a|an|we)\b/i.test(text);

  function usableTerm(raw) {
    const t = clean(raw).replace(/\s+\([^)]*\)\s*$/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (t.length < 3 || t.length > 64 || t.split(' ').length > 7 || !/\p{L}{2}/u.test(t)) return '';
    if (isReferenceLabel(t)) return '';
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
    let run = '', previous = '', line = '', lineSize = 0;
    const terms = new Set(), headings = [], lines = [];
    function flush() {
      const term = usableTerm(run);
      if (term) terms.add(term.toLowerCase());
      run = '';
    }
    function endLine() {
      const candidate = clean(line);
      if (candidate.length>3 && candidate.length<125 && (headings.length<7 || chapterHeading.test(candidate) || isSectionHeading(candidate))) {
        headings.push(candidate);
      }
      if (candidate) lines.push({title:candidate,size:lineSize});
      lineSize = 0;
      line = '';
    }
    for (const item of items) {
      if (typeof item.str !== 'string') continue;
      if (item.fontName !== previous || !boldFonts.has(item.fontName)) flush();
      if (boldFonts.has(item.fontName)) run += item.str;
      previous = item.fontName;
      line += item.str;
      if (item.str.trim()) lineSize=Math.max(lineSize,item.height || 0);
      if (item.hasEOL) { flush(); endLine(); }
    }
    flush(); endLine();
    const sizes=lines.map(line=>line.size).sort((a,b)=>a-b);
    const bodySize=sizes[Math.floor((sizes.length-1)/2)];
    const headline=lines.slice(0,3).find(({title,size})=>size>bodySize*1.2 && title.length>=4 &&
      title.length<=100 && /^\p{L}[\p{L}\p{N}\s’'–—,:-]*$/u.test(title) && !/[.!?;]$/.test(title));
    const contents=lines.some(line=>contentsHeading.test(line.title));
    return {text:pageText(items),terms:[...terms],headings,headline:headline?.title,
      ...(contents ? {contents:lines.map(line=>line.title)} : {})};
  }

  function contentsOutline(pages, pageLabels) {
    const standard = title => clean(title).toLowerCase().replace(/\p{P}+/gu,' ').replace(/\s+/g,' ').trim();
    const destinations=new Map();
    for (const [index,page] of pages.entries()) {
      if (!page || page.contents) continue;
      for (const heading of new Set(page.headings.map(standard))) {
        if (!destinations.has(heading)) destinations.set(heading,[]);
        destinations.get(heading).push(index+1);
      }
    }
    const candidates=[];
    for (const [index,page] of pages.entries()) {
      for (const line of page?.contents || []) {
        const match=line.match(/^(.+?)\s*(?:[.…]{2,}|\s)\s*(\d{1,5})\s*$/u);
        if (!match || !/\p{L}/u.test(match[1])) continue;
        const title=clean(match[1]), printed=Number(match[2]);
        const matches=(destinations.get(standard(title)) || []).filter(page=>page>index+1);
        if (!matches.length) continue;
        const labeled=matches.find(n=>pageLabels?.[n-1]===match[2]);
        if (labeled || matches.length===1) candidates.push({title,printed,page:labeled || matches[0],labeled});
      }
    }
    const offsets=new Map();
    for (const {page,printed} of candidates) offsets.set(page-printed,(offsets.get(page-printed)||0)+1);
    const roots=[], stack=[];
    for (const {title,page,printed,labeled} of candidates) {
      if (!labeled && page!==printed && offsets.get(page-printed)<2) continue;
      const numeric=title.match(/^(?:(?:chapter|unit|section|module)\s+)?(\d+(?:\.\d+)*)\b/i)?.[1];
      const depth=/^part\s+/i.test(title)?0:numeric?.split('.').length || 1;
      while (stack.length && stack.at(-1).depth>=depth) stack.pop();
      const node={title,page,depth,children:[]};
      (stack.at(-1)?.children || roots).push(node);
      stack.push(node);
    }
    return roots;
  }

  function headingOutline(pages) {
    const groups=[], occurrences=new Map();
    for (const page of pages) if (page?.headline) occurrences.set(page.headline,(occurrences.get(page.headline) || 0)+1);
    const runningTitles=new Map();
    const headingKey=title=>title.replace(/\s+\d+$/,'').toLowerCase();
    for (const page of pages) {
      for (const title of new Set((page?.headings || []).filter(title=>chapterHeading.test(title) && /\s+\d+$/.test(title)).map(headingKey))) {
        runningTitles.set(title,(runningTitles.get(title) || 0)+1);
      }
    }
    const hasChapter=title=>chapterHeading.test(title) && !(runningTitles.get(headingKey(title))>1 && /\s+\d+$/.test(title));
    const numbered=pages.some(page=>page && !page.contents && page.headings.some(title=>
      (hasChapter(title) || isSectionHeading(title)) && !/\.{2,}\s*\d+\s*$/.test(title)));
    const stack=[];
    for (const [i,page] of pages.entries()) {
      if (!page || page.contents || page.headings.some(line=>contentsHeading.test(line))) continue;
      for (const title of page.headings) {
        if (/\.{2,}\s*\d+\s*$/.test(title)) continue;
        const numberedChapter=hasChapter(title) && chapterHeading.exec(title);
        const numberedSection=isSectionHeading(title);
        const prominent=!numbered && title===page.headline && occurrences.get(title)===1;
        if (!numberedChapter && !numberedSection && !prominent) continue;
        const depth=numberedChapter ? (/^part$/i.test(numberedChapter[1]) ? 0 : 1) :
          numberedSection ? (title.match(/^\d+(?:\.\d+)+/)?.[0].split('.').length || 2) : 1;
        while (stack.length && stack.at(-1).depth>=depth && stack.at(-1).title!==title) stack.pop();
        if (stack.at(-1)?.title===title) continue;
        const entry={title,page:i+1,children:[],depth};
        (stack.at(-1)?.children || groups).push(entry);
        stack.push(entry);
      }
    }
    return groups;
  }

  function makeSections(pages, outline, pageLabels) {
    const lastPageBefore = next => {
      if (!next) return pages.length;
      const page=pages[next.page-1];
      const heading = page && headingSpan(page,{name:next.title});
      return next.page - (heading?.start > 0 ? 0 : 1);
    };
    let source='bookmark';
    let groups=outline.filter(g=>g.page>=1 && g.page<=pages.length);
    if (!groups.length) {
      source='contents';
      groups=contentsOutline(pages,pageLabels);
    }
    if (!groups.length) {
      source='inferred';
      groups=headingOutline(pages);
    }
    groups=groups.map((group,order)=>({...group,order})).sort((a,b)=>a.page-b.page);
    if (!groups.length) {
      for (let n = 1; n <= pages.length; n += 10) groups.push({title:'Pages ' + n + '–' + Math.min(n+9,pages.length),page:n,children:[],pageRange:true});
    }
    if (groups[0].page > 1) groups.unshift({title:'Opening pages',page:1,children:[]});
    return groups.map((group,i) => {
      const last = Math.max(group.page,lastPageBefore(groups[i+1]));
      let authorOrder=0;
      function flatten(children,depth,parentOrder) {
        return (children || []).flatMap(c=>{
          const order=authorOrder++;
          return [{title:c.title,page:c.page,depth,order,parentOrder},...flatten(c.children,depth+1,order)];
        });
      }
      const next=groups[i+1];
      const starts=flatten(group.children,1).filter(c=>{
        if (c.page<group.page || c.page>last) return false;
        if (c.page!==next?.page || c.page===group.page) return true;
        const record=pages[c.page-1];
        const child=record && headingSpan(record,{name:c.title});
        const boundary=record && headingSpan(record,{name:next.title});
        return child && boundary && child.start<boundary.start;
      }).sort((a,b)=>a.page-b.page);
      if (!starts.length || starts[0].page>group.page) starts.unshift({title:group.title,page:group.page,depth:1,order:-1});
      return {title:group.title,page:group.page,end:last,order:group.order??-1,
        boundary:group.pageRange ? 'page-range' : source,sections:starts.map((s,j) => ({
        id:'section-' + i + '-' + j, name:s.title, page:s.page,depth:s.depth,order:s.order,parentOrder:s.parentOrder,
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

  function termPatterns(pages, groups, profile) {
    const vocabulary = new Set(pages.flatMap(p => p.terms));
    const taught = new Set();
    const targeted=fieldProfiles.conceptPattern(profile);
    const entries = sectionEntries(groups);
    for (const [i,page] of pages.entries()) {
      for (const {section,group,bodyStart,end} of passageRanges(page,i+1,entries)) {
        if (referenceSection.test(group.title) || referenceSection.test(section.name)) continue;
        for (const {segment} of sentences.segment(page.text.slice(bodyStart,end))) {
          if (targeted && !segment.trimEnd().endsWith('?')) {
            for (const [name] of segment.matchAll(targeted)) taught.add(name.toLowerCase());
          }
          const alias = namingEvidence(segment);
          if (alias) {
            taught.add(alias.term);
            taught.add(alias.alias);
          }
          const term = definitionSentence(segment,alias)?.term;
          if (term) taught.add(term.toLowerCase());
          const usage = usageMeaning(segment);
          if (usage) taught.add(usage.term.toLowerCase());
          for (const name of taskTerms(segment)) taught.add(name.toLowerCase());
        }
      }
    }
    for (const g of groups) {
      for (const s of g.sections) {
        const title = s.name.replace(/^(?:chapter|module|reading|part|unit)\s+[\d.IVX]+\s*[:–-]?\s*/i,'');
        const term = usableTerm(title);
        if (term && !/^pages? \d|^opening pages$/i.test(term)) taught.add(term.toLowerCase());
      }
    }
    const escape = t => t.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&');
    const words = completeTerms(vocabulary,taught).sort((a,b) => b.length-a.length);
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
  const reviewSection = /^(?:opening pages$|key concepts?|(?:(?:chapter|reading|module) )?summary|(?:module|chapter|reading) quiz(?:zes)?|worked solutions|(?:end[- ]of[- ](?:chapter|reading) )?(?:exercises|review (?:questions|exercises)|questions for review|conceptual questions|problem sets?|problems))\b/i;

  // A task's direct object often names a concept even when the author never sets it in bold.
  const actionVerbs = 'calculate|compute|estimate|determine|interpret|explain|describe|define|compare|apply|identify|evaluate';
  const instructionStart = new RegExp('^(?:'+actionVerbs+')\\b','i');
  const startsAction = new RegExp('^(?:'+actionVerbs+')\\s+','i');
  const nextAction = new RegExp('(?:,\\s*(?:and\\s+)?|\\s+and\\s+)(?=(?:'+actionVerbs+')\\b)','i');
  function taskTerms(sentence) {
    const terms = [];
    for (const part of sentence.split(/[:;]/)) {
      const instruction = part.trim().replace(/^(?:(?:you|(?:the )?(?:reader|student)s?) (?:should|will|must) be able to|(?:in this example,? )?we (?:can |will )?)\s*/i,'');
      if (!instructionStart.test(instruction)) continue;
      for (const clause of instruction.split(nextAction)) {
        if (!startsAction.test(clause)) continue;
        const object = clause.replace(startsAction,'').replace(/^(?:the|an?)\s+/i,'')
          .split(/[.!?()]|\s+(?:using|given|when|based on|assuming|of (?:this|these|those)|(?:with|from|for|to|in|under|by) (?:a|an|the|this|these|those))\b/i)[0].trim();
        // A comma list, an explicit comparison, or a repeated modifier identifies separate objects.
        const coordinated = object.includes(',') || /^compare\b/i.test(clause) ||
          /^(\S+)\s+.+?\s+and\s+\1\s+/i.test(object);
        const objects = coordinated ? object.split(/,\s*(?:and\s+)?|\s+and\s+/i) : [object];
        for (const item of objects) {
          const phrase = item.trim();
          if (/^(?:how|why|whether|what|which|that|this|each|both|your|its|it|an?|the|then|where|whereas|so|if|but)\b|\b(?:is|are|will|can|should|must)\b/i.test(phrase)) continue;
          if (!/^[\p{L}][\p{L}\p{N}’' -]*$/u.test(phrase)) continue;
          const term = usableTerm(phrase);
          if (term) terms.push(term);
        }
      }
    }
    return terms;
  }

  function completeTerms(emphasized, taught) {
    const fragments = new Set();
    const names = [...taught];
    for (const name of names) {
      const words = name.split(' ');
      for (let start=0; start<words.length; start++) {
        for (let end=start+1; end<=words.length; end++) {
          if (end-start < words.length) fragments.add(words.slice(start,end).join(' '));
        }
      }
    }
    return [...new Set([...emphasized].filter(name=>!fragments.has(name)).concat(names))];
  }

  const scopedSubject = /^(?:in|for) ([\p{L}][\p{L} ’'-]{1,38}),\s+/iu;
  const aliasTerm = '[\\p{L}][\\p{L}\\p{N}’\' -]{1,62}?';
  const namedAlias = new RegExp('^(?:the |an? )?('+aliasTerm+')(?:,?\\s+(?:also (?:called|known as)|abbreviated(?: as)?|(?:is|are) also (?:called|known as))\\s+)('+aliasTerm+')(?:,\\s*(.+)|[.!]?$)','iu');
  const shortAlias = new RegExp('^(?:(?:[Tt]he|[Aa]n?) )?('+aliasTerm+')\\s*\\(([A-Z][A-Z0-9-]{1,11})\\)(?:\\s+(.+)|[.!]?$)','u');
  function namingEvidence(sentence) {
    const text = sentence.trim();
    const scope = scopedSubject.exec(text);
    const subject = scope ? text.slice(scope[0].length) : text;
    const named = subject.match(namedAlias);
    const short = named ? null : subject.match(shortAlias);
    if (!named && !short) return null;
    const [,rawTerm,rawAlias,after] = named || short;
    const name = raw => /^[A-Z][A-Z0-9-]{1,11}$/u.test(raw) ? raw : usableTerm(raw);
    const term = name(rawTerm), alias = name(rawAlias);
    if (!term || !alias || /\b(?:not|never|incorrect|sometimes|in this)\b|^(?:it|this|they)\b/iu.test(rawTerm+' '+rawAlias)) return null;
    if (short) {
      const words = term.split(/[ -]+/u);
      const initialisms = [words,words.filter(word=>!/^(?:of|the|and|in|for)$/i.test(word))];
      if (!initialisms.some(parts=>parts.map(word=>word[0].toUpperCase()).join('')===rawAlias)) return null;
    }
    const normalized = term.toLowerCase(), alternate = alias.toLowerCase();
    if (normalized===alternate) return null;
    return {term:normalized,alias:alternate,aliasName:alias,definition:after ? term+' '+after : null,
      scope:scope?.[1].toLowerCase()};
  }

  function definitionSentence(sentence, alias = namingEvidence(sentence)) {
    const text = sentence.trim();
    const scope = scopedSubject.exec(text);
    if (alias && !alias.definition || /^.+?\s+is a prerequisite for\b/iu.test(text)) return null;
    const body = alias?.definition || (scope ? text.slice(scope[0].length) : text);
    const term = definedSubject(body);
    if (!term) return null;
    const description = body.slice(body.toLowerCase().indexOf(term.toLowerCase())+term.length)
      .replace(/^\s+(?:(?:is|are)\s+(?:defined\s+as\s+)?|refers?\s+to\s+|means\s+)/iu,'');
    return {term:term.toLowerCase(),description,scope:scope?.[1].toLowerCase(),
      offset:text.toLowerCase().indexOf(term.toLowerCase(),scope?.[0].length || 0)};
  }
  function definedSubject(sentence) {
    const match = sentence.match(/^([\s•▪◦]*(?:(?:the|an?)\s+)?)([\p{L}][\p{L}\p{N}’' -]{0,63}?)\s+(?:is|are|refers?|means)\b/iu);
    if (!match) return '';
    const [,prefix,term] = match;
    if (term.split(/\s+/).length > 5 || /^(?:it|this|these|they|there|which|what|we|you|here|that|those|if|when|whether|explain|suppose)\b/i.test(term)) return '';
    if (/\band\b/iu.test(term) && /^\s+are (?:the )?(?:two|three|four|five|\d+)\b/iu.test(sentence.slice(prefix.length+term.length))) return '';
    if (/^(?:examples?|questions?|answers?)$/i.test(term)) return '';
    if (/^\s*the\s+$/i.test(prefix) && /^(?:difference|result|reason|point)$/i.test(term) &&
        /^\s+(?:is|are)\s+(?:the|an?)\s/i.test(sentence.slice(prefix.length+term.length))) return '';
    return definitionAt(sentence,prefix.length,term.length) ? term : '';
  }

  function usageMeaning(sentence) {
    const match = sentence.trim().match(/^(?:(?:in this (?:example|chapter|experiment)),?\s+)?we use (?:the |an? )?([\p{L}][\p{L}\p{N}’' -]{1,63}?) to ((?:measure|represent|estimate|track|quantify) [^!?;]+?)\.?$/iu);
    if (!match || /\b(?:incorrect|wrong|mistake|not|never|but)\b/i.test(match[0])) return null;
    const term = usableTerm(match[1]);
    if (!term || /^(?:this|that|it|them|these|those|both)\b/i.test(term)) return null;
    return {term,interpretation:'Here, '+term+' is used to '+match[2]+'.'};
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

  const definitionStopWords = /^(?:a|an|and|are|as|at|by|for|from|in|is|it|its|of|on|or|that|the|to|when|where|which|with)$/;
  function definitionGroups(sources) {
    const groups = [];
    const words = value => new Set((value.toLowerCase().match(/\p{L}+/gu) || [])
      .filter(word=>!definitionStopWords.test(word)));
    function compatible(a,b) {
      if (a.scope && b.scope && a.scope===b.scope) return true;
      const left = words(a.description), right = words(b.description);
      const shared = [...left].filter(word=>right.has(word)).length;
      if (shared>=2 || shared===Math.min(left.size,right.size)) return true;
      if (a.scope && b.scope) return false;
      return a.groupIndex===b.groupIndex || Math.min(left.size,right.size)<3 || shared>0;
    }
    for (const source of sources) {
      const matching = groups.find(group=>group.every(previous=>compatible(previous,source)));
      if (matching) matching.push(source);
      else groups.push([source]);
    }
    return groups;
  }

  function relationEvidence(quote) {
    const sentence = quote.replace(/\.$/u,'').split(/:\s+(?=(?:the|this (?:calculation|equation|formula))\b)/iu).at(-1)
      .replace(/^this (?:calculation|equation|formula) shows that\s+/iu,'');
    const name = text => text.toLowerCase().replace(/^(?:the|an?)\s+/u,'');
    const inputs = sentence.match(/^(.+?)(?:,\s+identified as)?\s+(is dependent on|is calculated using|is calculated from|is (?:therefore )?given in terms of)\s+([\s\S]+)$/iu);
    if (inputs && !/[!?]|\b(?:either|or|instead of|not)\b/iu.test(inputs[2]+' '+inputs[3])) {
      const [,left,verb,list] = inputs;
      const scope=left.match(/\s(in (?:free space|a vacuum))$/i);
      const noun=scope ? left.slice(0,scope.index) : left;
      const label = /dependent|given in terms/i.test(verb) ? 'depends on' : verb.toLowerCase();
      return list.split(/,\s*(?:and\s+)?|\s+and\s+/iu).map(right=>({left:name(noun),right:name(right),
        scope:scope?.[1],
        qualifiedInput:true,type:'related',label,inferred:false}));
    }
    const stated = sentence.match(/^(.+?)\s+(is used to calculate|is used in|is necessary for|is required for|is a prerequisite for|depends on|requires|increases|decreases|reduces|is (?:the )?square root of|is proportional to|is inversely proportional to|differs from)\s+(.+)$/iu);
    if (stated) {
      const [,left,phrase,right] = stated;
      const label = phrase.toLowerCase();
      if (label==='requires') return [{left:name(right),right:name(left),type:'prerequisiteFor',label:'is required for',inferred:false}];
      const type = /necessary for|required for|prerequisite for/u.test(label) ? 'prerequisiteFor' :
        label.startsWith('is used') ? 'supports' : 'related';
      return [{left:name(left),right:name(right),type,label,inferred:false}];
    }
    const example = sentence.match(/^(?:in (?:this|the) example,\s*)?(?:doubling|halving)\s+(.+?)\s+(?:doubles|halves|increases|decreases)\s+(.+)$/iu);
    if (!example) return [];
    return [{left:name(example[1]),right:name(example[2]),type:'related',label:'affects',inferred:true}];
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

  function* passageSources(pages, groups, sectionPageLimit=Infinity, profile) {
    const patterns = termPatterns(pages,groups,profile);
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
    const sections = new Map(), definitions = new Map(), inferences = new Map(), mentions = new Map();
    const names = [], relationCandidates = [];
    const append = (map, term, item) => {
      if (!map.has(term)) map.set(term,[]);
      map.get(term).push(item);
    };
    for (const {section,group,groupIndex,page,record,bodyStart,end,occurrences} of passageSources(index.pages,index.groups,Infinity,index.profile)) {
      if (referenceSection.test(group.title) || referenceSection.test(section.name)) continue;
      if (!sections.has(section.id)) sections.set(section.id,{section,groupIndex,uses:new Map()});
      const {uses} = sections.get(section.id), text = record.text.slice(bodyStart,end);
      const found = new Set();
      for (const {segment,index:offset} of sentences.segment(text)) {
        const quote = segment.trim();
        const position = bodyStart+offset+segment.indexOf(quote);
        const source = {id:section.id,groupIndex,page,position,quote};
        const name = namingEvidence(quote);
        if (name) names.push({...source,...name});
        const definition = definitionSentence(quote,name);
        if (definition) append(definitions,definition.term,{...source,...definition,position:position+definition.offset});
        const inference = usageMeaning(segment);
        if (inference) append(inferences,inference.term.toLowerCase(),{...source,interpretation:inference.interpretation});
        for (const relation of relationEvidence(quote)) relationCandidates.push({...source,...relation});
      }
      for (const occurrence of occurrences) {
        const {term,position,length} = occurrence;
        if (position < bodyStart || genericQuantityUse(record,occurrence)) continue;
        if (!found.has(term)) {
          found.add(term);
          append(mentions,term,{id:section.id,groupIndex,page,position});
        }
        if (!uses.has(term)) uses.set(term, {page, position, explained:false});
        const use = uses.get(term);
        const definition = definitions.get(term)?.some(d=>d.id===section.id && d.page===page);
        if (definition || definitionAt(text,position-bodyStart,length,true)) use.explained = true;
      }
    }
    return {sections,definitions,inferences,mentions,names,relationCandidates,suggestions:new Map()};
  }

  function evidenceFor(index) {
    if (!explanationCache.has(index)) explanationCache.set(index, explanationEvidence(index));
    return explanationCache.get(index);
  }

  function meaning(index, term, sectionId) {
    const glossary = vocabulary(index);
    const entry = glossary.terms.get(term) || glossary.resolve(term,sectionId);
    if (!entry) return {kind:'gap'};
    const resolved = sectionId && glossary.resolve(term,sectionId);
    const {definitions,inferences} = resolved || entry;
    for (const [kind,sources] of [['stated',definitions],['inferred',inferences]]) {
      if (!sources?.length) continue;
      const source = sources.find(s=>s.id===sectionId) || sources[0];
      return {kind,...source};
    }
    return {kind:'gap'};
  }

  function vocabulary(index) {
    const evidence = evidenceFor(index);
    if (!evidence.vocabulary) evidence.vocabulary = conceptVocabulary(evidence);
    return evidence.vocabulary;
  }

  function conceptVocabulary({sections,definitions,inferences,mentions,names,relationCandidates}) {
    const terms = new Map(), primary = new Map(), alternates = new Map(), bindings = [];
    function entry(term,key,scope,definitions) {
      return {term,key,scope,definitions,definition:definitions[0],inferences:[],uses:[],aliases:[],relations:[]};
    }
    for (const term of new Set([...mentions.keys(),...definitions.keys(),...inferences.keys()])) {
      const groups = definitionGroups(definitions.get(term) || []);
      const entries = groups.length<=1 ? [entry(term,term,'',groups[0] || [])] : groups.map(sources=>{
        const source = sources[0];
        return entry(term,term+'@'+source.page+':'+source.position,
          source.scope || sections.get(source.id).section.name,sources);
      });
      primary.set(term,entries);
    }
    function select(entries, sectionId) {
      if (!entries?.length) return undefined;
      if (entries.length===1) return entries[0];
      const groupIndex = sections.get(sectionId)?.groupIndex;
      const inSection = entries.filter(item=>item.definitions.some(source=>source.id===sectionId));
      if (inSection.length) return inSection.length===1 ? inSection[0] : undefined;
      const inChapter = entries.filter(item=>item.definitions.some(source=>source.groupIndex===groupIndex));
      return inChapter.length===1 ? inChapter[0] : undefined;
    }
    for (const name of names) {
      const target = select(primary.get(name.term),name.id) || primary.get(name.term)?.find(item=>
        item.definitions.some(source=>source.page===name.page && source.quote===name.quote));
      if (!target) continue;
      if (!alternates.has(name.alias)) alternates.set(name.alias,new Set());
      alternates.get(name.alias).add(target);
      bindings.push({name,target});
    }
    for (const [plural,items] of primary) {
      if (alternates.has(plural) || items.some(item=>item.definitions.length) || !/[^s]s$/u.test(plural)) continue;
      const singular = plural.endsWith('ies') ? plural.slice(0,-3)+'y' : plural.slice(0,-1);
      const base = primary.get(singular);
      if (base?.length!==1) continue;
      const [target] = base;
      alternates.set(plural,new Set([target]));
      bindings.push({name:{alias:plural,aliasName:plural},target});
    }
    function follow(item,visited = new Set()) {
      if (visited.has(item)) return null;
      const parents = alternates.get(item.term);
      if (item.scope || parents?.size!==1) return item;
      const [parent] = parents;
      const definedScopes = new Set(item.definitions.map(source=>source.scope).filter(Boolean));
      if (definedScopes.size && parent.scope && !definedScopes.has(parent.scope)) return item;
      return follow(parent,new Set([...visited,item]));
    }
    const canonical = new Map();
    for (const entries of primary.values()) for (const item of entries) canonical.set(item,follow(item) || item);
    for (const entries of primary.values()) {
      for (const item of entries) {
        const root = canonical.get(item);
        if (root!==item) root.definitions.push(...item.definitions);
        else if (item.definitions.length || !alternates.has(item.term) || alternates.get(item.term).size===1) terms.set(item.key,item);
      }
    }
    alternates.clear();
    for (const {name,target} of bindings) {
      const root = canonical.get(target);
      if (!terms.has(root.key)) continue;
      if (!alternates.has(name.alias)) alternates.set(name.alias,new Set());
      alternates.get(name.alias).add(root);
      if (name.alias!==root.term && !root.aliases.includes(name.aliasName)) root.aliases.push(name.aliasName);
    }
    function resolve(term,sectionId) {
      if (terms.has(term) && terms.get(term).term!==term) return terms.get(term);
      const candidates = [...new Set((primary.get(term) || []).map(item=>canonical.get(item)))].filter(item=>terms.has(item.key));
      const aliases = alternates.get(term);
      if (!aliases) return select(candidates,sectionId);
      const own = select(candidates,sectionId);
      if (own?.definitions.some(source=>source.id===sectionId) && ![...aliases].some(item=>
        item.definitions.some(source=>source.id===sectionId))) return own;
      return select([...aliases],sectionId) || (own?.definitions.length ? own : undefined);
    }
    for (const [term,sources] of mentions) {
      for (const source of sources) resolve(term,source.id)?.uses.push(source);
    }
    for (const [term,sources] of inferences) {
      for (const source of sources) resolve(term,source.id)?.inferences.push(source);
    }
    const bySection = new Map(), byChapter = new Map();
    for (const item of terms.values()) {
      item.definitions.sort((a,b)=>a.page-b.page || a.position-b.position);
      item.definition = item.definitions[0];
      const places = new Map();
      for (const source of [...item.uses,...item.definitions]) {
        const key = source.id+'/'+source.page;
        if (!places.has(key) || source.position<places.get(key).position) places.set(key,source);
      }
      item.uses = [...places.values()].sort((a,b)=>a.page-b.page || a.position-b.position);
      for (const source of item.uses) {
        if (!byChapter.has(source.groupIndex)) byChapter.set(source.groupIndex,new Set());
        byChapter.get(source.groupIndex).add(item);
        if (!bySection.has(source.id)) bySection.set(source.id,new Map());
        const members = bySection.get(source.id);
        if (!members.has(item.key)) members.set(item.key,[]);
        members.get(item.key).push(source);
      }
    }
    for (const candidate of relationCandidates) {
      const from = resolve(candidate.left,candidate.id);
      const qualified = candidate.qualifiedInput && candidate.right.split(/\s+(?:of|between)\s+/u)[0];
      const to = resolve(candidate.right,candidate.id) || (qualified ? resolve(qualified,candidate.id) : null);
      if (!from || !to || from===to) continue;
      const rel = {...candidate,from:from.key,to:to.key};
      if (candidate.scope) rel.label=candidate.scope+' '+rel.label;
      from.relations.push(rel);
      to.relations.push(rel);
    }
    function related(term) {
      const uses = terms.get(term)?.uses || [];
      const sectionCount = sources => new Set(sources.map(source=>source.id)).size;
      const matches = new Map();
      for (const use of uses) {
        for (const [neighbor,locations] of bySection.get(use.id) || []) {
          if (neighbor === term) continue;
          if (!matches.has(neighbor)) matches.set(neighbor,{term:neighbor,sections:new Set(),samePage:false});
          const match=matches.get(neighbor);
          match.sections.add(use.id);
          const where = locations.find(source=>source.page===use.page) || locations[0];
          if (!match.from || (!match.samePage && use.page === where.page)) {
            match.from=use;
            match.to=where;
            match.samePage=use.page === where.page;
          }
        }
      }
      return [...matches.values()].map(match => ({...match,
        score:match.sections.size/(sectionCount(uses)+sectionCount(terms.get(match.term).uses)-match.sections.size)}))
        .sort((a,b)=>b.score-a.score || Number(b.samePage)-Number(a.samePage) || a.term.localeCompare(b.term));
    }
    return {terms,resolve,related,entriesAt:groupIndex=>byChapter.get(groupIndex) || []};
  }

  function suggestExplanations(index, sectionId) {
    const {sections,suggestions} = evidenceFor(index);
    const {resolve} = vocabulary(index);
    if (!sections.has(sectionId)) return [];
    if (suggestions.has(sectionId)) return suggestions.get(sectionId);
    const {section, uses} = sections.get(sectionId), candidates = [];
    for (const [term, use] of uses) {
      if (use.explained) continue;
      const elsewhere = (resolve(term,sectionId)?.definitions || [])
        .filter(d => d.id !== section.id && d.term===term)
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
    for (const {section,page,record,start,bodyStart,end,occurrences} of passageSources(index.pages,index.groups,3,index.profile)) {
      if (!previews.has(section.id)) previews.set(section.id,{task:'',terms:new Set()});
      const preview = previews.get(section.id);
      if (page === section.page) preview.task=excerpt(record.text.slice(start,end),'',330);
      const present = new Set(occurrences.map(({term})=>term));
      for (const term of index.profile?.concepts || []) if (present.has(term)) preview.terms.add(term);
      for (const {segment} of sentences.segment(record.text.slice(bodyStart,end))) {
        for (const term of taskTerms(segment)) {
          if (present.has(term.toLowerCase())) preview.terms.add(term.toLowerCase());
        }
      }
      for (const term of record.terms) if (present.has(term)) preview.terms.add(term);
    }
    for (const [i,g] of index.groups.entries()) {
      const goalId='group-'+i, sections=[], starts={}, reviewOrders=new Set();
      const reference=referenceSection.test(g.title) || reviewSection.test(g.title);
      for (const [j,s] of g.sections.entries()) {
        const preview=previews.get(s.id);
        passages[s.id]={...s,source:true,reading:g.title,terms:[...(preview?.terms || [])].slice(0,8),task:preview?.task || 'Open the PDF to read this section.',
          why:'This section belongs to '+g.title+' and begins on PDF page '+s.page+'.',requires:[]};
        if (reference || referenceSection.test(s.name) || reviewSection.test(s.name) || reviewOrders.has(s.parentOrder)) {
          if (s.order>=0) reviewOrders.add(s.order);
          continue;
        }
        const startId=j ? 'at-'+j : 'begin';
        starts[startId]={label:s.name,offset:sections.length};
        passages[s.id].route={goalId,startId};
        sections.push(s.id);
      }
      if (sections.length) goals[goalId]={name:g.title,target:sections[0],sections,starts};
    }
    return {passages,goals,connections:[...(curated?.connections || []),...index.links]};
  }
  return {version,pageRecord,makeSections,chapterSummary,chapterExcerpts,excerpt,search,definedSubject,taskTerms,completeTerms,usageMeaning,meaning,sectionAt,mapConnections,vocabulary,suggestExplanations,catalog,isReferenceLabel};
})();
if (typeof module !== 'undefined') module.exports = BookIndex;

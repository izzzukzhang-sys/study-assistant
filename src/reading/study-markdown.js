'use strict';

const StudyMarkdown = (() => {
  const legacy = typeof module === 'undefined' ? StudyPackage : require('./study-package.js');
  const types = typeof module === 'undefined' ? StudyItems : require('./markdown-items.js');
  const schema = 'study-markdown/v1';
  const decoder = new TextDecoder('utf-8',{fatal:true});
  const encode = str => new TextEncoder().encode(str);
  const validId = s => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(s);
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function unique(values, what) {
    check(values.every(validId) && new Set(values).size === values.length, 'Invalid or duplicate ' + what + ' ID.');
  }
  function positive(s) {
    check(/^[1-9]\d*$/.test(s) && Number.isSafeInteger(+s),'Expected a positive integer.');
    return +s;
  }
  function safePath(name) {
    return typeof name === 'string' && /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(md|png|json)$/.test(name);
  }
  async function hash(bytes) {
    const data = typeof bytes === 'string' ? encode(bytes) : bytes;
    const result = await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');
  }

  function pairs(lines, pattern) {
    const fields = Object.create(null);
    for (const line of lines.trim().split('\n')) {
      const m = line.match(pattern);
      check(m && !Object.hasOwn(fields,m[1]),'Invalid or repeated Markdown field.');
      const raw = m[2].trim();
      const value = raw.startsWith('"') ? JSON.parse(raw) : raw;
      check(typeof value === 'string' && value.trim() && !/^[!&*[{|>]/.test(value),'Expected scalar metadata.');
      fields[m[1]] = value;
    }
    return fields;
  }
  function inert(text) {
    check(!/!\[|<\s*\/?[a-z][^>]*>|^\s*\[[^\]]+\]:|\]\s*\((?!#page=|study:)/im.test(text),
      'Keep content inert. Use local asset fields and study or PDF links.');
    return text;
  }
  function parse(text) {
    const match = inert(text).replace(/\r\n/g,'\n').match(/^---\n([\s\S]*?)\n---\n+# ([^\n]+)\n+([\s\S]+)$/);
    check(match && !/^# /m.test(match[3]) && !text.includes('\0'),'Check the UTF-8 Markdown header and title.');
    const meta = pairs(match[1],/^([a-z0-9_]+): (.+)$/);
    check(meta.schema === schema && validId(meta.document_id) && validId(meta.book_id) &&
      validId(meta.producer) && meta.language && meta.producer_version && /^[a-f0-9]{64}$/.test(meta.source_sha256),
      'Check schema, identity, language and producer.');
    const revision = positive(meta.revision);
    const entries = match[3].trim().split(/(?=^## )/m).map(raw => {
      const title = raw.match(/^## (.+) \{#([a-z0-9_-]+)\}\n/);
      check(title && validId(title[2]),'Use a permanent ID on each item heading.');
      const [list,...sections] = raw.slice(title[0].length).split(/^### /m);
      const attrs = pairs(list,/^- ([A-Za-z ]+): (.+)$/);
      const fields = Object.create(null);
      for (const part of sections) {
        const line = part.indexOf('\n');
        const key = part.slice(0,line).trim(), value = part.slice(line+1).trim();
        check(line > 0 && /^[A-Za-z][A-Za-z -]*$/.test(key) && value && !Object.hasOwn(fields,key),
          'Check for empty or duplicate item sections.');
        fields[key] = value;
      }
      return {id:title[2],title:title[1],attrs,fields,raw:raw.trimEnd()};
    });
    unique(entries.map(e=>e.id),'entry');
    return {meta,title:match[2],entries,revision};
  }
  function outline(doc, digest, pages) {
    const {meta:m,entries,revision,title} = doc;
    check(m.document === 'book' && m.source_sha256 === digest && positive(m.pages) === pages,'Choose the matching original PDF.');
    const book = {docId:m.document_id,docRevision:revision,outlineIds:entries.map(e=>e.id),format:schema,id:m.book_id,title,revision,scope:m.scope,goal:m.goal,
      source:{sha256:digest,pages},start:positive(m.start_page),end:positive(m.end_page),
      startAnchor:m.start_anchor,endAnchor:m.end_anchor,
      startY:m.start_y===undefined?undefined:Number(m.start_y),endY:m.end_y===undefined?undefined:Number(m.end_y)};
    check(book.scope && book.start<=book.end && book.end<=pages,'Check the requested scope.');
    for (const y of [book.startY,book.endY]) {
      check(y===undefined || (Number.isFinite(y) && y>=0 && y<=1),'Use fractional page boundaries.');
    }
    check(book.start!==book.end || (book.startY??0)<(book.endY??1),'Check the page boundaries.');
    const chapters = [], readings = [];
    for (const {id,title,attrs,fields} of entries) {
      check(fields.Overview && ['true','false'].includes(attrs.Provisional),'Check each overview.');
      const entry = {id,title,overview:fields.Overview,provisional:attrs.Provisional==='true'};
      if (attrs.Type === 'chapter') chapters.push({...entry,readings:[]});
      else {
        check(attrs.Type==='reading' && (chapters.length || entries.length===1),'Check the reading hierarchy.');
        readings.push(entry);
        if (chapters.length) chapters.at(-1).readings.push(entry);
        else book.reading = entry;
      }
    }
    check(readings.length && chapters.every(c=>c.readings.length),'Every chapter needs a reading.');
    if (chapters.length) book.chapters = chapters.map(c=>c.id);
    return {book,chapters,readings};
  }
  function locator(id,source,book) {
    const m = source?.match(/^- \[([^\]\n]+)\]\(#page=(\d+)(?:&(match|box)=([^\n)]+))?\)$/);
    check(m && +m[2]>=book.start && +m[2]<=book.end,'Check the item source and page within scope.');
    const ref = {id,page:+m[2],label:m[1]};
    if (m[3]==='box') {
      check(/^\d*\.?\d+(,\d*\.?\d+){3}$/.test(m[4]),'Invalid page region.');
      ref.box=m[4].split(',').map(Number);
    }
    if (m[3]==='match') ref.match=decodeURIComponent(m[4]);
    return ref;
  }
  async function itemsFor(doc,book,path,asset) {
    const {meta:m} = doc;
    check(m.book_id===book.id && m.source_sha256===book.source.sha256 &&
      validId(m.reading_id) && validId(m.section_id) && m.section_title,'Check document identity and source.');
    const items=[];
    for (const {id,title,attrs,fields,raw} of doc.entries) {
      const type = attrs.Type;
      check(type===m.document && ['textbook','generated','ai'].includes(attrs.Origin),'Check item type and origin.');
      const ref=locator(id,fields.Source,book);
      const revision=positive(attrs.Revision);
      const dependencies=[...new Set(Array.from(raw.matchAll(/\]\(study:([a-z0-9_-]+)\)/g),v=>v[1]))];
      const base={id,title,type,revision,origin:attrs.Origin,producer:m.producer,readingId:m.reading_id,
        sectionId:m.section_id,sectionTitle:m.section_title,evidenceId:id,ref,fields,dependencies,path,docId:m.document_id,docRevision:doc.revision};
      const item=type==='connection'||type==='step' ? {...base,kind:type} : types.normalize(base);
      let assetHash='';
      if(fields.Asset) {
        check(type==='visual' && safePath(fields.Asset) && /^assets\/.+\.png$/.test(fields.Asset),'Check local asset.');
        const data=await asset(fields.Asset);
        check([137,80,78,71,13,10,26,10].every((v,i)=>data[i]===v),'Use a local PNG image.');
        assetHash=await hash(data);
        if (typeof window!=='undefined') {
          let binary='';
          for (let i=0;i<data.length;i+=8192) binary+=String.fromCharCode(...data.subarray(i,i+8192));
          item.assetUrl='data:image/png;base64,'+btoa(binary);
        }
      }
      item.hash=await hash(JSON.stringify([schema,m.book_id,m.source_sha256,m.document_id,m.reading_id,m.section_id,
        m.language,m.section_title,m.producer,type==='step' ? book.goal : null,fields.Asset ? raw.replace(fields.Asset,'<asset>') : raw,assetHash]));
      items.push(item);
    }
    return items;
  }

  async function validateScope(book,refs,getText) {
    for(const ref of refs) {
      if(!ref.box) continue;
      if(ref.page===book.start && (book.startAnchor || book.startY!==undefined)) {
        check(ref.box[1]>=book.startY,'Check the start of the visual scope.');
      }
      if(ref.page===book.end && (book.endAnchor || book.endY!==undefined)) {
        check(ref.box[3]<=book.endY,'Check the end of the visual scope.');
      }
    }
    if(!book.startAnchor && !book.endAnchor) return;
    const normalize=s=>s.normalize('NFC').trim().replace(/\s+/g,' ');
    for(const page of new Set([book.start,book.end])) {
      const onPage=refs.filter(r=>r.page===page);
      if(!onPage.length) continue;
      const start=page===book.start && book.startAnchor;
      const end=page===book.end && book.endAnchor;
      if(!start && !end) continue;
      const content=normalize(await getText(page));
      function position(anchor) {
        const needle=normalize(anchor);
        const offset=content.indexOf(needle);
        check(offset>=0 && offset===content.lastIndexOf(needle),'Use a unique scope anchor on the cited page.');
        return offset;
      }
      const left=start?position(start):0;
      const right=end?position(end)+normalize(end).length:content.length;
      check(left<right && onPage.every(r=>!r.match || content.slice(left,right).includes(normalize(r.match))),
        'A text citation falls outside the selected scope anchors.');
    }
  }

  function dependencyIds(byId,id) {
    const seen=new Set([id]);
    for(const key of seen) {
      const entry=byId.get(key);
      check(Array.isArray(entry?.dependencies),'A required dependency is missing.');
      for(const dep of entry.dependencies) seen.add(dep);
    }
    seen.delete(id);
    return [...seen];
  }
  function historyInput({bookId,source,files,approvals,identities,retired,history}) {
    const {hash:ignored,...latest}=history.at(-1);
    return [bookId,source,files,approvals,identities,retired,history.slice(0,-1),latest];
  }
  async function open({files,bytes,digest,pages,getText}) {
    const manifest=JSON.parse(decoder.decode(await bytes('manifest.json')));
    check(manifest.schema===schema && manifest.source===digest,'Choose the matching original PDF and Study Markdown v1 package.');
    const listed=Object.keys(manifest.files);
    check(listed.every(safePath) && files.every(name=>name==='manifest.json'||name==='.DS_Store'||listed.includes(name)),
      'Remove unlisted package files.');
    async function verified(path) {
      check(Object.hasOwn(manifest.files,path),'Missing file in manifest.');
      const data=await bytes(path);
      check(await hash(data)===manifest.files[path],'A reviewed file changed. Check its fingerprint.');
      return data;
    }
    const read=async path=>decoder.decode(await verified(path));
    const bookDoc=parse(await read('book.md'));
    const {book,chapters,readings}=outline(bookDoc,digest,pages);
    check(book.revision===manifest.revision && book.id===manifest.bookId,'Check the book revision.');
    const navigation=JSON.parse(await read('navigation.json'));
    const {items,links,steps,topics}=navigation;
    const ids=new Set(readings.map(r=>r.id));
    unique([book.id,bookDoc.meta.document_id,...bookDoc.entries.map(e=>e.id),...items.map(i=>i.id)],'navigation');
    const byId=new Map(items.map(i=>[i.id,i]));
    const approvals=new Map(manifest.approvals.map(a=>[a.id,a]));
    check(approvals.size===items.length && approvals.size===manifest.approvals.length &&
      items.every(i=>ids.has(i.readingId) && safePath(i.path) && i.path.endsWith('.md') &&
        Object.hasOwn(manifest.files,i.path) && approvals.get(i.id)?.rule===schema),
      'Check the item locations and approvals.');
    for(const item of byId.values()) {
      const ids=dependencyIds(byId,item.id);
      const pins=approvals.get(item.id).dependencies;
      check(Object.keys(pins).length===ids.length && ids.every(key=>pins[key]===approvals.get(key).hash),
        'Recheck changed or missing dependencies.');
    }
    check(Array.isArray(manifest.history) && manifest.history.length===book.revision &&
      manifest.history.every((row,i)=>row.revision===i+1) &&
      manifest.history.at(-1).hash===await hash(JSON.stringify(historyInput(manifest))),
      'The package history does not match the reviewed revision.');
    const visible=new Set(items.filter(i=>!['connection','step'].includes(i.kind)).map(i=>i.id));
    const concepts=new Set(items.map(i=>i.conceptId).filter(Boolean));
    check(links.every(l=>visible.has(l.from) && (l.pending ? !l.to && l.label : visible.has(l.to) || concepts.has(l.to))) &&
      steps.every(s=>visible.has(s.target) && byId.get(s.target).kind!=='exercise') &&
      topics.every(t=>t.items.every(id=>visible.has(id))), 'Broken required navigation link.');
    const {report,supplements}=manifest;
    legacy.validateReport(report,ids);
    check(await read('reviews/summary.md')===summary(report,supplements),'The reviewed summary changed.');
    const gapIds=new Set(report.gaps.filter(g=>g.critical && g.outcome==='supplemented').map(g=>g.id));
    check((report.research.decision==='supplemented')===Boolean(gapIds.size) &&
      supplements.every(s=>gapIds.delete(s.gapId) && legacy.webCitation(s.url) && s.title && s.text) && !gapIds.size,
      'Check the authorization and citation for each supplement.');
    async function loadReading(key) {
      const expected=items.filter(i=>i.readingId===key);
      check(expected.length,'Choose a reading with reviewed material.');
      const sections=new Map(), evidence=[], seen=new Set();
      for(const path of new Set(expected.map(i=>i.path))) {
        const doc=parse(await read(path));
        for(const item of await itemsFor(doc,book,path,verified)) {
          const entry=byId.get(item.id), review=approvals.get(item.id);
          check(!seen.has(item.id) && entry?.path===path && entry.readingId===key && item.readingId===key &&
            item.kind===entry.kind && item.title===entry.title && item.sectionId===entry.sectionId &&
            item.revision===review.revision && item.hash===review.hash,'The selected reading does not match its review.');
          const targets=[...item.dependencies,...links.filter(l=>l.from===item.id && !l.pending &&
            ['applies','uses','derived-from','requires'].includes(l.relation)).map(l=>l.to)];
          check(targets.every(key=>entry.dependencies.some(id=>id===key || byId.get(id)?.conceptId===key)) &&
            entry.dependencies.every(id=>targets.includes(id) || targets.includes(byId.get(id)?.conceptId)),
            'The document has different dependencies.');
          seen.add(item.id);
          evidence.push(item.ref);
          if(['connection','step'].includes(item.type)) continue;
          if(!sections.has(item.sectionId)) sections.set(item.sectionId,{id:item.sectionId,title:item.sectionTitle,items:[]});
          sections.get(item.sectionId).items.push(item);
        }
      }
      check(seen.size===expected.length && sections.size,'A reviewed item is missing.');
      const reading={id:key,sections:[...sections.values()],evidence,selfChecks:[],
        supplements:supplements.filter(s=>report.gaps.some(g=>g.id===s.gapId && g.readingId===key))};
      await legacy.validateLocations(reading,key,pages,getText);
      await validateScope(book,evidence,getText);
      return reading;
    }
    return {book,report,chapters,readings,navigation,loadReading};
  }
  function summary(report,supplements) {
    const lines=['# Review summary','',legacy.score(report),'',...Object.entries(report.metrics||{}).map(([k,v])=>'- '+k+' · '+v),
      ...[...report.coverage.unchecked,...report.misses,...report.unsupported,...report.uncertain].map(s=>'- '+s),
      '','## Learning gaps','',...report.gaps.map(g=>'- '+g.description+' · '+g.outcome),
      '','Research · '+report.research.decision,'',report.research.reason];
    for(const s of supplements) lines.push('','## Web supplement','',s.text,'',s.title+' · '+s.url);
    return inert(lines.join('\n')+'\n');
  }
  return {schema,parse,outline,itemsFor,open,hash,safePath,check,unique,summary,validateScope,dependencyIds,historyInput};
})();
if (typeof module !== 'undefined') module.exports=StudyMarkdown;

'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {openPDF}=require('./package-pdf.cjs');
const legacy=require('./study-package.js');
const md=require('./study-markdown.js');
const {check,unique,hash}=md;
const {revisions}=require('./markdown-revisions.cjs');
const review=require('./markdown-review.cjs');
const json=x=>JSON.stringify(x,null,2)+'\n';
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);

async function folder(root) {
  const names=[];
  async function visit(dir) {
    for(const entry of await fs.readdir(path.join(root,dir),{withFileTypes:true})) {
      if(entry.name==='.DS_Store') continue;
      const name=dir+entry.name;
      if(entry.isDirectory()) await visit(name+'/');
      else {
        check(entry.isFile() && md.safePath(name),'Use only regular Markdown, JSON and PNG files.');
        names.push(name);
      }
    }
  }
  await visit('');
  const files=new Map();
  for(const name of names.sort()) {
    const file=path.join(root,name);
    check((await fs.stat(file)).size<=2*1024*1024,'Each package file must fit in 2 MiB.');
    files.set(name,await fs.readFile(file));
  }
  return files;
}

async function verify(files,pdf) {
  const desk=await md.open({...pdf,files:[...files.keys()],bytes:async name=>{
    check(files.has(name),'The package is incomplete.');
    return files.get(name);
  }});
  for(const {id} of desk.readings) await desk.loadReading(id);
  return desk;
}

const {navigation}=require('./markdown-navigation.cjs');

async function candidates(files,pdf) {
  const input=name=>{
    check(files.has(name),'A required document is missing.');
    return md.parse(decode(files.get(name)));
  };
  const root=input('book.md');
  const {book,readings}=md.outline(root,pdf.digest,pdf.pages);
  const ids=[book.id,root.meta.document_id,...root.entries.map(e=>e.id)];
  const items=[],used=new Set(), groups=new Set();
  for(const name of files.keys()) {
    if(!name.endsWith('.md') || name==='book.md') continue;
    const doc=input(name);
    const m=doc.meta;
    ids.push(m.document_id);
    const key=[m.reading_id,m.section_id,m.document].join('/');
    check(!groups.has(key) && readings.some(r=>r.id===m.reading_id),'Repeated section document or unknown reading.');
    groups.add(key);
    items.push(...await md.itemsFor(doc,book,name,async asset=>{
      check(files.has(asset),'Missing local asset.');
      used.add(asset);
      return files.get(asset);
    }));
  }
  unique([...ids,...items.map(i=>i.id)],'package');
  check([...files.keys()].every(name=>!name.endsWith('.png') || used.has(name)),'Remove unlisted assets.');
  for(const {id} of readings) {
    const selected=items.filter(i=>i.readingId===id);
    check(selected.length,'A reading has no items.');
    await md.validateScope(book,selected.map(i=>i.ref),pdf.getText);
    await legacy.validateLocations({evidence:selected.map(i=>i.ref)},id,pdf.pages,pdf.getText);
  }
  return {book,items,index:navigation(items,book)};
}

async function assemble(files,pdf,inspect,previous) {
  const {book,items,index}=await candidates(files,pdf);
  if(inspect) return items.map(({id,revision,hash})=>({id,revision,hash,rule:md.schema,dependencies:review.dependencies(items,id)}));
  const read=name=>{
    check(files.has(name),'Missing a required private review input.');
    return JSON.parse(decode(files.get(name)));
  };
  const result=review.review({book,items,reference:read('reference.json'),checks:read('checks.json'),decision:read('decision.json')});
  const out=new Map([...files].filter(([name])=>!name.endsWith('.json')));
  out.set('navigation.json',Buffer.from(json(index)));
  out.set('reviews/summary.md',Buffer.from(md.summary(result.report,result.supplements)));
  const manifest={schema:md.schema,bookId:book.id,revision:book.revision,source:pdf.digest,scope:book.scope,...result,files:{}};
  for(const [name,data] of out) manifest.files[name]=await hash(data);
  const changes=files.has('changes.json') ? read('changes.json') : undefined;
  Object.assign(manifest,revisions({book,items,index,previous,changes,files:manifest.files,approvals:manifest.approvals}));
  out.set('manifest.json',Buffer.from(json(manifest)));
  await verify(out,pdf);
  return out;
}

function exportCopy(files,desk) {
  const output=new Map(),{items}=desk.navigation;
  const destination=new Map(items.map(i=>[i.id,i]));
  for(const item of items) {
    if (item.conceptId && (item.kind==='definition'||!destination.has(item.conceptId))) destination.set(item.conceptId,item);
  }
  for(const [name,data] of files) {
    if(name.endsWith('.png')) { output.set(name,data); continue; }
    if(!name.endsWith('.md')) continue;
    const relative=to=>path.posix.relative(path.posix.dirname(name),to);
    const lines=decode(data).replace(/\r\n/g,'\n').replace(/^---\n[\s\S]*?\n---\n+/,'')
      .replace(/^## (.+) \{#([a-z0-9_-]+)\}$/gm,'<a id="$2"></a>\n\n## $1')
      .replace(/\]\(study:([a-z0-9_-]+)\)/g,(_,id)=>{
        const item=destination.get(id);
        check(item,'Broken exported destination.');
        return ']('+relative(item.path)+'#'+item.id+')';
      }).replace(/\[([^\]\n]+)\]\(#page=(\d+)[^)]*\)/g,'$1 · PDF p. $2')
      .replace(/^(### Asset\n+)(assets\/[\w/-]+\.png)$/gm,(_,title,asset)=>title+'![Reviewed figure]('+relative(asset)+')');
    const toc=name==='book.md' ? '\n## Learning items\n\n'+items.map(i=>'- ['+i.title+']('+i.path+'#'+i.id+')').join('\n')+'\n' : '';
    output.set(name,Buffer.from(lines+toc));
  }
  return output;
}

async function save(out,files) {
  for(const [name,data] of files) {
    check(md.safePath(name) && data.length<=2*1024*1024,'Invalid path or oversized delivery file.');
  }
  await fs.mkdir(out);
  for(const [name,data] of files) {
    const file=path.join(out,name);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,data,{flag:'wx',mode:0o600});
  }
}

async function run(command,dir,source,out,prior) {
  const files=await folder(dir);
  const data=await fs.readFile(source);
  const digest=await hash(data);
  const pdf=await openPDF(data);
  try {
    const options={...pdf,digest};
    if(command==='check') {
      const desk=await verify(files,options);
      return 'Checked '+desk.readings.length+' reading(s). '+legacy.score(desk.report);
    }
    if(command==='inspect') return json(await assemble(files,options,true));
    if(command==='export') {
      const desk=await verify(files,options);
      await save(out,exportCopy(files,desk));
      return 'Exported a standalone Markdown copy.';
    }
    let previous;
    if(prior) {
      const base=await folder(prior);
      await verify(base,options);
      previous=JSON.parse(decode(base.get('manifest.json')));
    }
    const result=await assemble(files,options,false,previous);
    await save(out,result);
    return 'Prepared reviewed Study Markdown.';
  } finally {await pdf.close();}
}
module.exports={run};

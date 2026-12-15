'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const cli = require('node:util').promisify(require('node:child_process').execFile);
const run = (...args) => cli(process.execPath,[path.resolve(__dirname,'../study-package.cjs'),...args]);
const seminar = path.join(__dirname,'fixtures/markdown/seminar');
const pdf = path.join(__dirname,'fixtures/study-package/Seminar.pdf');

test('prepare and check a reviewed slide without shipping private work', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'slide-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const out = path.join(temp,'prepared');
  await run('prepare',seminar,pdf,out);
  assert.match((await run('check',out,pdf)).stdout,/No definitions or reusable formulas/);
  assert.deepEqual((await fs.readdir(out)).sort(),['book.md','concepts.md','manifest.json','navigation.json','reviews']);
  await fs.appendFile(path.join(out,'concepts.md'),'\nChanged claim.');
  await assert.rejects(run('check',out,pdf),/hash|changed|fingerprint/i);
});

const {measurement,sign}=require('./markdown-fixture.cjs');
test('one measurement section keeps verified links, distinct exercise counts and an unprepared destination', async t=>{
  const {folder,pdf}=await measurement(t);
  const index=JSON.parse(await fs.readFile(path.join(folder,'navigation.json')));
  assert.equal(index.steps[0].flagged,true);
  assert.equal(index.links.find(l=>l.id==='link-application').pending,true);
  assert.equal(index.links.find(l=>l.relation==='applies').to,'equation-density');
  assert.match((await run('check',folder,pdf)).stdout,/2\/2/);
});

test('revising one equation needs a fresh check of the solution and preserves the original', async t=>{
  const base=await measurement(t);
  const {draft,pdf,folder,root}=base;
  const before=JSON.parse(await fs.readFile(path.join(draft,'checks.json')));
  const revised=await require('./markdown-fixture.cjs').revise(base);
  const next=JSON.parse(await fs.readFile(path.join(draft,'checks.json')));
  const stale=next.map(c=>c.id==='exercise-density-01'?before.find(x=>x.id===c.id):c);
  await fs.writeFile(path.join(draft,'checks.json'),JSON.stringify(stale));
  await assert.rejects(run('prepare',draft,pdf,path.join(root,'bad'),folder),/dependenc/i);
  await fs.writeFile(path.join(draft,'checks.json'),JSON.stringify(next));
  await assert.rejects(run('prepare',draft,pdf,path.join(root,'stale'),revised),/stale/i);
  const again=path.join(root,'again');
  await run('prepare',draft,pdf,again,folder);
  const manifest=async d=>JSON.parse(await fs.readFile(path.join(d,'manifest.json')));
  assert.deepEqual(await manifest(again),await manifest(revised));
  assert.equal((await manifest(folder)).revision,1);
  assert.equal((await manifest(revised)).revision,2);
  assert.match((await run('check',folder,pdf)).stdout,/2\/2/);
});

test('an exported copy follows a moved equation document, includes the chart and keeps PDF page labels',async t=>{
  const base=await measurement(t);
  const revised=await require('./markdown-fixture.cjs').revise(base);
  const output=path.join(base.root,'export');
  await run('export',revised,base.pdf,output);
  const exercise=await fs.readFile(path.join(output,'exercises.md'),'utf8');
  assert.match(exercise,/moved\/equations.md#equation-density/);
  assert.match(exercise,/PDF p\. 6/);
  assert.doesNotMatch(exercise,/study:/);
  assert.match(await fs.readFile(path.join(output,'moved/equations.md'),'utf8'),/\.\.\/concepts.md#density-item/);
  assert.match(await fs.readFile(path.join(output,'visuals.md'),'utf8'),/!\[.*\]\(assets\/mass-volume.png\)/);
  assert.match(await fs.readFile(path.join(revised,'exercises.md'),'utf8'),/study:equation-density/);
});

test('partial-page scope excludes text beyond the last anchor and reviews follow the goal',async t=>{
  const {draft,pdf}=await measurement(t);
  const read=async file=>fs.readFile(path.join(draft,file),'utf8');
  const replace=async (file,from,to)=>fs.writeFile(path.join(draft,file),(await read(file)).replace(from,to));
  const inspect=async ()=>JSON.parse((await run('inspect',draft,pdf)).stdout);
  const first=await inspect();
  await replace('book.md','goal: Calculate density','goal: Revise the units');
  const second=await inspect();
  assert.deepEqual(second.filter(i=>i.hash!==first.find(j=>j.id===i.id).hash).map(i=>i.id),['step-density']);
  await replace('exercises.md','Exercise%201.','Next%20section');
  await assert.rejects(inspect(),/scope|anchor/);
});

test('missing dependency approvals, broken destinations and hidden remote content all block delivery',async t=>{
  const {draft,pdf,folder}=await measurement(t);
  const manifest=path.join(folder,'manifest.json');
  const raw=JSON.parse(await fs.readFile(manifest));
  raw.approvals.find(i=>i.id==='exercise-density-01').dependencies={};
  await fs.writeFile(manifest,JSON.stringify(raw));
  await assert.rejects(run('check',folder,pdf),/dependenc/);
  const file=path.join(draft,'exercises.md');
  const original=await fs.readFile(file,'utf8');
  await fs.writeFile(file,original.replace('study:equation-density','study:missing'));
  await assert.rejects(run('inspect',draft,pdf),/reference|relationship/);
  await fs.writeFile(file,original+'\n### Extra\n\n![external](https://example.org/pixel.png)\n');
  await assert.rejects(run('inspect',draft,pdf),/asset|inert/);
});

test('an independent connection binds the exercise even without a direct specialist link',async t=>{
  const {draft,pdf}=await measurement(t,{prepare:false});
  const ex=path.join(draft,'exercises.md'), conn=path.join(draft,'connections.md');
  await fs.writeFile(ex,(await fs.readFile(ex,'utf8')).split('### Relationships')[0]);
  await fs.writeFile(conn,(await fs.readFile(conn,'utf8')).replace('Sample density','[Equation](study:equation-density)')
    .replace('Pending','Resolved').replace('\nuses\n','\napplies\n'));
  const pins=JSON.parse((await run('inspect',draft,pdf)).stdout);
  const exercise=pins.find(p=>p.id==='exercise-density-01');
  assert.equal(exercise.dependencies['equation-density'],pins.find(p=>p.id==='equation-density').hash);
  await sign(draft,pdf);
  await run('prepare',draft,pdf,path.join(draft,'..','connected'));
});
test('a changed partial-page boundary needs new coverage and a box outside scope fails',async t=>{
  const {draft,pdf,root}=await measurement(t);
  const book=path.join(draft,'book.md');
  const original=await fs.readFile(book,'utf8');
  await fs.writeFile(book,original.replace('end_anchor: What is its density?','end_anchor: Next section'));
  await assert.rejects(run('prepare',draft,pdf,path.join(root,'wider')),/scope|inventory/);
  await fs.writeFile(book,original);
  const eq=path.join(draft,'equations.md');
  await fs.writeFile(eq,(await fs.readFile(eq,'utf8')).replace('0.07,0.17,0.5,0.21','0.07,0.01,0.5,0.02'));
  await assert.rejects(run('inspect',draft,pdf),/anchor|scope/);
});

test('supplements cannot embed external images in a local Markdown copy',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'desk-supplement-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const draft=path.join(root,'draft');
  await fs.cp(seminar,draft,{recursive:true});
  await fs.writeFile(path.join(draft,'decision.json'),JSON.stringify({approved:true,webEnabled:true,responses:[
    {gapId:'meaning',title:'Synthetic',url:'https://example.org/',supported:true,text:'![tracking](https://example.org/pixel)'}
  ]}));
  await assert.rejects(run('prepare',draft,pdf,path.join(root,'out')),/inert|asset/);
});

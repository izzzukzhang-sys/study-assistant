'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const run = (...args) => execFile(process.execPath, [path.resolve(__dirname,'../study-package.cjs'), ...args]);
const {measurement,sign} = require('./markdown-fixture.cjs');
const source = path.join(__dirname,'fixtures/study-package/Seminar.pdf');
const seminar = path.join(__dirname,'fixtures/markdown/seminar');

async function slide(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'study-slide-'));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  const draft = path.join(dir,'draft'), out = path.join(dir,'prepared');
  await fs.cp(seminar,draft,{recursive:true});
  return {draft, out, prepare:() => run('prepare',draft,source,out)};
}

test('a revised explanation at the same PDF locator needs a fresh independent review', async t => {
  const {draft,out,prepare} = await slide(t);
  const inspect = async () => JSON.parse((await run('inspect',draft,source)).stdout)[0];
  const original = await inspect();
  await fs.appendFile(path.join(draft,'concepts.md'), '\n### AI explanation\n\nThe prompt asks a question.\n');
  const revised = await inspect();
  assert.equal(revised.id, original.id);
  assert.notEqual(revised.hash, original.hash);
  await assert.rejects(prepare(), /review|revision/i);
  await assert.rejects(fs.access(out), {code:'ENOENT'});
});

test('changing the delivered slide and its file hash cannot transfer an item approval', async t => {
  const {out,prepare} = await slide(t);
  await prepare();
  const concepts = path.join(out,'concepts.md');
  const manifest = path.join(out,'manifest.json');
  const changed = (await fs.readFile(concepts,'utf8')).replace('The phenomenon named on the slide','A new inferred claim');
  await fs.writeFile(concepts,changed);
  const metadata = JSON.parse(await fs.readFile(manifest,'utf8'));
  metadata.files['concepts.md'] = createHash('sha256').update(changed).digest('hex');
  await fs.writeFile(manifest,JSON.stringify(metadata));
  await assert.rejects(run('check',out,source), /review|approval/i);
});

test('the producer cannot approve its slide, and a failed replacement preserves the last working package', async t => {
  const {draft,out,prepare} = await slide(t);
  await prepare();
  const file = path.join(draft,'checks.json');
  const rows = JSON.parse(await fs.readFile(file,'utf8'));
  rows[0].reviewer = 'study-concepts';
  await fs.writeFile(file, JSON.stringify(rows));
  await assert.rejects(prepare(), /independent|review/i);
  const checked = await run('check',out,source);
  assert.match(checked.stdout,/No definitions or reusable formulas/);
});

test('reject corrupt text, duplicate entries and unapproved supplements through the preparation CLI', async t => {
  const {draft,out,prepare} = await slide(t);
  const file = path.join(draft,'concepts.md');
  const original = await fs.readFile(file, 'utf8');
  await fs.appendFile(file,Buffer.from([0xff]));
  await assert.rejects(prepare());
  await fs.writeFile(file, original + '\n' + original.slice(original.indexOf('## Thermal lag')));
  await assert.rejects(prepare(), /duplicate/i);
  await fs.writeFile(file, original);
  await prepare();
  const manifest = path.join(out,'manifest.json');
  const metadata = JSON.parse(await fs.readFile(manifest,'utf8'));
  metadata.supplements.push({gapId:'meaning', title:'Unapproved', text:'Unapproved', url:'https://example.org/'});
  await fs.writeFile(manifest,JSON.stringify(metadata));
  await assert.rejects(run('check',out,source), /supplement|authorization|summary/i);
});

test('a reversed formula, edited exercise or swapped item cannot inherit a valid source citation and score', async t => {
  const {root,folder,draft,pdf} = await measurement(t, {second:true});
  const out = path.join(root,'unreviewed');
  const check = () => run('check',folder,pdf);
  assert.match((await check()).stdout, /2\/2/);
  for (const changes of [
    [['equations.md','ρ = m/V','ρ = V/m']],
    [['exercises.md','### Answer\n\n3 g/cm³','### Answer\n\n3 kg/cm³']],
    [['exercises.md','12 g in 4 cm³?','24 g in 4 cm³?']],
    [['concepts.md','{#density-item}','{#density-sample}'], ['samples.md','{#density-sample}','{#density-item}']]
  ]) {
    const originals = new Map();
    for (const [file,oldText,newText] of changes) {
      const name = path.join(draft,file);
      const content = await fs.readFile(name,'utf8');
      assert.ok(content.includes(oldText));
      originals.set(name,content);
      await fs.writeFile(name,content.replace(oldText,newText));
    }
    await run('inspect',draft,pdf);
    await assert.rejects(run('prepare',draft,pdf,out));
    await assert.rejects(fs.access(out), {code:'ENOENT'});
    for (const [name,content] of originals) await fs.writeFile(name,content);
  }
  assert.match((await check()).stdout, /2\/2/);
});

test('a swapped chart invalidates approval and a failed scale review keeps the original PDF only', async t => {
  const {root,draft,pdf} = await measurement(t);
  const chart = path.join(draft,'assets','mass-volume.png');
  const visuals = path.join(draft,'visuals.md');
  const out = path.join(root,'corrected');
  const original = await fs.readFile(chart);
  const text = await fs.readFile(visuals,'utf8');
  const replacement = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
  await fs.writeFile(chart,replacement);
  await run('inspect',draft,pdf);
  await assert.rejects(run('prepare',draft,pdf,out));
  await fs.writeFile(chart,'<svg onload="alert(1)"></svg>');
  await assert.rejects(run('inspect',draft,pdf));
  await fs.writeFile(chart,original);
  await fs.appendFile(visuals,'\n### Scale check\n\nWrong scale\n');
  await assert.rejects(run('inspect',draft,pdf));
  const fallback = text.replace(/### Transformations[\s\S]*?### Visual type/, '### Visual type')
    .replace('### Visual check\n\nPass', '### Source only\n\nThe redrawn chart used the wrong scale.');
  await fs.writeFile(visuals,fallback);
  await assert.rejects(run('inspect',draft,pdf));
  await fs.unlink(chart);
  await sign(draft,pdf);
  await run('prepare',draft,pdf,out);
  assert.match((await run('check',out,pdf)).stdout,/2\/2/);
  const delivered = await fs.readFile(path.join(out,'visuals.md'),'utf8');
  assert.match(delivered,/wrong scale/);
  assert.match(delivered,/#page=5&box=/);
  assert.doesNotMatch(delivered,/\.png/);
  await assert.rejects(fs.access(path.join(out,'assets','mass-volume.png')), {code:'ENOENT'});
});

'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {tmpdir} = require('node:os');
const {promisify} = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const {appURL, browserProfile, textbook} = require('./helpers.cjs');
const {desk} = require('./notebook-helpers.cjs');
const {choosePackage, pdf} = require('./package-helpers.cjs');
const {measurement,sign,run,revise} = require('./markdown-fixture.cjs');

async function prepare(t, name, source) {
  const root = await fs.mkdtemp(path.join(tmpdir(),'desk-markdown-'));
  t.after(() => fs.rm(root,{recursive:true,force:true}));
  const folder = path.join(root,'package');
  const input = path.join(__dirname,'fixtures/markdown',name);
  await execFile(process.execPath,[path.join(__dirname,'../study-package.cjs'),'prepare',input,source,folder]);
  return folder;
}

test('the prepared Seminar slide opens directly, cites its prompt and survives a wrong PDF', async t => {
  const folder = await prepare(t,'seminar',pdf);
  const {url,directory} = await desk(t);
  const context = await (await browserProfile(t))();
  await context.setOffline(false);
  const page = await context.newPage();
  await page.goto(url);
  await choosePackage(page,folder);
  const reading = page.locator('#package-reading');
  await reading.waitFor();
  assert.match(await reading.innerText(),/Mention/i);
  assert.match(await reading.innerText(),/Explain thermal lag/i);
  assert.match(await reading.innerText(),/Definition unavailable/);
  const report = await page.locator('.package-report').innerText();
  assert.match(report,/Learning gaps[\s\S]*thermal lag/i);
  assert.match(report,/No definitions or reusable formulas to score/);
  assert.doesNotMatch(report,/%/);
  const citation = reading.getByRole('link',{name:/PDF p\. 1/}).first();
  await citation.click();
  await page.locator('#position-preview canvas:visible').waitFor();
  assert.equal(await page.locator('#position-page').inputValue(),'1');
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await citation.isVisible(),true);
  assert.deepEqual(await fs.readdir(directory),[]);

  const draft = page.getByRole('textbox',{name:'Personal note'});
  await draft.fill('Check the prompt again.');
  await choosePackage(page,folder,textbook('Seminar.pdf','Different',[' source.',' material.']));
  await page.locator('#package-submit:enabled').waitFor();
  assert.match(await page.locator('#package-status').innerText(),/PDF/i);
  await page.locator('#package-cancel').click();
  assert.equal(await draft.inputValue(),'Check the prompt again.');
  assert.equal(await citation.isVisible(),true);
});

test('Study Markdown restores an explicit star, note and read state after restart', async t => {
  const folder = await prepare(t,'seminar',pdf);
  const launch = await browserProfile(t);
  async function reopen() {
    const page = await (await launch()).newPage();
    await page.goto(appURL);
    await choosePackage(page,folder);
    await page.locator('#package-reading').waitFor();
    return page;
  }
  let page = await reopen();
  const star = () => page.getByRole('button',{name:/Star thermal lag/i});
  await star().click();
  assert.equal(await star().getAttribute('aria-pressed'),'true');
  await page.getByRole('textbox',{name:'Personal note'}).fill('Check the prompt.');
  await page.getByRole('button',{name:'Save note'}).click();
  await page.locator('#package-reading a[data-item]').first().click();
  await page.locator('#position-preview canvas:visible').waitFor();
  await page.getByRole('button',{name:'Close reading position'}).click();
  await page.getByRole('button',{name:'Mark as read'}).click();
  await page.context().close();
  page = await reopen();
  assert.equal(await star().getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByText('Check the prompt.',{exact:true}).count(),1);
  assert.equal(await page.locator('[data-passage-state]').innerText(),'Read');
  await star().click();
  assert.equal(await star().getAttribute('aria-pressed'),'false');
});

async function openMeasurement(page, prepared) {
  await choosePackage(page,prepared.folder,prepared.pdf);
  const selection = page.locator('#package-selection');
  const start = selection.getByRole('button',{name:'Measurement',exact:true});
  await start.waitFor();
  assert.match(await selection.innerText(),/Provisional/);
  await start.click();
  await page.locator('#package-dialog').waitFor({state:'hidden'});
}

const item = (page,id) => page.locator('[data-learning-item="' + id + '"]');

async function preview(page,card,number,highlight = false) {
  await card.locator('a[data-item]').click();
  await page.locator('#position-preview canvas:visible').waitFor();
  assert.equal(await page.locator('#position-page').inputValue(),String(number));
  if (highlight) await page.locator('#position-region:visible').waitFor();
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await card.isVisible(),true);
}

test('one reviewed section opens a route, checked visual, hidden exercise and its cited equation', async t => {
  const chapter = await measurement(t);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await openMeasurement(page,chapter);
  const reading = page.locator('#package-reading');
  const report = await page.locator('.package-report').innerText();
  assert.match(report,/2\/2 · 100%/);
  assert.match(report,/Verified exercises · 1\/1/);
  assert.match(report,/Checked visual reconstructions · 1\/1/);
  assert.doesNotMatch(await reading.innerText(),/population density|next section/i);
  const concept = item(page,'density-item');
  const equation = item(page,'equation-density');
  const exercise = item(page,'exercise-density-01');
  const visual = item(page,'mass-volume');
  assert.match(await concept.innerText(),/Density is mass per unit volume/);
  assert.match(await concept.innerText(),/Role · core/);
  await concept.getByText('AI explanation',{exact:true}).click();
  assert.match(await concept.innerText(),/Compare equal volumes/);
  assert.match(await equation.innerText(),/ρ = m\/V/);
  assert.match(await equation.innerText(),/positive volume/);
  await visual.getByRole('img',{name:/origin to 4/}).evaluate(image => image.decode());
  await preview(page,visual,5,true);
  const route = page.locator('.package-plan');
  assert.match(await page.locator('.package-browse').innerText(),/Goal · Calculate density/);
  await route.getByText('Reading Route').click();
  assert.match(await route.innerText(),/Priority needs review · 1 distinct question/i);
  assert.doesNotMatch(await route.innerText(),/Exercise 1/);
  const browse = page.locator('.package-browse');
  await browse.getByText('Exercises',{exact:true}).click();
  await browse.locator('details').getByRole('button',{name:'Exercise 1'}).click();
  assert.equal(await exercise.evaluate(el => document.activeElement === el),true);
  assert.match(await exercise.innerText(),/12 g in 4 cm³/);
  assert.match(await exercise.innerText(),/Pending · Sample density/);
  assert.doesNotMatch(await exercise.innerText(),/3 g\/cm³|Independently verified/);
  await exercise.getByRole('textbox').fill('Use volume as the denominator.');
  await exercise.getByText('Hint',{exact:true}).click();
  assert.doesNotMatch(await exercise.innerText(),/3 g\/cm³|Independently verified/);
  await exercise.getByRole('button',{name:'Density equation'}).click();
  assert.equal(await equation.evaluate(el => document.activeElement === el),true);
  await preview(page,equation,4,true);
  await equation.getByRole('button',{name:'Density',exact:true}).click();
  assert.equal(await concept.evaluate(el => document.activeElement === el),true);
  await preview(page,concept,4);
  await exercise.getByRole('textbox').fill('Updated answer.');
  const note = page.getByRole('textbox',{name:'Personal note'});
  await note.fill('Keep this unsaved note.');
  await page.getByRole('button',{name:/Back to reading/}).click();
  await page.getByRole('button',{name:/Back to reading/}).click();
  assert.equal(await exercise.getByRole('textbox').inputValue(),'Updated answer.');
  assert.equal(await note.inputValue(),'Keep this unsaved note.');
  assert.match(await exercise.innerText(),/Use both measurements/);
  await exercise.getByText('Answer',{exact:true}).click();
  assert.match(await exercise.innerText(),/3 g\/cm³/);
  assert.doesNotMatch(await exercise.innerText(),/Independently verified/);
  await exercise.getByText('Reconciliation',{exact:true}).click();
  assert.match(await exercise.innerText(),/Independently verified/);
  assert.match(await exercise.innerText(),/3 \* 4 = 12/);
  await preview(page,exercise,6);
});

test('search and navigation load a sibling only on selection and a bad file leaves the first reading intact', async t => {
  const chapter = await measurement(t,{second:true,prepare:false});
  const equations = path.join(chapter.draft,'equations.md');
  const original = await fs.readFile(equations,'utf8');
  await fs.writeFile(equations,original.replace('## Density equation {','## Density {')
    .replace(/### Equation[\s\S]*?### Relationships/,'### Status\n\nSource only\n\n### Relationships'));
  await sign(chapter.draft,chapter.pdf);
  await run('prepare',chapter.draft,chapter.pdf,chapter.folder);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.siblingReads = 0;
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function() {
      if (this.name === 'samples.md') window.siblingReads++;
      return read.call(this);
    };
  });
  await page.goto(appURL);
  await openMeasurement(page,chapter);
  const formula = await item(page,'equation-density').innerText();
  assert.doesNotMatch(formula,/undefined|ρ = m\/V/);
  const choice = page.getByRole('combobox',{name:'Note about'});
  const sameTitle = await choice.evaluate(select => [...select.options]
    .filter(option => option.label === 'Density · p. 4').map(option => option.index));
  assert.equal(sameTitle.length,2);
  await choice.selectOption({index:sameTitle[1]});
  await page.getByRole('textbox',{name:'Personal note'}).fill('Check the equation.');
  const answer = item(page,'exercise-density-01').getByRole('textbox');
  await answer.fill('Mass per unit volume.');
  const search = page.getByRole('searchbox',{name:'Find a learning item'});
  await search.fill('sample');
  await page.getByRole('combobox',{name:'Filter by type'}).selectOption('mention');
  const result = page.locator('.package-results button');
  assert.equal(await result.count(),1);
  assert.equal(await page.evaluate(() => window.siblingReads),0);
  await result.click();
  await item(page,'density-sample').waitFor();
  assert.equal(await page.evaluate(() => window.siblingReads),1);
  await page.getByRole('button',{name:/Back to reading/}).click();
  await answer.waitFor();
  assert.equal(await answer.inputValue(),'Mass per unit volume.');
  assert.equal(await search.inputValue(),'sample');
  await page.getByRole('button',{name:'Save note'}).click();
  assert.match(await page.locator('.package-record').innerText(),/Density formula · PDF p. 4/);
  assert.match(formula,/Source only/);
  await fs.appendFile(path.join(chapter.folder,'samples.md'),'\nDamaged');
  await openMeasurement(page,chapter);
  await answer.fill('Keep this draft.');
  const reads = await page.evaluate(() => window.siblingReads);
  await item(page,'exercise-density-01').getByRole('button',{name:/Sample density/}).click();
  await page.locator('#package-reading-status:not(:empty)').waitFor();
  assert.equal(await page.evaluate(() => window.siblingReads),reads+1);
  assert.equal(await answer.inputValue(),'Keep this draft.');
});

test('revised and previous editions recover matching records and isolate changed citations', async t => {
  const first = await measurement(t);
  const updated = {...first,folder:await revise(first)};
  const launch = await browserProfile(t);
  const start = async () => {
    const page = await (await launch()).newPage();
    await page.goto(appURL);
    return page;
  };
  let page = await start();
  await openMeasurement(page,first);
  const equation = () => item(page,'equation-density');
  const exercise = () => item(page,'exercise-density-01');
  const star = () => equation().getByRole('button',{name:'Star Density equation'});
  const records = () => page.locator('#package-records');
  const note = 'Keep both units.';
  const attempt = 'Three grams per cubic centimetre.';
  await star().click();
  await exercise().getByRole('textbox').fill(attempt);
  await exercise().getByRole('button',{name:'Save attempt'}).click();
  await preview(page,equation(),4,true);
  await records().getByRole('button',{name:'Mark as read'}).click();
  await records().getByRole('combobox').selectOption({label:'Density equation · p. 4'});
  await records().getByRole('textbox').fill(note);
  await records().getByRole('button',{name:'Save note'}).click();
  async function checkRecords() {
    assert.equal(await star().getAttribute('aria-pressed'),'true');
    assert.equal(await records().getByText(note,{exact:true}).count(),1);
    assert.equal(await records().locator('[data-passage-state]').innerText(),'Read');
    assert.equal(await exercise().getByText('Your attempt · ' + attempt).count(),1);
    assert.equal(await records().locator('.package-review').isVisible(),false);
  }
  await openMeasurement(page,updated);
  assert.match(await equation().innerText(),/Mass divided by the volume of this sample/);
  await checkRecords();
  await page.context().close();
  page = await start();
  await openMeasurement(page,first);
  assert.doesNotMatch(await equation().innerText(),/Mass divided by the volume of this sample/);
  await checkRecords();
  await choosePackage(page,updated.folder,updated.pdf);
  await page.locator('#package-selection button').first().waitFor();
  await page.keyboard.press('Escape');
  await checkRecords();
  const damaged = path.join(first.root,'damaged');
  await fs.cp(updated.folder,damaged,{recursive:true});
  await fs.appendFile(path.join(damaged,'exercises.md'),'\nChanged answer');
  await choosePackage(page,damaged,updated.pdf);
  await page.locator('#package-selection button').first().click();
  await page.locator('#package-status:not(:empty)').waitFor();
  await page.locator('#package-cancel').click();
  await checkRecords();
  await openMeasurement(page,updated);
  await checkRecords();

  const changed = await measurement(t,{prepare:false});
  for (const [file,oldText,newText] of [
    ['equations.md','0.07,0.17,0.5,0.21','0.08,0.17,0.5,0.21'],
    ['exercises.md','What is the density of','Calculate the density of'],
    ['book.md','goal: Calculate density','goal: Interpret units']
  ]) {
    const name = path.join(changed.draft,file);
    await fs.writeFile(name,(await fs.readFile(name,'utf8')).replace(oldText,newText));
  }
  await sign(changed.draft,changed.pdf);
  await run('prepare',changed.draft,changed.pdf,changed.folder);
  await openMeasurement(page,changed);
  assert.match(await page.locator('.package-browse').innerText(),/Goal · Interpret units/);
  assert.equal(await star().getAttribute('aria-pressed'),'false');
  assert.equal(await exercise().getByText('Your attempt · ' + attempt).count(),0);
  assert.equal(await records().locator('[data-passage-state]').innerText(),'Unread');
  const previous = records().locator('.package-review');
  assert.equal(await previous.getByText(note,{exact:true}).count(),1);
  assert.equal(await previous.getByText('Your attempt · ' + attempt).count(),1);
  await previous.getByRole('button',{name:/Density formula/}).first().click();
  await page.locator('#position-region:visible').waitFor();
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await records().locator('[data-passage-state]').innerText(),'Unread');
  await openMeasurement(page,first);
  await checkRecords();
});

test('alternative solution reviews stay behind the reveal, separate from source-only visuals', async t => {
  const chapter = await measurement(t,{prepare:false});
  const file = name => path.join(chapter.draft,name);
  const questions = await fs.readFile(file('exercises.md'),'utf8');
  const original = questions.slice(questions.indexOf('## Exercise 1'));
  const cases = [
    ['confirmed','Textbook confirmed','Agrees','3 g/cm³'],
    ['wrong-method','Unverified','Agrees','3 g/cm³'],
    ['dispute','Disputed','Conflicts','4 g/cm³'],
    ['missing','Unresolved']
  ];
  for (const [id,label,status,published] of cases) {
    let record = original.replace('Exercise 1 {#exercise-density-01}','Practice ' + id + ' {#' + id + '}')
      .replace('Origin: textbook','Origin: generated').replace('### Number\n\n1','### Number\n\n' + id);
    if (label === 'Unresolved') {
      record = record.slice(0,record.indexOf('### Method')) + '### Obstacle\n\nUnits unavailable.\n';
    } else {
      record = record.replace('### Key status\n\nAbsent','### Key status\n\n' + status) +
        '\n### Published answer\n\n' + published + '\n\n### Reconciliation\n\nCheck the sample key.\n';
      if (label === 'Unverified') record = record.replace('### Method check\n\nPass','### Method check\n\nFail');
    }
    await fs.appendFile(file('exercises.md'),'\n' + record);
  }
  const chart = await fs.readFile(file('visuals.md'),'utf8');
  const fallback = chart.slice(chart.indexOf('## Mass versus volume'))
    .replace('Mass versus volume {#mass-volume}','Chart source {#chart-source}')
    .replace(/### Transformations[\s\S]*?### Relationships/,
      '### Visual type\n\nChart\n\n### Source only\n\nScale could not be confirmed.\n\n### Relationships');
  await fs.appendFile(file('visuals.md'),'\n' + fallback);
  await sign(chapter.draft,chapter.pdf);
  await run('prepare',chapter.draft,chapter.pdf,chapter.folder);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await openMeasurement(page,chapter);
  for (const [id,label,status,published] of cases) {
    const card = item(page,id);
    assert.equal((await card.innerText()).includes(label),false);
    await card.locator('summary').filter({hasText:'Reconciliation'}).click();
    const visible = await card.innerText();
    assert.ok(visible.includes('Verification · ' + label));
    assert.equal(visible.includes('Excluded from correctness scoring'),label !== 'Textbook confirmed');
    if (status) assert.ok(visible.includes('Published answer · ' + published));
    else assert.match(visible,/Units unavailable/);
  }
  const source = item(page,'chart-source');
  assert.equal(await source.getByRole('img').count(),0);
  assert.match(await source.innerText(),/Scale could not be confirmed/);
  await preview(page,source,5,true);
});

test('one supported gap beside an unresolved gap keeps the source score and makes no external requests', async t => {
  const chapter = await measurement(t,{prepare:false});
  const file = name => path.join(chapter.draft,name);
  const inventory = JSON.parse(await fs.readFile(file('inventory.json'),'utf8'));
  inventory.gaps = ['temperature','pressure'].map(id => ({
    id,readingId:'reading-measurement',description:'Effect of ' + id + '?',critical:true
  }));
  await fs.writeFile(file('inventory.json'),JSON.stringify(inventory));
  const frozen = path.join(chapter.root,'new-reference.json');
  await run('freeze',file('inventory.json'),frozen);
  await fs.copyFile(frozen,file('reference.json'));
  const response = {gapId:'temperature',title:'Supplied reference',url:'https://example.org/sample',
    supported:true,text:'Heating can change volume.'};
  await fs.writeFile(file('decision.json'),JSON.stringify({approved:true,webEnabled:true,responses:[response]}));
  await sign(chapter.draft,chapter.pdf);
  await run('prepare',chapter.draft,chapter.pdf,chapter.folder);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const external = [];
  page.on('request',request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  await page.goto(appURL);
  await openMeasurement(page,chapter);
  const report = await page.locator('.package-report').innerText();
  assert.match(report,/2\/2 · 100%/);
  assert.match(report,/Effect of temperature\? · Web supplement/);
  assert.match(report,/Effect of pressure\? · Unresolved/);
  assert.match(report,/Unresolved gaps · 1\/2/);
  assert.equal(await page.getByRole('link',{name:response.title}).getAttribute('href'),response.url);
  assert.deepEqual(external,[]);
});

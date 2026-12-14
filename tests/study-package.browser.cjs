'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {appURL, browserProfile, textbook, waitForBook} = require('./helpers.cjs');
const {desk} = require('./notebook-helpers.cjs');
const {choosePackage, copyPackage, pdf} = require('./package-helpers.cjs');

test('a fresh Desk accepts a package folder and separate source without opening a textbook', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.getByRole('button', {name:'Open study package'}).click();
  const dialog = page.getByRole('dialog', {name:'Open study package'});
  assert.equal(await dialog.getByLabel('Package folder').isVisible(), true);
  assert.equal(await dialog.getByLabel('Matching PDF').isVisible(), true);
  await dialog.getByRole('button', {name:'Cancel'}).click();
  assert.equal(await page.locator('#desk-content').isVisible(), false);
  assert.equal(await page.locator('#attach').isEnabled(), true);
});

test('Seminar opens directly, keeps the gap visible and checks recall against the original PDF', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await choosePackage(page);
  const reading = page.locator('#package-reading');
  await reading.getByRole('heading',{name:'Discussion',exact:true}).waitFor();
  const text = await page.locator('#package-workspace').innerText();
  assert.match(text, /Mention/i);
  assert.match(text, /Definition unavailable/);
  assert.match(text, /What does thermal lag mean\?/);
  assert.match(text, /No definitions or reusable formulas to score/);
  assert.doesNotMatch(text, /%/);
  const answer = reading.getByText('It asks for an explanation and gives none.',{exact:true});
  assert.equal(await answer.isVisible(),false);
  await reading.getByRole('button',{name:'Reveal answer'}).click();
  assert.equal(await answer.isVisible(),true);
  await reading.getByRole('button',{name:'Hide answer'}).click();
  assert.equal(await answer.isVisible(),false);
  const citation = reading.getByRole('link',{name:/Explain thermal lag.*PDF p. 1/});
  await citation.click();
  const preview = page.locator('#position-dialog');
  await preview.locator('canvas:visible').waitFor();
  assert.equal(await preview.locator('#position-page').inputValue(),'1');
  assert.equal(await preview.locator('#position-apply').isVisible(),false);
  await preview.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await citation.isVisible(),true);
});

test('the outline opens before reading bodies and a damaged sibling leaves the verified reading usable', async t => {
  const folder = await copyPackage(t,true);
  await fs.writeFile(path.join(folder,'readings/other.json'),'{');
  const file = path.join(folder,'readings/discussion.json');
  const reading = JSON.parse(await fs.readFile(file,'utf8'));
  reading.evidence[0].box = [0.12,0.15,0.7,0.26];
  await fs.writeFile(file,JSON.stringify(reading));
  const {url,directory} = await desk(t);
  const context = await (await browserProfile(t))();
  await context.setOffline(false);
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.readingsOpened = [];
    for (const method of ['text','arrayBuffer','stream']) {
      const original = File.prototype[method];
      File.prototype[method] = function(...args) {
        if (this.webkitRelativePath.includes('/readings/')) window.readingsOpened.push(this.name);
        return original.apply(this,args);
      };
    }
  });
  await page.goto(url);
  const reads = () => page.evaluate(() => window.readingsOpened);
  await choosePackage(page,folder);
  const picker = page.locator('#package-selection');
  await picker.getByRole('button',{name:'Discussion'}).waitFor();
  assert.match(await picker.innerText(),/Provisional · Explore changes in temperature/);
  assert.deepEqual(await reads(),[]);
  await picker.getByRole('button',{name:'Discussion'}).click();
  const article = page.locator('#package-reading');
  await article.waitFor();
  assert.deepEqual(await reads(),['discussion.json']);
  assert.match(await article.innerText(),/The slide asks you to explain thermal lag/);
  await article.getByRole('button',{name:'Reveal answer'}).click();
  await page.locator('#package-outline').getByRole('button',{name:'More'}).click();
  await page.locator('#package-reading-status:not(:empty)').waitFor();
  assert.match(await page.locator('#package-reading-status').innerText(),/other.json/);
  assert.deepEqual(await reads(),['discussion.json','other.json']);
  assert.equal(await article.getByRole('button',{name:'Hide answer'}).isVisible(),true);
  await article.getByRole('link',{name:/Explain thermal lag/}).click();
  await page.locator('#position-region:visible').waitFor();
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await page.getByLabel('Bookshelf',{exact:true}).isVisible(),false);
  assert.deepEqual(await fs.readdir(directory),[]);
  await page.reload();
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  assert.equal(await page.locator('#desk-content').isVisible(),false);
});

test('a supplied supplement preserves the gap and score without contacting the cited website', async t => {
  const folder = await copyPackage(t,true);
  const reportPath = path.join(folder,'report.json');
  const report = JSON.parse(await fs.readFile(reportPath,'utf8'));
  report.research.decision = 'supplemented';
  report.gaps.push(
    {id:'measurement',readingId:'discussion',description:'How is the delay measured?',critical:true},
    {id:'other-gap',readingId:'other',description:'What else affects timing?',critical:true}
  );
  await fs.writeFile(reportPath,JSON.stringify(report));
  const file = path.join(folder,'readings/discussion.json');
  const reading = JSON.parse(await fs.readFile(file,'utf8'));
  const url = 'https://example.org/thermal-lag';
  reading.sections[0].items[0].explanation = 'This question asks about a delay.';
  reading.supplements.push({gapId:'meaning',title:'Example reference',text:'An earlier change may take time to appear.',url});
  await fs.writeFile(file,JSON.stringify(reading));
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const external = [];
  page.on('request',request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  await page.goto(appURL);
  await choosePackage(page,folder);
  await page.locator('#package-selection').getByRole('button',{name:'Discussion'}).click();
  const workspace = page.locator('#package-workspace');
  await workspace.getByRole('heading',{name:'Web supplement'}).waitFor();
  const text = await workspace.innerText();
  assert.match(text,/Source evidence/);
  assert.match(text,/AI explanation · This question asks about a delay/);
  assert.doesNotMatch(text,/Definition unavailable/);
  assert.match(text,/No definitions or reusable formulas to score/);
  assert.match(text,/What does thermal lag mean\?/);
  assert.match(text,/An earlier change may take time to appear/);
  const supplement = workspace.locator('section').filter({has:page.getByRole('heading',{name:'Web supplement'})});
  assert.match(await supplement.innerText(),/What does thermal lag mean\?/);
  assert.doesNotMatch(await supplement.innerText(),/How is the delay measured\?/);
  const gaps = workspace.locator('.package-report li');
  assert.match(await gaps.filter({hasText:'How is the delay measured?'}).innerText(),/Unresolved/);
  assert.doesNotMatch(await gaps.filter({hasText:'What else affects timing?'}).innerText(),/Unresolved/);
  assert.equal(await workspace.getByRole('link',{name:'Example reference'}).getAttribute('href'),url);
  assert.deepEqual(external,[]);
});

test('corrupt UTF-8 cannot silently change reading text', async t => {
  const folder = await copyPackage(t);
  const file = path.join(folder,'readings/discussion.json');
  const bytes = await fs.readFile(file);
  bytes[bytes.indexOf('Thermal lag')] = 0xff;
  await fs.writeFile(file,bytes);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await choosePackage(page,folder);
  await page.waitForFunction(() => !document.querySelector('#package-dialog').open ||
    !document.querySelector('#package-submit').disabled);
  assert.match(await page.locator('#package-status').textContent(),/discussion.json.*UTF-8/);
  assert.equal(await page.locator('#package-reading').isVisible(),false);
});

async function delaySibling(page) {
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function() {
      const result = await read.call(this);
      if (this.name === 'other.json') await new Promise(resolve => { window.resumeRead = resolve; });
      return result;
    };
  });
}

test('cancelling a slow replacement preserves the slide and the textbook shelf remains independent', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(appURL);
  await choosePackage(page);
  const reading = page.locator('#package-reading');
  await reading.getByRole('button',{name:'Reveal answer'}).click();
  await delaySibling(page);
  await choosePackage(page,await copyPackage(t,true));
  await page.locator('#package-selection').getByRole('button',{name:'More'}).click();
  await page.waitForFunction(() => Boolean(window.resumeRead));
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.resumeRead());
  await reading.getByRole('link',{name:/Explain thermal lag/}).click();
  await page.locator('#position-preview canvas:visible').waitFor();
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await reading.getByRole('button',{name:'Hide answer'}).isVisible(),true);

  const mechanics = textbook('Mechanics.pdf','Momentum',[' helps us describe motion.', ' is mass times velocity.']);
  await page.locator('#attach').setInputFiles(mechanics);
  await waitForBook(page,'Mechanics');
  assert.equal(await reading.isVisible(),false);
  await page.locator('#reading-position').click();
  await page.locator('#position-preview canvas:visible').waitFor();
  assert.equal(await page.locator('#position-apply').isVisible(),true);
  await page.getByRole('button',{name:'Close reading position'}).click();
  await choosePackage(page);
  await reading.waitFor();
  await page.locator('#attach').setInputFiles({
    name:'Damaged.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-invalid')
  });
  await page.getByText(/could not be read as a PDF/i).waitFor();
  assert.equal(await reading.isVisible(),true);
  assert.equal(await page.locator('#book-shelf').inputValue(),'');
  await page.locator('#book-folder').setInputFiles(path.dirname(pdf));
  await page.locator('#book-shelf option').filter({hasText:'Seminar.pdf'}).waitFor({state:'attached'});
  assert.equal(await page.locator('#book-shelf').inputValue(),'');
  await page.locator('#book-shelf').selectOption({label:'Mechanics'});
  await waitForBook(page,'Mechanics');
  assert.equal(await page.getByRole('button',{name:'Notebook',exact:true}).isVisible(),true);
  assert.deepEqual(errors,[]);
});

test('issued PDF links stay usable and share one URL across package and textbook imports', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await choosePackage(page);
  const citation = page.locator('#package-reading a[data-item]');
  const url = await citation.getAttribute('href');
  await page.locator('#attach').setInputFiles(pdf);
  await waitForBook(page,'Seminar');
  await page.getByRole('button',{name:'Reading position'}).click();
  await page.locator('#position-preview canvas:visible').waitFor();
  assert.equal(await page.evaluate(async href => (await fetch(href)).status,url),200);
  assert.equal(await page.locator('#position-open-pdf').getAttribute('href'),url);
  await page.getByRole('button',{name:'Close reading position'}).click();
  await choosePackage(page);
  assert.equal(await citation.getAttribute('href'),url);
});

test('returning from a citation stays in the reading where the learner opened it', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const folder = await copyPackage(t,true);
  await page.goto(appURL);
  await choosePackage(page,folder);
  await page.locator('#package-selection').getByRole('button',{name:'Discussion'}).click();
  const reading = page.locator('#package-reading');
  await reading.waitFor();
  await delaySibling(page);
  await page.locator('#package-outline').getByRole('button',{name:'More'}).click();
  await page.waitForFunction(() => Boolean(window.resumeRead));
  await reading.getByRole('link',{name:/Explain thermal lag/}).click();
  await page.locator('#position-preview canvas:visible').waitFor();
  await page.evaluate(() => window.resumeRead());
  await page.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await reading.locator('h1').innerText(),'Discussion');
});

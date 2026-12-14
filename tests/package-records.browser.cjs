'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {appURL, browserProfile, textbook} = require('./helpers.cjs');
const {choosePackage,copyPackage,pdf} = require('./package-helpers.cjs');

const note = 'Try a warm room and a cold wall.\nCheck <why> the wall warms slowly.';
const status = page => page.locator('#package-records [data-passage-state]').innerText();

async function openSlide(page,folder,source) {
  await choosePackage(page,folder,source);
  await page.locator('#package-dialog').waitFor({state:'hidden'});
}

async function reopen(launch,folder) {
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await openSlide(page,folder);
  return page;
}

async function openCitation(page, link) {
  await link.click();
  await page.locator('#position-preview canvas:visible').waitFor();
  assert.match(await page.locator('#position-status').innerText(), /page 1\b/i);
  await page.getByRole('button',{name:'Close reading position'}).click();
}

async function saveNote(page, text) {
  const records = page.locator('#package-records');
  await records.getByRole('textbox').fill(text);
  await records.getByRole('button',{name:'Save note'}).click();
  await records.getByText(text,{exact:true}).waitFor();
}

async function revise(folder, file, change) {
  const location = path.join(folder,file);
  const data = JSON.parse(await fs.readFile(location,'utf8'));
  change(data);
  await fs.writeFile(location,JSON.stringify(data));
}

async function openChapter(page, folder) {
  await choosePackage(page,folder);
  await page.locator('#package-selection').getByRole('button',{name:'Discussion',exact:true}).click();
  await page.locator('#package-dialog').waitFor({state:'hidden'});
}

test('Seminar restores an explicitly saved note, its citation and passage status after restart', {timeout:60000}, async t => {
  const launch = await browserProfile(t);
  let page = await reopen(launch);
  assert.equal(await status(page), 'Unread');
  await page.getByRole('button',{name:'Reveal answer'}).click();
  assert.equal(await status(page), 'Unread');
  await openCitation(page,page.getByRole('link',{name:/Check the source/}));
  assert.equal(await status(page), 'Visited');
  await saveNote(page,note);
  await page.locator('#package-records textarea').fill('Do not save this draft');
  await page.context().close();

  page = await reopen(launch);
  const records = page.locator('#package-records');
  assert.equal(await records.locator('textarea').inputValue(), '');
  assert.equal(await records.locator('.package-record p').textContent(), note);
  assert.equal(await status(page), 'Visited');
  await openCitation(page,records.locator('.package-record').getByRole('button'));
  await records.getByRole('button',{name:'Mark as read'}).click();
  assert.equal(await status(page), 'Read');
  await page.context().close();

  page = await reopen(launch);
  assert.equal(await status(page), 'Read');
  assert.equal(await page.locator('#package-records .package-record').count(), 1);
});

test('revisions keep exact matches, defer sibling records and retain old citations for review', {timeout:60000}, async t => {
  const folder = await copyPackage(t,true);
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const records = page.locator('#package-records');
  const review = records.locator('.package-review');
  const discussion = 'readings/discussion.json';
  async function openMore() {
    await page.locator('#package-outline').getByRole('button',{name:'More',exact:true}).click();
    await page.locator('#package-reading').getByRole('heading',{name:'More',exact:true}).waitFor();
  }
  await revise(folder,discussion,reading => {
    reading.evidence.push({id:'region',label:'Slide heading',page:1,box:[0.1,0.1,0.9,0.3]});
    reading.sections[0].items.push({id:'title',kind:'mention',title:'Heading',evidenceId:'region'});
  });
  await page.goto(appURL);
  await openChapter(page,folder);
  await saveNote(page,note);
  await openCitation(page,page.locator('#package-reading a[data-evidence="prompt"]').first());
  await records.getByRole('button',{name:'Mark as read'}).click();
  await records.getByRole('combobox').selectOption({index:1});
  await saveNote(page,'Heading note');
  await openMore();
  await saveNote(page,'Sibling note');
  await openCitation(page,page.locator('#package-reading a[data-evidence="prompt"]').first());

  await revise(folder,'book.json',book => book.revision++);
  await revise(folder,'chapters/course.json',course => course.readings.reverse());
  await revise(folder,discussion,reading => {
    reading.sections[0].items.reverse();
    reading.evidence[1].box = [0.1,0.4,0.9,0.5];
    reading.evidence[0].id = reading.selfChecks[0].evidenceId = reading.sections[0].items[1].evidenceId = 'renamed';
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    await openChapter(page,folder);
    assert.equal(await status(page),'Read');
    assert.equal(await records.getByText(note,{exact:true}).count(),1);
    assert.equal(await records.getByText('Sibling note').count(),0);
    assert.equal(await review.getByText('Heading note').count(),1);
    await openCitation(page,review.getByRole('button',{name:/Slide heading/}));
  }
  await openMore();
  await records.getByText('Sibling note').waitFor();
  assert.equal(await status(page),'Visited');

  await revise(folder,'book.json',book => book.revision++);
  await revise(folder,'chapters/course.json',course => course.readings.shift());
  await revise(folder,discussion,reading => { reading.evidence[0].match = 'thermal lag.'; });
  await openChapter(page,folder);
  assert.equal(await status(page),'Unread');
  assert.equal(await review.getByText('Sibling note').count(),1);
  assert.equal(await review.getByText(note,{exact:true}).count(),1);
  assert.match(await review.innerText(),/Read/);
  await openCitation(page,review.getByRole('button',{name:/Explain thermal lag/}).first());
  assert.equal(await status(page),'Unread');
});

test('a shared citation, a page label or ambiguous evidence cannot transfer a different item’s records', {timeout:60000}, async t => {
  const folder = await copyPackage(t);
  const discussion = 'readings/discussion.json';
  await revise(folder,discussion,reading => {
    reading.sections[0].items.push({id:'second',kind:'mention',title:'Second mention',evidenceId:'prompt'});
    reading.evidence.push({id:'weak',label:'Slide',page:1},{id:'extra',label:'Phrase',page:1,match:'thermal lag'});
  });
  const page = await reopen(await browserProfile(t),folder);
  const records = page.locator('#package-records');
  const review = records.locator('.package-review');
  await openCitation(page,page.locator('#package-reading a[data-evidence="prompt"]').nth(1));
  for (const [index,text] of ['Second mention note','Page note','Phrase note'].entries()) {
    await records.getByRole('combobox').selectOption({index:index+1});
    await saveNote(page,text);
  }
  await openSlide(page,folder);
  assert.equal(await status(page),'Visited');
  assert.equal(await records.locator('.package-record').count(),3);
  assert.equal(await review.isVisible(),false);

  await revise(folder,'book.json',book => book.revision++);
  await revise(folder,discussion,reading => {
    reading.sections[0].items[1].id = 'different';
    reading.evidence.push({...reading.evidence[2],id:'also'});
  });
  await openSlide(page,folder);
  assert.equal(await status(page),'Unread');
  assert.equal(await review.locator('.package-record').count(),4);
});

test('a repeated phrase without a region cannot transfer a note to another revision', {timeout:30000}, async t => {
  const folder = await copyPackage(t);
  const source = textbook('Waves.pdf','Wave',[' motion. Wave pattern.',' in a fluid.']);
  await revise(folder,'book.json',book => {
    book.source = {pages:2, sha256:createHash('sha256').update(source.buffer).digest('hex')};
  });
  await revise(folder,'readings/discussion.json',reading => {
    reading.evidence[0] = {id:'prompt',page:1,label:'Wave',match:'Wave'};
  });
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await openSlide(page,folder,source);
  await saveNote(page,'Check the first occurrence.');
  await revise(folder,'book.json',book => book.revision++);
  await openSlide(page,folder,source);
  assert.equal(await page.locator('.package-review .package-record').count(),1);
});

test('invalid replacements preserve the working source and records, a different fingerprint starts fresh', {timeout:60000}, async t => {
  const page = await reopen(await browserProfile(t));
  const records = page.locator('#package-records');
  await saveNote(page,note);
  await openCitation(page,page.locator('#package-reading a[data-evidence="prompt"]').first());
  const buffer = Buffer.concat([await fs.readFile(pdf),Buffer.from('\n')]);
  const other = {name:'Seminar.pdf',mimeType:'application/pdf',buffer};
  for (const [file,change,error] of [
    [null,null,/matching original PDF/i],
    ['book.json',book => { book.format = 'study-package/v2'; },/supported study package/i],
    ['book.json',book => { book.reading.id = ''; },/reading outline/i],
    ['readings/discussion.json',reading => { reading.evidence[0].page = 99; },/PDF page/i]
  ]) {
    const folder = await copyPackage(t);
    if (file) await revise(folder,file,change);
    await choosePackage(page,folder,file ? pdf : other);
    await page.locator('#package-status').filter({hasText:error}).waitFor();
    await page.locator('#package-cancel').click();
    assert.equal(await status(page),'Visited');
    await openCitation(page,records.locator('.package-record').getByRole('button'));
    await openSlide(page);
    assert.equal(await status(page),'Visited');
    assert.equal(await records.locator('.package-record p').textContent(),note);
  }
  const folder = await copyPackage(t);
  await revise(folder,'book.json',book => { book.source.sha256 = createHash('sha256').update(buffer).digest('hex'); });
  await openSlide(page,folder,other);
  assert.equal(await status(page),'Unread');
  assert.equal(await records.locator('.package-record').count(),0);
});

test('notes from another window keep the current draft, and a failed save leaves it available', {timeout:60000}, async t => {
  const first = await reopen(await browserProfile(t));
  const second = await first.context().newPage();
  await second.goto(appURL);
  await openSlide(second);
  const records = second.locator('#package-records');
  await records.getByRole('textbox').fill('Keep this draft');
  await saveNote(first,note);
  await records.getByText(note,{exact:true}).waitFor({timeout:4000});
  assert.equal(await records.getByRole('textbox').inputValue(),'Keep this draft');
  await second.evaluate(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage disabled for test', 'SecurityError'); }
    });
  });
  await records.getByRole('button',{name:'Save note'}).click();
  assert.match(await records.getByRole('status').innerText(),/could not be saved/);
  assert.equal(await records.getByRole('textbox').inputValue(),'Keep this draft');
  await second.close();
  await first.bringToFront();
  await openSlide(first);
  assert.equal(await first.locator('#package-records .package-record p').textContent(),note);
});

'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFile} = require('node:child_process');
const runNode = require('node:util').promisify(execFile);
const fs = require('node:fs/promises');
const path = require('node:path');
const {desk} = require('./notebook-helpers.cjs');
const {browserProfile,appURL,textbook,waitForBook} = require('./helpers.cjs');

const physics = textbook('Physics.pdf','Momentum',[' is a measure of motion.',' is used in a collision.']);
const psychology = textbook('Psychology.pdf','Discrimination',[' is a learned response to a specific cue.',' differs from generalization.']);
async function openBook(page, file) {
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(file);
  await waitForBook(page, file.name.replace('.pdf',''));
  await page.locator('#notebook-tab').click();
  await page.locator('#nb-entry-title').waitFor();
}
const button = (page,name) => page.getByRole('button',{name,exact:true});

test('Codex reads the book, writes the approved explanation and Desk restores it by book', {timeout:90000}, async t => {
  const {url,directory} = await desk(t);
  const cli = async (...args) => {
    const result = await runNode(process.execPath,[path.resolve(__dirname,'../desk-notes.cjs'),...args],{
      env:{...process.env,DESK_PORT:new URL(url).port}
    });
    return JSON.parse(result.stdout);
  };
  const context = await (await browserProfile(t))();
  await context.setOffline(false);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await openBook(page,physics);
  const bookId = await page.locator('#book-shelf').inputValue();
  const disk = async () => JSON.parse(await fs.readFile(path.join(directory,bookId+'.json'),'utf8'));
  const first = (await disk()).entries.find(e => e.groupIndex === 0 && e.title.toLowerCase() === 'momentum');
  const selectMomentum = () => page.locator('button[data-nb-select="'+first.id+'"]').click();
  await selectMomentum();
  await button(page,'Edit explanation').click();
  await page.locator('[name=explanation]').fill('My explanation');
  // A failed write leaves the draft available and the prior disk revision intact.
  await page.route('**/api/notebooks/*', route => route.fulfill({status:500,contentType:'application/json',body:'{"error":"Disk full"}'}),{times:1});
  await button(page,'Save explanation').click();
  await page.getByText('Disk full',{exact:true}).waitFor();
  assert.equal(await page.locator('[name=explanation]').inputValue(),'My explanation');
  assert.equal((await disk()).edits[first.id],undefined);
  await button(page,'Save explanation').click();
  await page.getByText('Explanation saved.').waitFor();
  await button(page,'Add idea').click();
  await page.locator('[name=idea]').fill('Remember direction');
  await button(page,'Save idea').click();
  await page.getByText('Idea saved.').waitFor();
  await button(page,'Set goal').click();
  await page.locator('.nb-goal [name=goal]').fill('Explain with a short example.');
  await button(page,'Save goal').click();
  await page.getByText('Study goal saved.').waitFor();
  const [book] = await cli('books');
  assert.equal(book.digest,bookId);
  const found = await cli('find',bookId,'Momentum');
  assert.ok(found.matches.some(entry => entry.id === first.id));
  const contextForChat = await cli('read',bookId,first.id);
  assert.equal(contextForChat.explanation,'My explanation');
  assert.equal(contextForChat.goal,'Explain with a short example.');
  assert.ok(contextForChat.evidence.some(anchor => anchor.page === 1));
  const editFile = path.join(directory,'chat-edit.json');
  await fs.writeFile(editFile,JSON.stringify({...contextForChat.editTemplate,text:'My chat explanation'}));
  await cli('apply',editFile);
  await assert.rejects(cli('apply',editFile),/notebook changed/);
  assert.equal((await disk()).edits[first.id].explanation,'My chat explanation');
  await page.reload();
  await waitForBook(page,'Physics');
  await page.locator('#notebook-tab').click();
  await selectMomentum();
  await page.getByText('My chat explanation',{exact:true}).waitFor();

  await button(page,'Notebook file').click();
  const exportedContext = page.waitForEvent('download');
  await button(page,'Export concept for chat').click();
  const chat = JSON.parse(await fs.readFile(await (await exportedContext).path(),'utf8'));
  assert.deepEqual(chat,await cli('read',bookId,first.id));
  await page.locator('[data-nb-import]').setInputFiles({name:'chat-edit.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({...chat.editTemplate,type:'idea',text:'One more idea from chat'}))});
  await page.getByText('One more idea from chat',{exact:true}).waitFor();

  const download = page.waitForEvent('download');
  await button(page,'Export notebook').click();
  const backupFile = await (await download).path();
  const backup = await fs.readFile(backupFile);
  const file = {name:'export.json',mimeType:'application/json',buffer:backup};
  await openBook(page,psychology);
  await button(page,'Notebook file').click();
  await page.locator('[data-nb-import]').setInputFiles(file);
  await page.locator('.nb-status').filter({hasText:'different textbook'}).waitFor();
  assert.equal(await page.getByText('Remember direction',{exact:true}).count(),0);
  await button(page,'Add concept').click();
  await page.locator('[name=name]').fill('A personal concept');
  await page.locator('[name=newText]').fill('My psychology note');
  await button(page,'Save concept').click();
  await page.getByText('Concept saved.').waitFor();
  await page.locator('#book-shelf').selectOption(bookId);
  await waitForBook(page,'Physics');
  await page.locator('#notebook-tab').click();
  await selectMomentum();
  await page.getByText('Remember direction',{exact:true}).waitFor();
  assert.equal(await page.getByText('A personal concept',{exact:true}).count(),0);
  await button(page,'Notebook file').click();
  await page.locator('[data-nb-import]').setInputFiles(file);
  await page.getByText('Notebook imported.').waitFor();
  const saved = await disk();
  assert.deepEqual(saved.edits[first.id].ideas,['Remember direction','One more idea from chat']);
  assert.equal(saved.edits[first.id].explanation,'My chat explanation');
  await page.reload();
  await waitForBook(page,'Physics');
  await page.locator('#notebook-tab').click();
  await selectMomentum();
  await page.getByText('My chat explanation',{exact:true}).waitFor();
  await page.getByText('Textbook evidence',{exact:true}).click();
  assert.match(await page.locator('.nb-detail blockquote a').first().getAttribute('href'),/#page=1$/);
  assert.deepEqual(errors,[]);
});

test('static desk restores the notebook offline from IndexedDB', {timeout:45000}, async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await openBook(page,psychology);
  await button(page,'Add idea').click();
  await page.locator('[name=idea]').fill('Offline thought');
  await button(page,'Save idea').click();
  await page.getByText('Idea saved.').waitFor();
  await page.reload();
  await waitForBook(page,'Psychology');
  await page.locator('#notebook-tab').click();
  await page.getByText('Offline thought').waitFor();
});

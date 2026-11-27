const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rmdir, unlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { appURL, browserProfile, textbook, waitForBook } = require('./helpers.cjs');

const mechanics = () => textbook('Mechanics.pdf', 'Momentum', [
  ' helps us describe motion.', ' is the product of mass and velocity.'
]);
const energy = () => textbook('Energy.pdf', 'Energy', [
  ' changes in this experiment.', ' remains useful in this calculation.'
]);

async function ready(page, title) {
  await waitForBook(page,title);
}

async function finishOpening(page, context) {
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  const [popup] = await Promise.all([
    context.waitForEvent('page'), page.getByRole('link', { name: 'Read p. 1', exact: true }).click()
  ]);
  await popup.close();
  await page.getByRole('button', { name: 'Finish and continue', exact: true }).click();
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
}

test('the empty desk opens a folder book on demand and reopens saved books from the shelf', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'study-shelf-'));
  const fixtures = [mechanics(), energy(), {name:'notes.txt', buffer:Buffer.from('Not a textbook.')}];
  t.after(async () => {
    for (const file of fixtures) await unlink(path.join(directory,file.name));
    await rmdir(directory);
  });
  await Promise.all(fixtures.map(file=>writeFile(path.join(directory,file.name),file.buffer)));
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  const navigation = page.getByRole('navigation', {name:'Workspace'});
  const shelf = page.getByLabel('Bookshelf', {exact:true});
  const importer = page.getByLabel('Open textbook PDF', {exact:true});
  await page.getByText('Open textbook PDF', {exact:true}).waitFor();
  assert.equal(await navigation.isVisible(),false);
  assert.equal(await page.getByLabel('Study goal').isVisible(),false);
  assert.equal(await shelf.isVisible(),false);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await importer.setInputFiles({name:'Broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-test')});
  await page.getByText(/could not be read as a PDF/i).waitFor();
  assert.equal(await navigation.isVisible(),false);

  await page.getByLabel('Open textbook folder', {exact:true}).setInputFiles(directory);
  await shelf.waitFor();
  assert.equal(await navigation.isVisible(),false);
  assert.deepEqual((await shelf.getByRole('option').allTextContents()).slice(1).sort(),['Energy.pdf','Mechanics.pdf']);
  await shelf.selectOption({label:'Mechanics.pdf'});
  await ready(page,'Mechanics');
  await page.locator('.book-group summary').first().click();
  assert.match(await page.locator('.chapter-summary').first().innerText(),/Momentum helps us describe motion\./);
  await finishOpening(page,context);

  await shelf.selectOption({label:'Energy.pdf'});
  await ready(page,'Energy');
  await page.reload();
  await ready(page,'Energy');
  assert.deepEqual((await shelf.getByRole('option').allTextContents()).slice(1).sort(),['Energy','Mechanics']);
  await shelf.selectOption({label:'Mechanics'});
  await ready(page,'Mechanics');
  await page.getByRole('button',{name:'Reading route',exact:true}).click();
  assert.equal(await page.locator('.reading .state').innerText(),'Read');
});

test('a damaged saved index is rebuilt from its PDF without losing reading progress', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(mechanics());
  await ready(page, 'Mechanics');
  await finishOpening(page, context);

  for (const damage of ['empty', 'page-fields', 'page-gap', 'section-range', 'link-reference', 'link-gap', 'link-position', 'previous-version']) {
    await page.evaluate(async damage => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('study-assistant-books', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const get = key => new Promise((resolve, reject) => {
          const request = db.transaction('pdfs').objectStore('pdfs').get(key);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const digest = await get('active-book');
        const key = 'book-index/' + BookIndex.version + '/' + digest;
        const index = await get(key);
        if (damage === 'empty') { index.pages = []; index.groups = []; index.links = []; }
        if (damage === 'page-fields') index.pages[0].terms = null;
        if (damage === 'page-gap') { delete index.pages[1]; index.readable = 1; }
        if (damage === 'section-range') index.groups[0].sections[0].end = index.pages.length + 1;
        if (damage === 'link-reference') index.links[0].to = 'missing-section';
        if (damage === 'link-gap') delete index.links[0];
        if (damage === 'link-position') index.links[0].toPosition = index.pages[index.links[0].toPage - 1].text.length;
        if (damage === 'previous-version') index.version = BookIndex.version - 1;
        await new Promise((resolve, reject) => {
          const tx = db.transaction('pdfs', 'readwrite');
          tx.objectStore('pdfs').put(index, key);
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    }, damage);

    await page.reload();
    await ready(page, 'Mechanics');
    await page.getByRole('button', { name: 'Reading route', exact: true }).click();
    assert.equal(await page.locator('.reading .state').innerText(), 'Read');
    await page.getByRole('button', { name: 'Whole book', exact: true }).click();
    await page.getByLabel('Search all pages').fill('momentum');
    assert.equal(await page.locator('#book-results .hits li').count(), 2);
    await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  }
  await page.reload();
  await ready(page, 'Mechanics');
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
  assert.deepEqual(errors, []);
});

test('an index-cache read failure still lets the learner open another PDF for the session', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(mechanics());
  await ready(page, 'Mechanics');
  await finishOpening(page, context);

  await page.evaluate(() => {
    const originalGet = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function(key) {
      const request = originalGet.call(this, key);
      if (typeof key === 'string' && key.startsWith('book-index/')) {
        queueMicrotask(() => this.transaction.abort());
      }
      return request;
    };
  });
  await page.getByLabel('Open textbook PDF').setInputFiles(energy());
  await ready(page, 'Energy');
  assert.match(await page.locator('#file-status').innerText(), /Available for this session/);
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.match(await page.locator('.reading').innerText(), /Energy changes in this experiment/);
  assert.match(await page.getByRole('link', { name: 'Read p. 1', exact: true }).getAttribute('href'), /^blob:.*#page=1$/);

  await page.reload();
  await ready(page, 'Mechanics');
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
  assert.deepEqual(errors, []);
});

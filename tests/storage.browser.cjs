const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, textbook } = require('./helpers.cjs');

test('session-only reading progress stays with its textbook when browser storage is unavailable', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage is disabled for this test', 'SecurityError'); }
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  assert.equal(await page.locator('#save-status').isVisible(), false);
  const firstBook = textbook('Mechanics.pdf', 'Momentum', [
    ' helps us describe motion.', ' is the product of mass and velocity.'
  ]);
  const secondBook = textbook('Energy.pdf', 'Energy', [
    ' changes during this experiment.', ' remains useful in this calculation.'
  ]);
  async function openBook(file, title) {
    await page.getByLabel('Open textbook PDF').setInputFiles(file);
    await page.waitForFunction(expected => document.querySelector('#book-name').textContent === expected &&
      !document.querySelector('#attach').disabled, title);
    await page.getByRole('button', { name: 'Reading route', exact: true }).click();
    assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  }

  await openBook(firstBook, 'Mechanics');
  assert.match(await page.locator('#save-status').innerText(), /Progress lasts for this session/);
  assert.equal(await page.locator('.reading .state').count(), 0);
  const [popup] = await Promise.all([
    context.waitForEvent('page'), page.getByRole('link', { name: 'Read p. 1', exact: true }).click()
  ]);
  await popup.close();
  await page.getByRole('button', { name: 'Finish and continue', exact: true }).click();
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');

  await openBook(secondBook, 'Energy');
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.equal(await page.locator('#progress-label').innerText(), '0 of 1 passage read');

  await openBook(firstBook, 'Mechanics');
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
  assert.equal(await page.locator('#progress-label').innerText(), '1 of 1 passage read');
  assert.deepEqual(errors, []);
});

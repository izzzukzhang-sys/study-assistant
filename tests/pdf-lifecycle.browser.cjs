const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, textbook, waitForBook } = require('./helpers.cjs');

test('PDF source links survive failed imports and book switches without duplicating same-book URLs', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  const mechanics = textbook('Mechanics.pdf', 'Momentum', [
    ' helps us describe motion.', ' is the product of mass and velocity.'
  ]);
  await page.getByLabel('Open textbook PDF').setInputFiles(mechanics);
  await waitForBook(page);
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  const source = page.getByRole('link', { name: 'Read p. 1', exact: true });
  const sourceURL = await source.getAttribute('href');
  const readSource = url => page.evaluate(async url => {
    try {
      const response = await fetch(url);
      return { status: response.status, header: (await response.text()).slice(0, 8) };
    } catch (error) {
      return { error: error.name };
    }
  }, url);
  const readable = { status: 200, header: '%PDF-1.4' };
  assert.deepEqual(await readSource(sourceURL), readable);

  await page.getByLabel('Open textbook PDF').setInputFiles({
    name: 'Damaged.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-invalid')
  });
  await page.getByText(/could not be read as a PDF/i).waitFor();
  assert.equal(await page.locator('#book-name').innerText(), 'Mechanics');
  assert.deepEqual(await readSource(sourceURL), readable);

  await page.getByLabel('Open textbook PDF').setInputFiles(textbook('Energy.pdf', 'Energy', [
    ' changes during this experiment.', ' is conserved in this calculation.'
  ]));
  await page.waitForFunction(() => !document.querySelector('#attach').disabled &&
    document.querySelector('#book-name').textContent === 'Energy');
  assert.deepEqual(await readSource(sourceURL), readable);
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  const otherURL = await page.getByRole('link', { name: 'Read p. 1', exact: true }).getAttribute('href');
  assert.notEqual(otherURL, sourceURL);
  assert.deepEqual(await readSource(otherURL), readable);

  await page.getByLabel('Open textbook PDF').setInputFiles(mechanics);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled &&
    document.querySelector('#book-name').textContent === 'Mechanics');
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  assert.equal(await source.getAttribute('href'), sourceURL);
  assert.deepEqual(await readSource(sourceURL), readable);
  assert.deepEqual(await readSource(otherURL), readable);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, textbook, waitForBook } = require('./helpers.cjs');

async function openMechanics(context) {
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(textbook('Mechanics.pdf', 'Momentum', [
    ' helps us describe motion.', ' is the product of mass and velocity.'
  ]));
  await waitForBook(page);
  return page;
}

async function readingChoices(page) {
  return {
    goal: await page.getByLabel('Study goal').inputValue(),
    start: await page.getByLabel('Starting point').inputValue(),
    route: await page.locator('.route').innerText()
  };
}

test('following a term search explores another chapter without replacing the reading goal', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await openMechanics(context);
  const opening = page.locator('.book-group').first();
  await opening.locator('summary').click();
  await opening.getByRole('button', { name: 'Chapter 1 Motion', exact: true }).click();
  const original = await readingChoices(page);
  assert.doesNotMatch(await page.locator('.reading').innerText(), /Recommended next|From the PDF|Unread/i);
  assert.ok(await page.getByRole('heading', {name:'Trace a term across the book',exact:true}).isVisible());

  await page.getByRole('button', { name: 'momentum', exact: true }).click();
  assert.equal(await page.getByLabel('Search all pages').inputValue(), 'momentum');
  const result = page.locator('#book-results').getByRole('button', { name: 'Chapter 2 Systems', exact: true });
  await result.focus();
  await result.press('Enter');
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 2 Systems');
  assert.deepEqual(await readingChoices(page), original);
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'passage-title');
  assert.ok(await page.getByRole('button', { name: 'Return to next passage', exact: true }).isVisible());

  const [popup] = await Promise.all([
    context.waitForEvent('page'), page.getByRole('link', { name: 'Read p. 2', exact: true }).click()
  ]);
  await popup.close();
  await page.getByRole('button', { name: 'Finish and continue', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.deepEqual(await readingChoices(page), original);
  await page.reload();
  await waitForBook(page);
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  assert.deepEqual(await readingChoices(page), original);

  // Selecting a chapter from Contents still deliberately changes the study goal.
  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  const destination = page.locator('.book-group').last();
  await destination.locator('summary').click();
  assert.match(await destination.locator('li > span').textContent(), /Read$/);
  await destination.getByRole('button', { name: 'Chapter 2 Systems', exact: true }).click();
  assert.notEqual(await page.getByLabel('Study goal').inputValue(), original.goal);
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 2 Systems');
});

test('background reading progress keeps the search field and sort control usable by keyboard', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await openMechanics(context);
  const second = await context.newPage();
  await second.goto(appURL);
  await waitForBook(second);

  const search = page.getByLabel('Search all pages');
  await search.fill('momntum');
  await search.press('Home');
  for (let step = 0; step < 3; step++) await search.press('ArrowRight');
  assert.equal(await search.evaluate(input => input.selectionStart), 3);
  const [popup] = await Promise.all([
    context.waitForEvent('page'), second.getByRole('link', { name: 'Read p. 1', exact: true }).click()
  ]);
  await popup.close();
  await page.waitForFunction(() => document.querySelector('.book-group li span').textContent.endsWith('Visited'));
  await page.bringToFront();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'book-search');
  assert.deepEqual(await search.evaluate(input => [input.selectionStart, input.selectionEnd]), [3, 3]);
  await page.keyboard.type('e');
  assert.equal(await search.inputValue(), 'momentum');
  assert.ok(await page.getByText('2 matching pages', { exact: true }).isVisible());

  const sort = page.getByLabel('Search order');
  await sort.selectOption('page');
  await sort.focus();
  await second.getByRole('button', { name: 'Finish and continue', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.book-group li span').textContent.endsWith('Read'));
  await page.bringToFront();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'search-order');
  assert.equal(await sort.inputValue(), 'page');
});

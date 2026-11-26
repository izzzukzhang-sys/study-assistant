const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, cfaPDF, browserProfile, waitForBook } = require('./helpers.cjs');

test('recovering practice history offers a fresh check and requires review after a fresh miss', { timeout: 120000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  const ready = () => waitForBook(page);
  await ready();
  await page.evaluate(() => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    const attempt = (id, time, session, correct = true) => ({
      id, time, session, correct, unaided: true, explanation: 'Stored calculation feedback.'
    });
    localStorage.setItem(prefix + 'goal', 'portfolio');
    localStorage.setItem(prefix + 'start/portfolio', 'fundamentals');
    localStorage.setItem(prefix + 'read/present', '1');
    localStorage.setItem(prefix + 'visited/present', '1');
    localStorage.setItem(prefix + 'practice/reviewed', '1');
    localStorage.setItem(prefix + 'practice/discounting', JSON.stringify([
      {...attempt('single-payment', 100, '50-original'), correct: 'damaged'},
      attempt('compare-payments', 110, '50-original'),
      attempt('project-payment', 210, '200-original-check', false),
      attempt('single-payment', 310, '300-recovery')
    ]));
    sessionStorage.setItem('study-practice-session', '400-recovery-check');
  });
  await page.reload();
  await ready();
  assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
  assert.ok(await page.getByText('A project costs 500 today and pays 605 in two years.', { exact: false }).isVisible());
  await page.getByRole('button', { name: '105', exact: true }).click();
  await page.getByText('Review the discounting example before continuing to NPV.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Finish discounting review', exact: true }).isVisible());
  await page.reload();
  await ready();
  assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
  assert.equal(await page.locator('.reading .state').innerText(), 'Read');
  await page.getByRole('button', { name: 'Finish discounting review', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  await page.reload();
  await ready();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  await page.locator('.worked-list summary').click();
  await page.getByRole('row').filter({ hasText: '71–72' }).getByRole('button', { name: 'Present value' }).click();
  assert.ok(await page.getByText('Discounting review completed.', { exact: false }).isVisible());
  assert.equal(await page.getByRole('button', { name: 'Finish discounting review', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
});

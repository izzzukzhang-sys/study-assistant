// Run with Playwright available to Node. The app itself has no dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir, homedir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('a reader can reopen the desk and their attached edition at the next unfinished passage', async () => {
  const profile = await mkdtemp(path.join(tmpdir(), 'study-desk-browser-'));
  const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
  const pdf = process.env.CFA_BOOK1_PDF || path.join(homedir(), 'Desktop/Study Assistant/CFA level 1/CFA 2027 Level I Schweser Notes Book 1.pdf');
  const launch = () => chromium.launchPersistentContext(profile, {
    executablePath: process.env.STUDY_CHROME,
    headless: true,
    offline: true,
    args: ['--disable-background-networking', '--disable-component-update']
  });
  let context;
  try {
    context = await launch();
    let page = await context.newPage();
    await page.goto(url);
    assert.equal(await page.locator('#passage-title').innerText(), 'Money-weighted return');
    await page.getByLabel('Starting point').selectOption('fundamentals');
    assert.equal(await page.locator('a[data-visit]').count(), 0);
    await page.getByRole('button', { name: /View connection evidence.*inferred/ }).first().click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.match(await page.locator(':focus').getAttribute('aria-label'), /View connection evidence/);
    await page.getByLabel('Choose your Book 1 PDF').setInputFiles(pdf);
    await page.getByText('Using your saved copy.', { exact: true }).waitFor();
    const source = page.getByRole('link', { name: 'Read pp. 71–72' });
    assert.match(await source.getAttribute('href'), /^blob:.*#page=71$/);
    const second = await context.newPage();
    await second.goto(url);
    await second.getByRole('button', { name: 'Book checklist' }).click();
    const [popup] = await Promise.all([context.waitForEvent('page'), source.click({button:'middle'})]);
    await popup.close();
    const visitedRow = second.getByRole('row').filter({ hasText: '71–72' });
    await visitedRow.getByRole('cell', { name:'Visited', exact:true }).waitFor();
    await page.reload();
    assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
    await page.getByRole('button', { name: 'Finish and continue' }).click();
    await context.close();
    context = await launch();
    page = await context.newPage();
    await page.goto(url);
    assert.equal(await page.getByLabel('Starting point').inputValue(), 'fundamentals');
    assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
    await page.getByText('Using your saved copy.', { exact: true }).waitFor();
    assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
    await page.getByRole('button', { name: 'Book checklist' }).click();
    const row = page.getByRole('row').filter({ hasText: '71–72' });
    assert.equal(await row.getByRole('cell').last().innerText(), 'Read');
    await page.locator('#attach').setInputFiles({name:'Other.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-test')});
    await page.getByText(/Choose the original 2027/).waitFor();
    await page.getByRole('button',{name:'Concept map',exact:true}).click();
    assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
    await page.getByLabel('Study goal').selectOption('valuation');
    assert.equal(await page.locator('#passage-title').innerText(), 'Income return');
    await page.setViewportSize({width:375,height:750});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  } finally {
    if (context) await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

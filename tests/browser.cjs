// Run with Playwright available to Node. The app itself has no dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir, homedir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// Minimal two-page text PDF without an outline, exercising the chapter-heading fallback.
function otherTextbook() {
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>'];
  for (const [i,title] of ['Chapter 1 Motion','Chapter 2 Systems'].entries()) {
    const stream='BT /B 18 Tf 40 740 Td ('+title+') Tj 0 -30 Td /B 12 Tf (Momentum) Tj /R 12 Tf ('+
      (i ? ' is conserved here. Sample <em>text</em>.' : ' is the product of mass and velocity.')+') Tj ET';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /B 7 0 R /R 8 0 R >> >> /Contents '+(4+i*2)+' 0 R >>',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body='%PDF-1.4\n'; const offsets=[0];
  for (const [i,o] of objects.entries()) { offsets.push(body.length); body+=(i+1)+' 0 obj\n'+o+'\nendobj\n'; }
  const xref=body.length;
  body+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return {name:'Mechanics.pdf',mimeType:'application/pdf',buffer:Buffer.from(body)};
}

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
    await page.getByLabel('Open textbook PDF').setInputFiles(pdf);
    async function ready(p) {
      await p.waitForFunction(()=>!document.querySelector('#attach').disabled && !document.querySelector('#file-status').textContent.includes('Open a textbook to index'),{},{timeout:90000});
      assert.match(await p.locator('#file-status').innerText(),/^504 pages indexed/);
    }
    await ready(page);
    assert.equal(await page.locator('.book-group summary').filter({hasText:/Reading \d+ /}).count(),26);
    const finalReading=page.locator('.book-group').filter({has:page.locator('summary',{hasText:'Reading 26 Business Models'})});
    await finalReading.locator('summary').click();
    assert.ok(await finalReading.getByRole('button',{name:/Module 26\.1/}).isVisible());
    await page.getByLabel('Search all pages').fill('dividend yield');
    assert.ok(await page.locator('#book-results').getByRole('link',{name:'PDF p. 19',exact:true}).isVisible());
    await page.getByRole('button',{name:'Concept map',exact:true}).click();
    const source = page.getByRole('link', { name: 'Read pp. 71–72' });
    assert.match(await source.getAttribute('href'), /^blob:.*#page=71$/);
    const second = await context.newPage();
    await second.goto(url);
    await ready(second);
    await second.getByRole('button', { name: 'Whole book' }).click();
    await second.locator('.worked-list summary').click();
    const [popup] = await Promise.all([context.waitForEvent('page'), source.click({button:'middle'})]);
    await popup.close();
    const visitedRow = second.getByRole('row').filter({ hasText: '71–72' });
    await visitedRow.getByRole('cell', { name:'Visited', exact:true }).waitFor();
    await page.reload();
    await ready(page);
    assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
    await page.getByRole('button', { name: 'Finish and continue' }).click();
    await context.close();
    context = await launch();
    page = await context.newPage();
    await page.goto(url);
    await ready(page);
    assert.equal(await page.getByLabel('Starting point').inputValue(), 'fundamentals');
    assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
    assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
    await page.getByRole('button', { name: 'Whole book' }).click();
    await page.locator('.worked-list summary').click();
    const row = page.getByRole('row').filter({ hasText: '71–72' });
    assert.equal(await row.getByRole('cell').last().innerText(), 'Read');
    await row.getByRole('button', {name:'Present value'}).click();
    await page.getByRole('button', {name:'110', exact:true}).click();
    await page.getByText('Review this calculation. Divide 110', {exact:false}).waitFor();
    await page.getByRole('button', {name:'300', exact:true}).click();
    await page.getByRole('button', {name:'200 now', exact:true}).click();
    await page.getByText('Two correct applications recorded.', {exact:false}).waitFor();
    const later = await context.newPage();
    await later.goto(url);
    await ready(later);
    assert.equal(await later.locator('#passage-title').innerText(), 'Present value');
    await later.getByRole('button', {name:'105', exact:true}).click();
    await later.getByText('Review the discounting example before continuing to NPV.').waitFor();
    await later.getByRole('button', {name:'Finish discounting review'}).click();
    assert.equal(await later.locator('#passage-title').innerText(), 'Net present value');
    await later.close();

    await page.locator('#attach').setInputFiles({name:'Other.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-test')});
    await page.getByText(/could not be read as a PDF/i).waitFor();
    await page.getByRole('button',{name:'Concept map',exact:true}).click();
    assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
    await page.getByLabel('Study goal').selectOption('valuation');
    assert.equal(await page.locator('#passage-title').innerText(), 'Income return');
    await page.setViewportSize({width:375,height:750});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#attach').setInputFiles(otherTextbook());
    await page.getByText(/^2 pages indexed/).waitFor();
    assert.equal(await page.locator('#book-name').innerText(),'Mechanics');
    assert.equal(await page.getByLabel('Study goal').locator('option').count(),2);
    await page.getByLabel('Search all pages').fill('momentum');
    assert.ok(await page.getByText('2 matching pages').isVisible());
    assert.equal(await page.locator('#book-results em').count(),0);
    await page.getByLabel('Search all pages').fill('');
    await page.locator('.book-group summary').last().click();
    await page.locator('.book-group').last().getByRole('button').first().click();
    assert.equal(await page.locator('#passage-title').innerText(),'Chapter 2 Systems');
    await page.getByRole('button',{name:/View connection evidence/}).first().click();
    assert.equal(await page.locator('.evidence blockquote').count(),2);
    assert.equal(await page.locator('.evidence a').last().getAttribute('href').then(s=>s.split('#')[1]),'page=2');
    await page.reload();
    await page.getByText(/^2 pages indexed/).waitFor();
    assert.equal(await page.locator('#passage-title').innerText(),'Chapter 2 Systems');
    // Recreate the previous release's saved state: only the Book 1 blob was indexed by digest.
    await page.evaluate(async()=>{
      const db=await new Promise(resolve=>{const r=indexedDB.open('study-assistant-books',1);r.onsuccess=()=>resolve(r.result);});
      await new Promise(resolve=>{
        const tx=db.transaction('pdfs','readwrite'), store=tx.objectStore('pdfs');
        store.delete('active-book'); store.delete('book-index/'+BookIndex.version+'/'+BookSource.digest);
        tx.oncomplete=resolve;
      });
      db.close();
    });
    await page.reload();
    await ready(page);
    assert.equal(await page.locator('.book-group summary').filter({hasText:/Reading \d+ /}).count(),26);
    assert.equal(await page.getByLabel('Study goal').inputValue(),'valuation');
  } finally {
    if (context) await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, waitForBook } = require('./helpers.cjs');

function ambiguousTextbook() {
  const content = 'BT /R 12 Tf 40 740 Td (Momentum changes in this unlabelled passage.) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 6 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /R 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Outlines /First 7 0 R /Last 7 0 R /Count 3 >>',
    '<< /Title (Applications) /Parent 6 0 R /First 8 0 R /Last 9 0 R /Count 2 /Dest [3 0 R /Fit] >>',
    '<< /Title (Background) /Parent 7 0 R /Next 9 0 R /Dest [3 0 R /Fit] >>',
    '<< /Title (Calculation) /Parent 7 0 R /Prev 8 0 R /Dest [3 0 R /Fit] >>'
  ];
  return pdfFile('Unlabelled passages.pdf', objects);
}

function pdfFile(name, objects) {
  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(body.length);
    body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = body.length;
  body += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(body) };
}

function unicodeTextbook() {
  const content = 'BT /R 12 Tf 40 740 Td (Istanbul is a city.) Tj ET';
  const mapping = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap ' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def ' +
    '/CMapName /StudyUnicode def /CMapType 2 def ' +
    '1 begincodespacerange <00> <FF> endcodespacerange ' +
    '2 beginbfrange <00> <48> <0000> <4A> <FF> <004A> endbfrange ' +
    '1 beginbfchar <49> <0130> endbfchar ' +
    'endcmap CMapName currentdict /CMap defineresource pop end end';
  const stream = value => '<< /Length ' + value.length + ' >>\nstream\n' + value + '\nendstream';
  return pdfFile('Unicode geography.pdf', [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /R 5 0 R >> >> /Contents 4 0 R >>',
    stream(content),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>',
    stream(mapping)
  ]);
}

test('PDF-only search results open their source by mouse and keyboard without assigning reading progress', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(ambiguousTextbook());
  await waitForBook(page);
  const originalGoal = await page.getByLabel('Study goal').inputValue();
  await page.getByLabel('Search all pages').fill('momentum');
  const result = page.locator('#book-results').getByRole('link', { name: 'PDF p. 1', exact: true });
  assert.equal(await result.getAttribute('data-visit'), null);
  assert.match(await result.getAttribute('href'), /^blob:.*#page=1$/);
  assert.equal(await page.locator('#book-results').getByRole('button').count(), 0);

  for (const activation of ['mouse', 'keyboard']) {
    if (activation === 'keyboard') await result.focus();
    const [popup] = await Promise.all([
      context.waitForEvent('page', { timeout: 5000 }),
      activation === 'mouse' ? result.click() : result.press('Enter')
    ]);
    await popup.close();
    assert.equal(await page.getByLabel('Search all pages').inputValue(), 'momentum');
    assert.equal(await page.getByLabel('Study goal').inputValue(), originalGoal);
    assert.deepEqual(await page.locator('.book-group li > span').allTextContents(), ['p. 1 · Unread', 'p. 1 · Unread']);
  }
  assert.deepEqual(errors, []);
});

test('search keeps the original Unicode query when case conversion would change its letters', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(unicodeTextbook());
  await waitForBook(page);
  const search = page.getByLabel('Search all pages');
  await search.fill('city');
  assert.match(await page.locator('#book-results').innerText(), /İstanbul is a city/);
  await search.fill('İstanbul');
  assert.ok(await page.getByText('1 matching page', { exact: true }).isVisible());
  assert.match(await page.locator('#book-results').innerText(), /İstanbul is a city/);
  await page.getByLabel('Search order').selectOption('page');
  assert.ok(await page.getByText('1 matching page', { exact: true }).isVisible());
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, waitForBook } = require('./helpers.cjs');

function continuationBook(neighborDefinition = false) {
  const nextHeading = neighborDefinition ? '1.2 Definition' : '1.2 Energy';
  const lines = [
    [['B', '1.1 Background'], ['R', neighborDefinition ? 'Use momentum in this worked example.' : 'Begin with a worked example of motion.']],
    [['R', neighborDefinition ? 'Continue the worked calculation.' : 'Apply momentum to this continuing calculation.'],
      ['B', nextHeading], ['R', neighborDefinition ? 'Momentum is the product of mass and velocity.' : 'Consider a different quantity in the next example.']],
    [['B', 'Momentum'], ['R', neighborDefinition ? 'Further worked examples follow.' : 'Momentum is the product of mass and velocity.']]
  ];
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 11 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>'
  ];
  for (const [index, page] of lines.entries()) {
    const content = 'BT 40 740 Td ' + page.map(([font, text], row) =>
      (row ? '0 -30 Td ' : '') + '/' + font + ' 12 Tf (' + text + ') Tj').join(' ') + ' ET';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /B 9 0 R /R 10 0 R >> >> /Contents ' + (4 + index * 2) + ' 0 R >>',
      '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'
    );
  }
  objects.push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Outlines /First 12 0 R /Last 15 0 R /Count 4 >>',
    '<< /Title (Applications) /Parent 11 0 R /Next 15 0 R /First 13 0 R /Last 14 0 R /Count 2 /Dest [3 0 R /Fit] >>',
    '<< /Title (1.1 Background) /Parent 12 0 R /Next 14 0 R /Dest [3 0 R /Fit] >>',
    '<< /Title (' + nextHeading + ') /Parent 12 0 R /Prev 13 0 R /Dest [5 0 R /Fit] >>',
    '<< /Title (Momentum) /Parent 11 0 R /Prev 12 0 R /Dest [7 0 R /Fit] >>'
  );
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
  return { name: 'Continuing passages.pdf', mimeType: 'application/pdf', buffer: Buffer.from(body) };
}

test('a continued passage remains searchable and citable before a later heading on the next PDF page', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(continuationBook());
  await waitForBook(page);
  await page.getByLabel('Search all pages').fill('continuing calculation');
  const result = page.locator('#book-results');
  assert.ok(await result.getByRole('link', { name: 'PDF p. 2', exact: true }).isVisible());
  const passage = result.getByRole('button', { name: '1.1 Background', exact: true });
  assert.equal(await passage.count(), 1, 'The continuation belongs to the preceding outlined passage');
  await passage.click();
  assert.equal(await page.locator('#passage-title').innerText(), '1.1 Background');
  assert.ok(await page.getByRole('link', { name: 'Read pp. 1–2', exact: true }).isVisible());
  const explanation = page.locator('.explanation').filter({ has: page.locator('summary strong', { hasText: 'momentum' }) });
  assert.equal(await explanation.count(), 1);
  assert.match(await explanation.locator('blockquote').first().innerText(), /momentum to this continuing calculation/);
  assert.match(await explanation.getByRole('link', { name: 'Open use · PDF p. 2', exact: true }).getAttribute('href'), /#page=2$/);
});

test('a neighboring section still offers its explanation on the continued passage boundary page', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(continuationBook(true));
  await waitForBook(page);
  const contents = page.locator('.book-group').first();
  await contents.locator('summary').click();
  await contents.getByRole('button', { name: '1.1 Background', exact: true }).click();
  assert.ok(await page.getByRole('link', { name: 'Read pp. 1–2', exact: true }).isVisible());
  const explanation = page.locator('.explanation').filter({ has: page.locator('summary strong', { hasText: 'momentum' }) });
  assert.equal(await explanation.count(), 1, 'A separately owned section remains an explanation source on a shared page');
  assert.match(await explanation.locator('blockquote').first().innerText(), /Use momentum in this worked example/);
  assert.match(await explanation.locator('blockquote').last().innerText(), /Momentum is the product of mass and velocity/);
  const source = explanation.getByRole('link', { name: 'Open use · PDF p. 1', exact: true });
  const destination = explanation.getByRole('link', { name: 'Read explanation · PDF p. 2', exact: true });
  assert.equal(await source.getAttribute('data-visit'), 'section-0-0');
  assert.equal(await destination.getAttribute('data-visit'), 'section-0-1');
  assert.match(await destination.getAttribute('href'), /#page=2$/);
  assert.equal(await page.locator('#passage-title').innerText(), '1.1 Background');
});

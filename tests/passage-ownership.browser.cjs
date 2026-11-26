const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, waitForBook } = require('./helpers.cjs');

function sharedPageTextbook(ambiguous = false) {
  const pdfString = value => value.replace(/[\\()]/g, '\\$&');
  const content = lines => 'BT 40 740 Td ' + lines.map(([font, text], index) =>
    (index ? '0 -24 Td ' : '') + '/' + font + ' 12 Tf (' + pdfString(text) + ') Tj'
  ).join(' ') + ' ET';
  const firstPage = content([
    ['B', '1.1 Background'],
    ['R', 'Earlier background marker. We mention momentum in a sketch.'],
    ['R', 'The background compares several ways to describe an object.'],
    ['R', 'These opening details introduce the setting of the exercise.'],
    ['R', 'The next example considers a separate part of the argument.'],
    ['R', 'This paragraph finishes the earlier background discussion.'],
    ['R', 'The numerical work below has its own heading and context.'],
    ['B', ambiguous ? 'Unlabeled continuation' : '1.2 Calculation'],
    ['R', 'Later calculation marker. Momentum determines the trajectory here.']
  ]);
  const secondPage = content([
    ['B', 'Momentum'],
    ['R', 'Momentum is the product of mass and velocity.']
  ]);
  const stream = body => '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 9 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /B 7 0 R /R 8 0 R >> >> /Contents 4 0 R >>',
    stream(firstPage),
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /B 7 0 R /R 8 0 R >> >> /Contents 6 0 R >>',
    stream(secondPage),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Outlines /First 10 0 R /Last 13 0 R /Count 5 >>',
    '<< /Title (Applications) /Parent 9 0 R /Next 13 0 R /First 11 0 R /Last 12 0 R /Count 2 /Dest [3 0 R /Fit] >>',
    '<< /Title (1.1 Background) /Parent 10 0 R /Next 12 0 R /Dest [3 0 R /Fit] >>',
    '<< /Title (1.2 Calculation) /Parent 10 0 R /Prev 11 0 R /Dest [3 0 R /Fit] >>',
    '<< /Title (Definitions) /Parent 9 0 R /Prev 10 0 R /First 14 0 R /Last 14 0 R /Count 1 /Dest [5 0 R /Fit] >>',
    '<< /Title (Momentum) /Parent 13 0 R /Dest [5 0 R /Fit] >>'
  ];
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
  return { name: ambiguous ? 'Ambiguous sections.pdf' : 'Shared page sections.pdf', mimeType: 'application/pdf', buffer: Buffer.from(body) };
}

async function openBook(t, ambiguous = false) {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(sharedPageTextbook(ambiguous));
  await waitForBook(page);
  return page;
}

async function choices(page) {
  return {
    goal: await page.getByLabel('Study goal').inputValue(),
    start: await page.getByLabel('Starting point').inputValue()
  };
}

test('search and term-link evidence identify the later section on a shared PDF page', { timeout: 60000 }, async t => {
  const page = await openBook(t);
  assert.equal(await page.locator('.book-group').count(), 2);
  const original = await choices(page);
  await page.getByLabel('Search all pages').fill('trajectory');
  assert.ok(await page.getByText('1 matching page', { exact: true }).isVisible());
  const results = page.locator('#book-results');
  assert.equal(await results.getByRole('button', { name: '1.1 Background', exact: true }).count(), 0);
  await results.getByRole('button', { name: '1.2 Calculation', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), '1.2 Calculation');
  assert.deepEqual(await choices(page), original);
  assert.match(await page.locator('.reading').innerText(), /Later calculation marker/);
  assert.doesNotMatch(await page.locator('.reading').innerText(), /Earlier background marker/);

  await page.getByRole('button', { name: /View connection evidence: 1\.2 Calculation/ }).click();
  const evidence = page.locator('.map .evidence');
  assert.equal(await evidence.locator('blockquote').count(), 2);
  const citation = evidence.getByRole('link', { name: '1.2 Calculation · p. 1', exact: true });
  assert.match(await citation.getAttribute('href'), /#page=1$/);
  const use = await evidence.locator('blockquote').first().innerText();
  assert.match(use, /Later calculation marker\. Momentum determines the trajectory here/);
  assert.doesNotMatch(use, /Earlier background marker/);
  assert.match(await evidence.locator('blockquote').last().innerText(), /Momentum is the product of mass and velocity/);
});

test('an ambiguous shared-page heading keeps the PDF result without assigning the wrong passage', { timeout: 60000 }, async t => {
  const page = await openBook(t, true);
  const original = await choices(page);
  await page.getByLabel('Search all pages').fill('trajectory');
  const results = page.locator('#book-results');
  const source = results.getByRole('link', { name: 'PDF p. 1', exact: true });
  assert.ok(await source.isVisible());
  assert.match(await source.getAttribute('href'), /#page=1$/);
  assert.equal(await results.getByRole('button').count(), 0);
  assert.match(await results.innerText(), /Later calculation marker/);
  assert.deepEqual(await choices(page), original);
});

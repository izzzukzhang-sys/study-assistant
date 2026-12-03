'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {browserProfile, waitForBook} = require('./helpers.cjs');
const {desk} = require('./notebook-helpers.cjs');

async function mixedTextbook(page) {
  const [readable, unreadable] = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1050;
    canvas.height = 1400;
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'black';
    context.font = 'bold 49px Arial';
    context.fillText('Chapter 2 Energy', 75, 125);
    context.font = '36px Arial';
    context.fillText('Kinetic energy is the energy of motion.', 75, 206);
    context.fillText('The speed of an object affects its energy.', 75, 258);
    const readable = canvas.toDataURL('image/jpeg', 0.93).split(',')[1];

    context.fillStyle = '#dededc';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#cececb';
    for (let row = 0; row < 36; row++) context.fillRect(70, 85 + row * 32, 730 + row % 5 * 35, 5);
    const unreadable = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
    return [readable, unreadable];
  });

  const stream = (data, properties = '') => {
    const bytes = Buffer.from(data);
    return Buffer.concat([
      Buffer.from('<< /Length ' + bytes.length + ' ' + properties + ' >>\nstream\n'),
      bytes,
      Buffer.from('\nendstream')
    ]);
  };
  const image = data => stream(Buffer.from(data, 'base64'),
    '/Type /XObject /Subtype /Image /Width 1050 /Height 1400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode');
  const scannedPage = (contents, pixels) => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] ' +
    '/Resources << /XObject << /Scan ' + pixels + ' 0 R >> >> /Contents ' + contents + ' 0 R >>';
  const textPage = contents => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] ' +
    '/Resources << /Font << /F 13 0 R >> >> /Contents ' + contents + ' 0 R >>';
  const text = (title, lines) => stream('BT /F 20 Tf 42 730 Td (' + title + ') Tj /F 14 Tf ' +
    lines.map(line => '0 -26 Td (' + line + ') Tj').join(' ') + ' ET');
  const paintScan = () => stream('q 600 0 0 800 0 0 cm /Scan Do Q');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R 8 0 R 11 0 R] /Count 4 >>',
    textPage(4), text('Chapter 1 Motion', [
      'Vector is a quantity with both direction and magnitude.',
      'Learning objective: Calculate kinetic energy.'
    ]),
    scannedPage(6, 7), paintScan(), image(readable),
    scannedPage(9, 10), paintScan(), image(unreadable),
    textPage(12), text('Chapter 3 Variables', [
      'Mass is the amount of matter in an object.',
      'Kinetic energy depends on mass.',
      'Use the kinetic energy equation:',
      'E = m v^2 / 2'
    ]),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  const parts = [Buffer.from('%PDF-1.4\n')];
  let length = parts[0].length;
  const offsets = [];
  for (const [index, data] of objects.entries()) {
    const object = Buffer.concat([Buffer.from((index + 1) + ' 0 obj\n'), Buffer.from(data), Buffer.from('\nendobj\n')]);
    offsets.push(length);
    parts.push(object);
    length += object.length;
  }
  parts.push(Buffer.from('xref\n0 ' + (offsets.length + 1) + '\n0000000000 65535 f \n' +
    offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (offsets.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + length + '\n%%EOF'));
  return {name: 'Motion and energy.pdf', mimeType: 'application/pdf', buffer: Buffer.concat(parts)};
}

async function chatExport(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

test('recover scanned evidence locally and export reading help before and after the book is checked', {timeout: 90000}, async t => {
  const {url} = await desk(t);
  const launch = await browserProfile(t);
  const context = await launch();
  await context.setOffline(false);
  const outside = [], ocrRequests = [];
  context.on('request', request => {
    const requestURL = new URL(request.url());
    if (['http:', 'https:'].includes(requestURL.protocol) && requestURL.origin !== url) outside.push(requestURL.href);
    if (requestURL.origin === url && requestURL.pathname.startsWith('/ocr/')) ocrRequests.push(requestURL.pathname);
  });
  const page = await context.newPage();
  await page.goto(url);
  const ocrGate = Promise.withResolvers();
  await page.route('**/ocr/tesseract.esm.min.js', async route => {
    await ocrGate.promise;
    await route.continue();
  });
  try {
    await page.getByLabel('Open textbook PDF').setInputFiles(await mixedTextbook(page));
    const preview = page.getByRole('region', {name: 'Textbook import'});
    await preview.getByText('1 of 4 PDF pages checked.', {exact: true}).waitFor();
    await preview.getByText('Export a concept for chat', {exact: true}).click();
    await preview.getByRole('searchbox', {name: 'Search checked pages'}).fill('kinetic energy');
    await preview.getByRole('button', {name: 'Find concepts'}).click();
    const partial = await chatExport(page, preview.getByRole('button', {name: 'Export kinetic energy for chat', exact: true}));
    assert.ok(partial.evidence.some(source => source.page === 1 && /Calculate kinetic energy/i.test(source.quote)));
    assert.equal(partial.definition.kind, 'gap');
    assert.equal(partial.searchCoverage.extractionRunning, true);
    assert.deepEqual(partial.searchCoverage.unchecked, [2, 3, 4]);
    assert.deepEqual(partial.searchCoverage.unverified, []);
    assert.deepEqual(partial.equations, []);
    assert.deepEqual(partial.conceptRelationships, []);
  } finally {
    ocrGate.resolve();
  }
  await waitForBook(page, 'Motion and energy');

  async function find(term, number, open = false) {
    await page.getByRole('searchbox', {name: 'Search all pages'}).fill(term);
    const source = page.getByRole('link', {name: 'PDF p. ' + number, exact: true});
    await source.waitFor();
    assert.match(await source.getAttribute('href'), new RegExp('#page=' + number + '$'));
    if (open) {
      const [pdf] = await Promise.all([context.waitForEvent('page'), source.click()]);
      await pdf.close();
    }
    await page.getByRole('searchbox', {name: 'Search all pages'}).clear();
  }
  await find('Vector', 1);
  await find('Kinetic energy', 2, true);
  const chapter = page.locator('.book-group').filter({hasText: 'Chapter 2 Energy'});
  await chapter.locator('summary').click();
  const recovered = chapter.getByText(/Text recovered/);
  const gap = chapter.getByText(/Text unverified/);
  assert.match(await recovered.getByRole('link').getAttribute('href'), /#page=2$/);
  assert.match(await gap.getByRole('link').getAttribute('href'), /#page=3$/);

  await page.locator('#notebook-tab').click();
  await page.getByRole('searchbox', {name: 'Find a concept'}).fill('kinetic energy');
  await page.locator('.nb-list-title').filter({hasText: /^kinetic energy$/i}).first().click();
  await page.getByRole('button', {name: 'Notebook file', exact: true}).click();
  const finished = await chatExport(page, page.getByRole('button', {name: 'Export concept for chat', exact: true}));
  assert.equal(finished.searchCoverage.extractionRunning, false);
  assert.deepEqual(finished.searchCoverage.unchecked, []);
  assert.deepEqual(finished.searchCoverage.unverified, [3]);
  assert.deepEqual(finished.searchCoverage.recovered, [2]);
  assert.equal(finished.definition.kind, 'stated');
  assert.equal(finished.definition.page, 2);
  assert.match(finished.definition.quote, /energy of motion/i);
  assert.ok(finished.conceptRelationships.some(relation => relation.page === 4 && /depends on mass/i.test(relation.quote)));
  assert.ok(finished.equations.some(equation => equation.page === 4 && equation.role === 'reusable' && equation.box.length === 4));

  assert.ok(ocrRequests.includes('/ocr/worker.min.js'));
  const originalRequests = ocrRequests.length;
  await page.reload();
  await waitForBook(page, 'Motion and energy');
  await page.getByRole('button', {name: 'Whole book', exact: true}).click();
  await find('Kinetic energy', 2);
  assert.equal(ocrRequests.length, originalRequests, 'Reopening uses the saved recovery');
  assert.deepEqual(outside, []);
});

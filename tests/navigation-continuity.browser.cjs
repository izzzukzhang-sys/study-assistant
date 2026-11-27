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

test('a reading identity file restores a marked spot and route across independent browser profiles', {timeout:60000}, async t => {
  const {readFile} = require('node:fs/promises');
  const {textbook} = require('./helpers.cjs');
  const file = textbook('Motion.pdf','Momentum',[' changes.',' is conserved.']);
  async function openProfile(pdf) {
    const profile = await (await browserProfile(t))();
    const page = await profile.newPage();
    await page.goto(appURL);
    await page.waitForFunction(() => !document.querySelector('#attach').disabled);
    await page.locator('#attach').setInputFiles(pdf);
    await waitForBook(page);
    return page;
  }
  const origin = await openProfile(file);
  await origin.locator('#map-tab').click();
  await origin.locator('#goal').selectOption('group-1');
  await origin.getByRole('button',{name:'Reading position',exact:true}).click();
  const preview = origin.locator('#position-preview');
  await preview.locator('canvas:visible').waitFor();
  await preview.focus();
  await preview.press('ArrowRight');
  const downloadReady = origin.waitForEvent('download');
  await origin.getByText('Export identity file',{exact:true}).click();
  const exported = await downloadReady;
  const bytes = await readFile(await exported.path());
  assert.ok(bytes.length < 1024);
  const mark = JSON.parse(bytes);
  assert.deepEqual(mark.point,[0.51,0.5]);
  assert.equal(mark.page,2);
  const imported = {name:exported.suggestedFilename(),mimeType:'application/json',buffer:bytes};

  const other = await openProfile({...file,name:'Renamed copy.pdf'});
  await other.locator('#reading-position').click();
  await other.getByText('Save and resume',{exact:true}).click();
  const savedLabel = await other.locator('#position-saved').textContent();
  await other.locator('#position-import').setInputFiles({...imported,buffer:Buffer.from(JSON.stringify({...mark,digest:'0'.repeat(64)}))});
  await other.getByText(/Open the same textbook PDF before importing/).waitFor();
  await other.locator('#position-import').setInputFiles(imported);
  await other.getByText(/Imported page 2/).waitFor();
  assert.equal(await other.locator('#position-saved').textContent(),savedLabel);
  await other.locator('#position-marker:visible').waitFor();
  assert.equal(await other.locator('#position-marker').evaluate(el=>el.style.left),'51%');
  await other.locator('#position-apply').click();
  await other.getByRole('button',{name:'Close reading position'}).click();
  assert.equal(await other.locator('#goal').inputValue(),'group-1');
  assert.equal(await other.locator('#passage-title').innerText(),'Chapter 2 Systems');
  await other.reload();
  await waitForBook(other);
  await other.locator('#reading-position').click();
  await other.locator('#position-marker:visible').waitFor();
  assert.equal(await other.locator('#position-page').inputValue(),'2');

  // A second tab advances independently while the original preview stays open.
  const newer = await other.context().newPage();
  await newer.goto(appURL);
  await waitForBook(newer);
  await newer.locator('#reading-position').click();
  await newer.locator('#position-page').fill('1');
  await newer.locator('#position-page').press('Enter');
  await newer.locator('#position-apply').click();
  await other.locator('#position-apply').click();
  await other.getByText(/local bookmark changed/).waitFor();
  await other.locator('#position-saved').click();
  assert.equal(await other.locator('#position-page').inputValue(),'1');
});

test('readers can export a selectable equation and capture a drawn equation without a text layer', {timeout:60000}, async t => {
  const {readFile} = require('node:fs/promises');
  const {textbook} = require('./helpers.cjs');
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(textbook('Algebra.pdf','Distance',[' = speed x time',' is measured in metres.']));
  await waitForBook(page,'Algebra');
  await page.locator('#map-tab').click();
  await page.getByRole('button',{name:'Extract formulas'}).click();
  const crop = page.locator('.formula-list figure').filter({hasText:/speed x time/});
  await crop.waitFor();
  const download = page.waitForEvent('download');
  await crop.getByRole('button',{name:'Download PNG'}).click();
  const png = await readFile(await (await download).path());
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  await page.locator('#position-dialog form button').click();

  // A plus and an equals sign made of paths. There are no selectable glyphs.
  const drawing = '3 w 75 100 m 95 100 l 85 90 m 85 110 l 105 97 m 124 97 l 105 103 m 124 103 l S';
  const vector = pdfFile('Drawn math.pdf',[
    '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources <<>> /Contents 4 0 R >>',
    '<< /Length '+drawing.length+' >>\nstream\n'+drawing+'\nendstream'
  ]);
  await page.locator('#attach').setInputFiles(vector);
  await waitForBook(page,'Drawn math');
  await page.locator('#map-tab').click();
  await page.getByRole('button',{name:'Extract formulas'}).click();
  await page.getByText(/No automatic matches on this page/).waitFor();
  await page.getByRole('button',{name:'Select formula region'}).click();
  const preview = page.locator('#position-preview canvas');
  const bounds = await preview.boundingBox();
  await preview.click({position:{x:bounds.width*.30,y:bounds.height*.40}});
  await preview.click({position:{x:bounds.width*.70,y:bounds.height*.60}});
  const selected = page.locator('.formula-list figure').filter({hasText:'Selected formula · PDF p. 1'});
  assert.ok(await selected.locator('canvas').evaluate(el => {
    const bytes = el.getContext('2d').getImageData(0,0,el.width,el.height).data;
    return bytes.some((v,i) => i%4===0 && v<50);
  }));
});

'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {appURL,browserProfile,textbook,waitForBook}=require('./helpers.cjs');

function authoredPDF(bookmarks) {
  const pages=[
    ['Contents','Chapter 1 Waves ........... 2','1.1 Propagation ........... 2','1.1.1 Direction ........... 3','1.2 Vacuum ........... 4','Chapter 2 Applications ........... 5'],
    ['Chapter 1 Waves','1.1 Propagation','Wave propagation is the movement of a disturbance.'],
    ['1.1.1 Direction','This section explains the direction of a wave.'],
    ['1.2 Vacuum','This section considers waves in a vacuum.'],
    ['Chapter 2 Applications','Test the direction of a travelling wave.']
  ];
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R'+(bookmarks?' /Outlines 14 0 R':'')+' >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R 9 0 R 11 0 R] /Count 5 >>'
  ];
  for (const [i,lines] of pages.entries()) {
    const stream='BT /R 14 Tf 40 740 Td '+lines.map((line,j)=>(j?'0 -22 Td ':'')+'('+line+') Tj').join(' ')+' ET';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /R 13 0 R >> >> /Contents '+(4+i*2)+' 0 R >>',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  if (bookmarks) objects.push(
    '<< /Type /Outlines /First 15 0 R /Last 19 0 R /Count 5 >>',
    '<< /Title (Chapter 1 Waves) /Parent 14 0 R /First 16 0 R /Last 18 0 R /Next 19 0 R /Count 3 /Dest [5 0 R /Fit] >>',
    '<< /Title (1.1 Propagation) /Parent 15 0 R /First 17 0 R /Last 17 0 R /Next 18 0 R /Count 1 /Dest [5 0 R /Fit] >>',
    '<< /Title (1.1.1 Direction) /Parent 16 0 R /Dest [7 0 R /Fit] >>',
    '<< /Title (1.2 Vacuum) /Parent 15 0 R /Prev 16 0 R /Dest [9 0 R /Fit] >>',
    '<< /Title (Chapter 2 Applications) /Parent 14 0 R /Prev 15 0 R /Dest [11 0 R /Fit] >>'
  );
  let body='%PDF-1.4\n';
  const offsets=[];
  for (const [i,object] of objects.entries()) {
    offsets.push(body.length);
    body+=(i+1)+' 0 obj\n'+object+'\nendobj\n';
  }
  const xref=body.length;
  body+='xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+
    offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return {name:bookmarks?'Wave bookmarks.pdf':'Wave contents.pdf',mimeType:'application/pdf',buffer:Buffer.from(body)};
}

test('Bookshelf opens source and nested bookmarks before extraction finishes, then keeps the chapter open',{timeout:45000},async t=>{
  const context=await (await browserProfile(t))();
  const page=await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
  await page.evaluate(()=>{
    const indexPDF=PDFReader.indexPDF;
    PDFReader.indexPDF=(bytes,progress,preview)=>indexPDF(bytes,progress,async partial=>{
      await preview(partial);
      if (partial.checked===1) await new Promise(resolve=>{window.resumeTextbookImport=resolve;});
    });
  });
  await page.locator('#attach').setInputFiles(authoredPDF(true));
  const preview=page.getByRole('region',{name:'Textbook import'});
  await preview.getByText('1 of 5 PDF pages checked.').waitFor();
  assert.equal(await page.locator('#attach').isDisabled(),true);
  assert.match(await preview.getByRole('link',{name:'Open textbook PDF'}).getAttribute('href'),/#page=1$/);
  assert.match(await preview.locator('summary').filter({hasText:'Opening pages'}).innerText(),/Ready/);
  const chapter=preview.locator('details.book-group').filter({hasText:'Chapter 1 Waves'});
  assert.match(await chapter.locator('summary').innerText(),/Processing/);
  await chapter.locator('summary').click();
  const citation=chapter.locator('li > ul').getByRole('link',{name:'1.1.1 Direction',exact:true});
  assert.match(await citation.getAttribute('href'),/#page=3$/);
  const [pdf]=await Promise.all([context.waitForEvent('page'),citation.click()]);
  await pdf.waitForURL(/#page=3$/);
  await pdf.close();
  await page.evaluate(()=>window.resumeTextbookImport());
  await waitForBook(page,'Wave bookmarks');
  assert.equal(await preview.count(),0);
  const complete=page.locator('#book-groups .book-group').filter({hasText:'Chapter 1 Waves'});
  assert.match(await complete.locator('summary').innerText(),/Ready/);
  assert.notEqual(await complete.getAttribute('open'),null);
  assert.equal(await complete.locator('li > ul a[href$="#page=3"]').count(),1);
});

test('printed contents verify physical destinations and heading fallback displays uncertainty',{timeout:45000},async t=>{
  const page=await (await (await browserProfile(t))()).newPage();
  await page.goto(appURL);
  await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(authoredPDF(false));
  await waitForBook(page,'Wave contents');
  const group=page.locator('#book-groups details').filter({hasText:'Chapter 1 Waves'});
  await group.locator('summary').click();
  assert.doesNotMatch(await group.locator('summary').innerText(),/Estimated/);
  assert.equal(await group.locator('li > ul a[href$="#page=3"]').count(),1);
  await page.locator('#attach').setInputFiles(textbook('Heading fallback.pdf','Momentum',[' is a measure of motion.',' is used in a collision.']));
  await waitForBook(page,'Heading fallback');
  assert.match(await page.locator('#book-groups summary').first().innerText(),/Estimated from headings/);
  assert.match(await page.locator('.field-settings summary').innerText(),/General · v1/);
});

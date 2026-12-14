'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {desk}=require('./notebook-helpers.cjs');
const {appURL,browserProfile,textbook,waitForBook}=require('./helpers.cjs');
const profiles=require('../src/textbook/field-profiles.js');

test('update a field profile, retain existing extraction, then reprocess with saved work',{timeout:60000},async t=>{
  const {url}=await desk(t);
  const context=await (await browserProfile(t))();
  await context.setOffline(false);
  const page=await context.newPage();
  await page.goto(url);
  await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
  const book=textbook('Portfolio exercises.pdf','',[
    'Portfolio variance is a measure of portfolio risk. We calculate portfolio variance using this example.',
    'The allocation calculation uses the initial portfolio weights.'
  ]);
  await page.locator('#attach').setInputFiles(book);
  await waitForBook(page,'Portfolio exercises');
  const settings=page.locator('.field-settings');
  const profileLabel=settings.locator('summary');
  assert.match(await profileLabel.innerText(),/Finance · v1/);
  const original=await page.locator('#book-shelf').inputValue();
  const button=name=>page.getByRole('button',{name,exact:true});
  const showConcept=async()=>{
    await page.locator('#notebook-tab').click();
    await page.getByRole('searchbox',{name:'Find a concept'}).fill('portfolio variance');
    await page.locator('[data-nb-select]').filter({has:page.getByText(/^portfolio variance$/i)}).click();
  };
  const exported=async()=>{
    await button('Notebook file').click();
    const download=page.waitForEvent('download');
    await button('Export notebook').click();
    return JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  };
  const variance=doc=>doc.entries.find(entry=>entry.title.toLowerCase()==='portfolio variance' && entry.groupIndex===0);
  await showConcept();
  await button('Edit explanation').click();
  await page.locator('[name=explanation]').fill('My explanation of portfolio variance');
  await button('Save explanation').click();
  await page.getByText('Explanation saved.').waitFor();
  await button('Add idea').click();
  await page.locator('[name=idea]').fill('Try a second allocation');
  await button('Save idea').click();
  await page.getByText('Idea saved.').waitFor();
  const before=variance(await exported());
  await button('Whole book').click();
  await profileLabel.click();
  const finance={...profiles.builtIn.find(profile=>profile.id==='finance'),version:2,importance:[10,10,65,10,5]};
  await page.locator('#profile-file').setInputFiles({name:'finance-v2.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(finance))});
  await settings.getByText('Finance v2 saved to the archive.').waitFor();
  assert.match(await profileLabel.innerText(),/Finance · v1/);
  await page.reload();
  await waitForBook(page,'Portfolio exercises');
  await button('Whole book').click();
  assert.match(await profileLabel.innerText(),/Finance · v1/);
  await profileLabel.click();
  assert.match(await page.locator('#field-profile option:checked').innerText(),/Finance · v2/);
  await button('Reprocess textbook').click();
  await page.waitForFunction(()=>document.querySelector('.field-settings summary')?.textContent.includes('Finance · v2'));
  await waitForBook(page,'Portfolio exercises');
  await page.reload();
  await waitForBook(page,'Portfolio exercises');
  await showConcept();
  await page.getByText('My explanation of portfolio variance',{exact:true}).waitFor();
  await page.getByText('Try a second allocation',{exact:true}).waitFor();
  const document=await exported();
  const after=variance(document);
  assert.ok(after.importance>before.importance);
  assert.deepEqual(after.profileWeights.importance,finance.importance);
  assert.ok(after.evidence.some(anchor=>anchor.page===1 && /portfolio risk/i.test(anchor.quote)));
  assert.equal(document.edits[after.id].explanation,'My explanation of portfolio variance');

  await page.locator('#attach').setInputFiles(textbook('Portfolio examples.pdf','Covariance',[
    ' is a measure of how two quantities move together.',' affects portfolio variance.'
  ]));
  await waitForBook(page,'Portfolio examples');
  assert.match(await profileLabel.innerText(),/Finance · v2/);
  await page.locator('#book-shelf').selectOption(original);
  await waitForBook(page,'Portfolio exercises');
  assert.match(await profileLabel.innerText(),/Finance · v2/);
});

test('upgrading older indexes and reprocessing keeps progress on the same PDF passage',{timeout:45000},async t=>{
  const page=await (await (await browserProfile(t))()).newPage();
  await page.goto(appURL);
  await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(textbook('Earlier textbook.pdf','Momentum',[
    ' is a measure of motion.',' is used in a collision.'
  ]));
  await waitForBook(page,'Earlier textbook');
  const currentVersion = await page.evaluate(() => whole.version);
  const previousVersions = [4,5,6,7];
  assert.ok(currentVersion > Math.max(...previousVersions));
  async function installPreviousIndex(version) {
    await page.evaluate(async ({version,previousVersions})=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('study-assistant-books',1);
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const active=document.querySelector('#book-shelf').value;
      const current='book-index/'+whole.version+'/'+active;
      const stored=structuredClone(whole);
      const section=stored.groups[0].sections[0];
      const newID='section-40-0';
      for (const link of stored.links) {
        if (link.from===section.id) link.from=newID;
        if (link.to===section.id) link.to=newID;
      }
      section.id=newID;
      stored.version=version;
      if (version===5) {
        stored.profile=FieldProfiles.builtIn.find(profile=>profile.id==='finance');
        stored.generation=3;
      } else {
        delete stored.profile;
        delete stored.generation;
      }
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('pdfs','readwrite');
        const books=tx.objectStore('pdfs');
        books.delete(current);
        for (const oldVersion of previousVersions) books.delete('book-index/'+oldVersion+'/'+active);
        books.put(stored,'book-index/'+version+'/'+active);
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error);
      });
      db.close();
      localStorage.setItem('study-assistant/v1/'+active+'/read/'+newID,'1');
    }, {version,previousVersions});
  }
  for (const version of previousVersions) {
    await installPreviousIndex(version);
    await page.reload();
    await waitForBook(page,'Earlier textbook');
    await page.getByRole('button',{name:'Whole book',exact:true}).click();
    assert.equal(await page.evaluate(()=>whole.version),currentVersion);
    const chapter=page.locator('#book-groups .book-group').first();
    await chapter.locator('summary').click();
    assert.match(await chapter.getByRole('listitem').innerText(),/· Read/);
    if (version===5) {
      assert.equal(await page.evaluate(()=>whole.generation),3);
      assert.match(await page.locator('.field-settings summary').innerText(),/Finance · v1/);
    }
  }
  const settings=page.locator('.field-settings');
  await settings.getByText('Field profile · Earlier import').click();
  await page.getByRole('button',{name:'Reprocess textbook'}).click();
  await page.locator('.field-settings summary').filter({hasText:'General · v1'}).waitFor();
  await waitForBook(page,'Earlier textbook');
  const chapter=page.locator('#book-groups .book-group').first();
  if (await chapter.getAttribute('open')===null) await chapter.locator('summary').click();
  assert.match(await chapter.getByRole('listitem').innerText(),/· Read/);
});

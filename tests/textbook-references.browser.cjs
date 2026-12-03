'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {appURL,browserProfile,textbook,waitForBook}=require('./helpers.cjs');

test('chapter formulas and exercise links open their original pages and preserve the bookmark',{timeout:60000},async t=>{
  const page=await (await (await browserProfile(t))()).newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
  const book=textbook('Applied motion.pdf','',[
    ['Momentum is a measure of motion.','Calculate momentum with this formula:','p = m * v',
      'In this worked example, momentum p = 2 * 3.','Review Questions','1. Calculate momentum.','2. Explain your calculation.'],
    ['Practice Problems','1. A new motion problem.','Answers','1. The answer appears here.']
  ]);
  await page.getByLabel('Open textbook PDF').setInputFiles(book);
  await waitForBook(page,'Applied motion');

  await page.getByRole('button',{name:'Reading position',exact:true}).click();
  const dialog=page.locator('#position-dialog');
  await dialog.locator('canvas:visible').waitFor();
  await dialog.getByRole('button',{name:'Save and resume'}).click();
  const saved=await dialog.locator('#position-saved').innerText();
  await dialog.getByRole('button',{name:'Close reading position'}).click();
  await page.getByRole('button',{name:'Concept map',exact:true}).click();
  await page.getByRole('button',{name:'Reading 1: Chapter 1 Motion'}).click();
  const reading=page.getByRole('region',{name:'Selected reading'});
  await reading.getByText(/^momentum$/i).click();
  const formula=reading.getByRole('region',{name:'Formula references'});
  assert.deepEqual(await formula.getByRole('link').allTextContents(),['Open formula · PDF p. 1']);
  const formulaLink=formula.getByRole('link');
  await formulaLink.press('Enter');
  await dialog.locator('#position-region:visible').waitFor();
  assert.equal(await dialog.locator('#position-page').inputValue(),'1');
  assert.match(await dialog.locator('#position-open-pdf').getAttribute('href'),/#page=1$/);
  await dialog.getByRole('button',{name:'Close reading position'}).click();
  assert.ok(await formulaLink.isVisible());

  await page.getByRole('button',{name:'Exercises',exact:true}).click();
  const panel=page.locator('.textbook-exercises');
  const first=panel.locator('details').filter({hasText:'Chapter 1 Motion'});
  await first.locator('summary').click();
  assert.deepEqual(await first.getByRole('link').allTextContents(),['Review Questions · PDF p. 1','Question 1 · PDF p. 1','Question 2 · PDF p. 1']);
  const second=panel.locator('details').filter({hasText:'Chapter 2 Systems'});
  await second.locator('summary').click();
  assert.deepEqual(await second.getByRole('link').allTextContents(),['Practice Problems · PDF p. 2','Question 1 · PDF p. 2']);
  await second.getByRole('link',{name:'Question 1 · PDF p. 2'}).click();
  await dialog.locator('#position-region:visible').waitFor();
  assert.equal(await dialog.locator('#position-page').inputValue(),'2');
  assert.equal(await dialog.locator('#position-saved').innerText(),saved);
  await dialog.getByRole('button',{name:'Close reading position'}).click();

  // Reproduce an earlier book cache with no exercise links or formula context.
  const bookmark=()=>page.evaluate(()=>load('reading-position'));
  const before=await bookmark();
  await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('study-assistant-books',1);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    try {
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('pdfs','readwrite');
        const store=tx.objectStore('pdfs');
        const request=store.openCursor();
        request.onsuccess=()=>{
          const cursor=request.result;
          if (!cursor) return;
          const key=String(cursor.key);
          if (key.startsWith('textbook-exercises/')) store.delete(key);
          if (key.startsWith('book-index/5/')) {
            const old=cursor.value;
            old.version=4;
            old.pages.forEach(record=>{ record.formulas=record.formulas.map(({box,source,text})=>({box,source,text})); });
            store.put(old,key.replace('/5/','/4/'));
            store.delete(key);
          }
          cursor.continue();
        };
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error);
      });
    } finally { db.close(); }
  });
  await page.reload();
  await waitForBook(page,'Applied motion');
  await page.getByRole('button',{name:'Exercises',exact:true}).click();
  await panel.getByText('Chapter 2 Systems',{exact:true}).click();
  await panel.getByRole('link',{name:'Question 1 · PDF p. 2'}).waitFor();
  assert.equal(await bookmark(),before);
  await page.getByRole('button',{name:'Concept map',exact:true}).click();
  await page.getByRole('button',{name:'Reading 1: Chapter 1 Motion'}).click();
  await reading.getByText(/^momentum$/i).click();
  await formulaLink.click();
  await dialog.locator('#position-region:visible').waitFor();
  assert.equal(await dialog.locator('#position-page').inputValue(),'1');
  assert.deepEqual(errors,[]);
});

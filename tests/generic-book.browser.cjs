// Run with Playwright available to Node. This test does not need a private textbook.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile, textbook } = require('./helpers.cjs');

async function ready(page, title) {
  await page.waitForFunction(expected => document.querySelector('#book-name').textContent === expected &&
    !document.querySelector('#attach').disabled, title);
  assert.equal(await page.locator('#book-name').innerText(), title);
  assert.equal(await page.locator('#attach').isDisabled(), false);
}

async function selectOpeningSection(page) {
  if (!await page.getByRole('heading', {name:'Whole book',exact:true}).isVisible()) {
    await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  }
  const opening = page.locator('.book-group').first();
  if (await opening.getAttribute('open') === null) await opening.locator('summary').click();
  await opening.getByRole('button', { name: 'Chapter 1 Motion', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
}

async function readingChoices(page) {
  return {
    goal: await page.getByLabel('Study goal').inputValue(),
    start: await page.getByLabel('Starting point').inputValue(),
    route: await page.locator('.route').innerText()
  };
}

test('the map uses the selected PDF and follows the bookshelf through a switch and reload', async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  const mapTab = page.getByRole('button',{name:'Concept map',exact:true});
  const map = page.getByRole('region',{name:'Book concept map'});
  const reading = map.getByRole('button',{name:'Reading 1: Chapter 1 Motion'});
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  for (const [book,term] of [['Mechanics','Momentum'],['Thermodynamics','Entropy']]) {
    await page.locator('#attach').setInputFiles(textbook(book+'.pdf',term,[
      ' is a measure used in this chapter.', ' is also used in this second chapter.'
    ]));
    await ready(page,book);
    await mapTab.click();
    const topic = map.getByRole('heading',{name:book,exact:true}).getByRole('button');
    await topic.click();
    assert.equal(await topic.getAttribute('aria-expanded'),'true');
    await reading.click();
    assert.equal(await topic.getAttribute('aria-expanded'),'false');
    const panel = map.getByRole('region',{name:'Selected reading'});
    await panel.locator('summary').filter({hasText:new RegExp('^'+term+'$','i')}).click();
    const detail = panel.locator('details[open]').first();
    assert.match(await detail.innerText(),/measure used in this chapter/);
    assert.match(await detail.getByRole('link',{name:'PDF p. 1',exact:true}).getAttribute('href'),/#page=1$/);
    assert.match(await detail.getByRole('link',{name:/Chapter 2 Systems/}).getAttribute('href'),/#page=2$/);
  }
  assert.doesNotMatch(await map.textContent(),/Momentum|Returns and valuation/i);
  await page.reload();
  await ready(page,'Thermodynamics');
  await mapTab.click();
  await reading.click();
  assert.match(await map.getByRole('region',{name:'Selected reading'}).innerText(),/entropy/i);
  await page.locator('#book-shelf').selectOption({label:'Mechanics'});
  await ready(page,'Mechanics');
  await mapTab.click();
  await reading.click();
  assert.match(await map.getByRole('region',{name:'Selected reading'}).innerText(),/momentum/i);
  assert.doesNotMatch(await map.textContent(),/entropy/i);
});

test('a generic textbook offers a cited later explanation while preserving the current reading task', { timeout: 120000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(textbook('Mechanics.pdf', '', [
    'Momentum helps us describe motion. Sample <em>use</em>.',
    'Momentum is the product of mass and velocity. Sample <em>definition</em>.'
  ]));
  await ready(page, 'Mechanics');
  await selectOpeningSection(page);
  const before = await readingChoices(page);
  const explanations = page.getByRole('region', { name: 'Possible explanations' });
  await explanations.waitFor();
  assert.equal(await explanations.locator('.explanation').first().getAttribute('open'), '');
  assert.match(await explanations.innerText(), /momentum/i);
  assert.match(await explanations.innerText(), /possible/i);
  assert.equal(await explanations.locator('blockquote').count(), 2);
  assert.doesNotMatch(await explanations.innerText(), /Suggested from the wording|Compare the extracts|opens? in a new tab/i);
  assert.ok(await explanations.getByRole('heading', {name:'Current passage',exact:true}).isVisible());
  assert.ok(await explanations.getByRole('heading', {name:'Suggested explanation',exact:true}).isVisible());
  assert.deepEqual(await explanations.locator('blockquote mark').allTextContents(), ['Momentum','Momentum']);
  assert.match(await explanations.locator('blockquote').first().innerText(), /Momentum helps us describe motion/);
  assert.match(await explanations.locator('blockquote').last().innerText(), /Momentum is the product of mass and velocity/);
  assert.match(await explanations.locator('blockquote').last().innerText(), /<em>definition<\/em>/);
  assert.equal(await explanations.locator('em').count(), 0);
  const explanationLink = explanations.getByRole('link', { name: 'Read explanation · PDF p. 2', exact: true });
  assert.match(await explanationLink.getAttribute('href'), /^blob:.*#page=2$/);
  assert.match(await explanations.getByRole('link', { name: 'Open use · PDF p. 1', exact: true }).getAttribute('href'), /^blob:.*#page=1$/);

  const [popup] = await Promise.all([context.waitForEvent('page'), explanationLink.click()]);
  await popup.close();
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.deepEqual(await readingChoices(page), before);
  assert.equal(await page.getByRole('button', { name: 'Finish and continue', exact: true }).count(), 0);

  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  assert.equal(await page.locator('.book-group[open]').count(), 0);
  assert.match(await page.locator('.book-group').first().locator('li > span').textContent(), /Unread$/);
  assert.match(await page.locator('.book-group').last().locator('li > span').textContent(), /Visited$/);
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  await page.reload();
  await ready(page, 'Mechanics');
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.deepEqual(await readingChoices(page), before);
  await page.getByRole('region', { name: 'Possible explanations' }).waitFor();

  await page.getByRole('button',{name:'Concept correlation',exact:true}).click();
  const vocabulary = page.getByRole('region',{name:'Concept correlation'});
  const search = vocabulary.getByRole('searchbox',{name:'Search vocabulary'});
  const starred = vocabulary.getByRole('list',{name:'Starred concepts'});
  assert.equal(await search.inputValue(),'');
  assert.ok(await vocabulary.getByText('Star a concept to find it here.').isVisible());
  assert.equal(await vocabulary.getByRole('region',{name:'Definition',exact:true}).count(),0);
  await search.fill('unmatched vocabulary');
  assert.ok(await vocabulary.getByText('No matching vocabulary.').isVisible());
  await search.fill('momentum');
  const definition = vocabulary.getByRole('region',{name:'Definition',exact:true});
  assert.match(await definition.innerText(),/Momentum is the product of mass and velocity/);
  assert.match(await definition.getByRole('link',{name:'PDF p. 2'}).getAttribute('href'),/#page=2$/);
  const related = vocabulary.getByRole('list',{name:'Found in the same passages'});
  await related.getByRole('button',{name:'Star motion',exact:true}).click();
  const resultStar = vocabulary.getByRole('list',{name:'Vocabulary results'}).getByRole('button',{name:'Star momentum',exact:true});
  await resultStar.click();
  assert.equal(await resultStar.getAttribute('aria-pressed'),'true');
  await vocabulary.getByRole('button',{name:'Clear search'}).click();
  await starred.getByRole('button',{name:'momentum',exact:true}).click();
  assert.match(await definition.innerText(),/Momentum is the product of mass and velocity/);
  await page.reload();
  await ready(page, 'Mechanics');
  await page.getByRole('button',{name:'Concept correlation',exact:true}).click();
  assert.equal(await search.inputValue(),'');
  assert.ok(await starred.getByRole('button',{name:'momentum',exact:true}).isVisible());
  assert.ok(await starred.getByRole('button',{name:'motion',exact:true}).isVisible());
  await starred.getByRole('button',{name:'Star momentum',exact:true}).click();
  assert.equal(await starred.getByRole('button',{name:'momentum',exact:true}).count(),0);
  await page.getByRole('button',{name:'Reading route',exact:true}).click();

  await page.setViewportSize({ width: 375, height: 750 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', {name:'Toggle sidebar',exact:true}).click();
  await page.getByLabel('Open textbook PDF').setInputFiles({ name: 'Broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') });
  await page.getByText(/could not be read as a PDF/i).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#book-name').innerText(), 'Mechanics');
  assert.equal(await page.locator('#passage-title').innerText(), 'Chapter 1 Motion');
  assert.deepEqual(await readingChoices(page), before);
  assert.match(await page.getByRole('link', { name: 'Read explanation · PDF p. 2', exact: true }).getAttribute('href'), /^blob:.*#page=2$/);

  await page.getByRole('button', {name:'Toggle sidebar',exact:true}).click();
  await page.getByLabel('Open textbook PDF').setInputFiles(textbook('Another book.pdf', 'Energy', [
    ' changes during this experiment.',
    ' remains useful in this calculation.'
  ]));
  await ready(page, 'Another book');
  assert.match(await page.locator('.book-group').first().locator('li > span').textContent(), /Unread$/);
  assert.match(await page.locator('.book-group').last().locator('li > span').textContent(), /Unread$/);
  await selectOpeningSection(page);
  assert.equal(await page.getByRole('region', { name: 'Possible explanations' }).count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Read explanation · PDF p. 2', exact: true }).count(), 0);
  assert.equal(await page.locator('.reading .state').count(), 0);
  await page.getByRole('button',{name:'Toggle sidebar',exact:true}).click();
  await page.getByRole('button',{name:'Concept correlation',exact:true}).click();
  assert.equal(await starred.count(),0);
  assert.ok(await vocabulary.getByText('Star a concept to find it here.').isVisible());
});

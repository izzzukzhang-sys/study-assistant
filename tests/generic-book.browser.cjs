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

test('a chapter task exposes an unbolded phrase and its source through the uploaded book',async t => {
  const page = await (await (await browserProfile(t))()).newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(textbook('Prices.pdf','',[
    'Learning objective: Calculate the real exchange rate using price levels.',
    'Worked example: Compute purchasing power using a basket of goods.'
  ]));
  await ready(page,'Prices');
  await selectOpeningSection(page);
  await page.getByRole('button',{name:'real exchange rate',exact:true}).click();
  const hit = page.getByRole('link',{name:'PDF p. 1',exact:true}).first();
  assert.match(await hit.getAttribute('href'),/#page=1$/);
  await page.locator('#notebook-tab').click();
  await page.getByRole('searchbox',{name:'Find a concept'}).fill('purchasing power');
  await page.locator('[data-nb-select]').filter({hasText:/purchasing power/i}).click();
  await page.getByText('Textbook evidence',{exact:true}).click();
  const evidence = page.locator('.nb-detail blockquote').filter({hasText:/Compute purchasing power/});
  assert.match(await evidence.getByRole('link',{name:'PDF p. 2'}).getAttribute('href'),/#page=2$/);
});

test('chapter concepts share cited meanings and relationships with book-wide search', {timeout:90000}, async t => {
  const context = await (await browserProfile(t))();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.locator('#attach').setInputFiles(textbook('Concept evidence.pdf','',[
    [
      'Learning objective: Calculate heat flux.',
      'We use thermal lag to measure a delay.',
      'Identify sample label.',
      'Thermal lag and sample label appear on this chart.',
      'Heat flux increases thermal lag.',
      'In this example, doubling heat flux doubles thermal lag.',
      'In electronics, bias is a voltage that sets the operating point.'
    ],[
      'Heat flux (HF) is the energy crossing a surface in unit time.',
      'We compare HF in these two cases.',
      'In statistics, bias is the difference between the expected estimate and the true value.'
    ]
  ]));
  await ready(page,'Concept evidence');
  await page.getByRole('button',{name:'Concept map',exact:true}).click();
  const map = page.getByRole('region',{name:'Book concept map'});
  await map.getByRole('button',{name:'Reading 1: Chapter 1 Motion'}).click();
  const reading = map.getByRole('region',{name:'Selected reading'});
  await reading.getByText('heat flux',{exact:true}).click();
  const detail = reading.locator('details[open]').first();
  const definition = detail.getByRole('region',{name:'Definition'});
  assert.match(await definition.innerText(),/Definition[\s\S]*energy crossing a surface/);
  assert.match(await definition.getByRole('link',{name:'PDF p. 2'}).getAttribute('href'),/#page=2$/);
  const relationships = detail.getByRole('list',{name:'Concept relationships'});
  await relationships.getByText('Stated connection',{exact:true}).click();
  assert.match(await relationships.innerText(),/heat flux increases thermal lag/i);
  const cite = relationships.getByRole('link',{name:'PDF p. 1'});
  assert.match(await cite.getAttribute('href'),/^blob:.*#page=1$/);
  const [source] = await Promise.all([context.waitForEvent('page'),cite.click()]);
  await source.close();
  await relationships.getByText('Inferred connection',{exact:true}).click();
  assert.match(await relationships.innerText(),/doubling heat flux doubles thermal lag/i);
  await detail.getByRole('button',{name:'Open book-wide concept'}).click();

  const correlation = page.getByRole('region',{name:'Concept correlation'});
  const search = correlation.getByRole('searchbox',{name:'Search concepts'});
  const results = correlation.getByRole('list',{name:'Vocabulary results'});
  const article = correlation.getByRole('region',{name:'Definition'});
  assert.equal(await correlation.getByRole('heading',{name:'heat flux',exact:true}).count(),1);
  await search.fill('HF');
  assert.equal(await results.getByRole('button',{name:'heat flux',exact:true}).count(),1);
  assert.equal(await correlation.getByText('Also called HF',{exact:true}).count(),0);
  const passages = correlation.getByRole('list',{name:'Textbook passages'});
  assert.equal(await passages.isVisible(),false);
  const disclosure = correlation.locator('summary').filter({hasText:'Textbook passages'});
  await disclosure.click();
  assert.deepEqual(await passages.getByRole('link').allTextContents(),['PDF p. 1','PDF p. 2']);
  assert.equal(await passages.locator('li').first().evaluate(item=>getComputedStyle(item).listStyleType),'none');
  await disclosure.click();
  assert.equal(await passages.isVisible(),false);

  await search.fill('bias');
  await results.getByRole('button',{name:'bias (electronics)',exact:true}).click();
  assert.match(await article.innerText(),/voltage that sets the operating point/);
  assert.match(await article.getByRole('link',{name:'PDF p. 1'}).getAttribute('href'),/#page=1$/);
  await results.getByRole('button',{name:'bias (statistics)',exact:true}).click();
  assert.match(await article.innerText(),/expected estimate and the true value/);
  assert.match(await article.getByRole('link',{name:'PDF p. 2'}).getAttribute('href'),/#page=2$/);

  await search.fill('thermal lag');
  assert.match(await article.innerText(),/Inferred meaning[\s\S]*measure a delay/);
  assert.match(await article.getByRole('link',{name:'PDF p. 1'}).getAttribute('href'),/#page=1$/);
  await correlation.getByRole('list',{name:'Found in the same passages'}).getByRole('button',{name:'sample label',exact:true}).click();
  assert.match(await article.innerText(),/Definition unavailable/);
  assert.equal(await correlation.getByRole('list',{name:'Concept relationships'}).count(),0);
});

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
    'Momentum is the product of mass and velocity (sample <em>definition</em>). Unrelated sentence.'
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
  assert.doesNotMatch(await explanations.locator('blockquote').last().innerText(), /Unrelated sentence/);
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
  const search = vocabulary.getByRole('searchbox',{name:'Search concepts'});
  const submit = vocabulary.getByRole('button',{name:'Search',exact:true});
  const starred = vocabulary.getByRole('list',{name:'Starred concepts'});
  assert.equal(await search.inputValue(),'');
  assert.ok(await vocabulary.getByText('Star a concept to find it here.').isVisible());
  assert.equal(await vocabulary.getByRole('region',{name:'Definition',exact:true}).count(),0);
  await submit.click({timeout:3000});
  assert.equal(await search.evaluate(input=>document.activeElement===input),true);
  await search.fill('unmatched vocabulary');
  await search.press('Enter');
  assert.ok(await vocabulary.getByText('No matching concepts.').isVisible());
  await search.fill('momentum');
  await submit.click();
  assert.equal(await page.locator(':focus').getAttribute('id'),'correlation-term');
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

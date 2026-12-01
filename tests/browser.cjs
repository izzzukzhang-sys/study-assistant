// Run with Playwright available to Node. The app itself has no dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, cfaPDF, browserProfile, textbook, waitForBook } = require('./helpers.cjs');

test('the sidebar switches views without idle import or catalog statistics and closes on mobile', async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  await page.getByRole('heading', {name:'Whole book',exact:true}).waitFor();
  const sidebar=page.getByRole('complementary',{name:'Study sidebar'});
  const nav=sidebar.getByRole('navigation',{name:'Workspace'});
  assert.equal(await nav.isVisible(),true);
  assert.equal(await page.getByLabel('Study goal').isVisible(),false);
  assert.equal(await page.getByText(/contents entries|indexed sections|shared-term connections/i).count(),0);

  await nav.getByRole('button',{name:'Concept map',exact:true}).click();
  assert.equal(await nav.getByRole('button',{name:'Concept map',exact:true}).getAttribute('aria-current'),'page');
  assert.equal(await page.getByText('Explore the book by topic or follow a connection back to the textbook.').count(),0);

  await page.setViewportSize({width:375,height:750});
  const menu=page.getByRole('button',{name:'Toggle sidebar',exact:true});
  await nav.waitFor({state:'hidden'});
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'),'true');
  await nav.getByRole('button',{name:'Reading route',exact:true}).click();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.ok(await page.getByLabel('Study goal').isVisible());
  assert.equal(await page.locator(':focus').getAttribute('id'),'sidebar-toggle');
  const goal = page.getByLabel('Study goal');
  const textbookReadings = await goal.locator('optgroup[label="Textbook readings"] option').allTextContents();
  assert.deepEqual(textbookReadings.map(label=>Number(label.match(/^Reading (\d+)\b/)[1])),
    Array.from({length:26},(_,i)=>i+1));
  assert.equal(await goal.locator('option:checked').textContent(),textbookReadings[0]);
  assert.deepEqual(await goal.locator('optgroup[label="Guided examples"] option').allTextContents(),
    ['Money-weighted return','Dividend yield in valuation']);
  await goal.selectOption({label:textbookReadings[7]});
  const start = page.getByLabel('Starting point');
  assert.doesNotMatch((await start.locator('option').allTextContents()).join('\n'),/key concepts?|quiz|answer key/i);
  const secondModule = (await start.locator('option').allTextContents()).find(label=>/^Module 8\.2\b/.test(label));
  assert.ok(secondModule);
  await start.selectOption({label:secondModule});
  assert.equal(await page.locator('#passage-title').textContent(),secondModule);
  await menu.click();
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
});

test('the map expands all readings and concept correlation follows cited relationships', async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  await waitForBook(page);
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  await page.getByLabel('Study goal').selectOption('portfolio');
  await page.getByLabel('Starting point').selectOption('fundamentals');
  await page.getByRole('button', { name: 'Concept map', exact: true }).click();

  const map = page.getByRole('region', { name: 'Book concept map' });
  const topics = map.getByRole('group', { name: 'Book topics' }).getByRole('heading').getByRole('button');
  const topicDetail = map.getByRole('region', { name: 'Selected topic' });
  assert.equal(await topics.count(), 6);
  const readings = map.getByRole('button', { name: /^Reading \d+:/ });
  const labels = await Promise.all((await readings.all()).map(button=>button.getAttribute('aria-label')));
  assert.deepEqual(labels.map(label=>Number(label.match(/^Reading (\d+):/)[1])).sort((a,b)=>a-b),
    Array.from({length:26},(_,i)=>i+1));
  assert.ok(await map.getByText('Discount and compound cash flows to value investments, infer returns, and combine payments at a common date.',{exact:true}).isVisible());
  assert.equal(await map.locator('.book-map-reading-summary').count(),26);
  for (const topic of await topics.all()) {
    await topic.click();
    assert.ok(await topicDetail.getByRole('list', { name: 'Key concepts' }).getByRole('listitem').count() >= 3);
  }

  await map.getByRole('button', {name:/^Reading 8:/}).click();
  const readingDetail=map.getByRole('region',{name:'Selected reading'});
  await readingDetail.getByRole('heading',{name:'The Return and Risk of a Financial Portfolio'}).waitFor();
  assert.match(await readingDetail.locator('..').innerText(),/diversification and the efficient frontier/);
  assert.match(await readingDetail.getByRole('link',{name:/Open reading/}).getAttribute('href'),/#page=186$/);
  assert.ok(await readingDetail.getByRole('link',{name:/Correlation and Diversification Benefits/}).isVisible());

  await map.getByRole('button', { name: /^Statistics and portfolio risk/ }).click();
  await topicDetail.getByText('Variance', {exact: true}).click();
  await topicDetail.getByText('Variance measures dispersion by averaging squared deviations from the mean.').waitFor();
  const varianceSource = topicDetail.getByRole('link', {name: 'Open source · PDF p. 96', exact: true});
  assert.match(await varianceSource.getAttribute('href'), /#page=96$/);
  const [variancePDF] = await Promise.all([context.waitForEvent('page'), varianceSource.click()]);
  await variancePDF.close();
  assert.ok(await varianceSource.isVisible());

  const readingFour = map.getByRole('button', { name: /^Reading 4:/ });
  await readingFour.scrollIntoViewIfNeeded();
  const scrollY = await page.evaluate(() => window.scrollY);
  await readingFour.click();
  assert.equal(await readingFour.getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(() => window.scrollY),scrollY);
  assert.equal(await map.getByRole('button', {name:'Explore concept chain'}).count(),0);

  const correlationTab=page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Concept correlation',exact:true});
  assert.ok(await correlationTab.isVisible());
  await correlationTab.click();
  const correlation = page.getByRole('region',{name:'Concept correlation'});
  await correlation.getByRole('searchbox',{name:'Search concepts'}).fill('IRR');
  await correlation.getByRole('list',{name:'Vocabulary results'}).getByRole('button',{name:'Internal rate of return',exact:true}).click();
  await correlation.getByRole('heading',{name:'Internal rate of return',exact:true}).waitFor();
  assert.match(await correlation.getByRole('region',{name:'Definition'}).innerText(),/net present value.*zero/);
  const connections = correlation.getByRole('list',{name:'Concept relationships'});
  assert.ok(await connections.getByRole('button',{name:'Money-weighted return',exact:true}).isVisible());
  await connections.getByRole('button',{name:'Net present value',exact:true}).click();
  await correlation.getByRole('heading',{name:'Net present value',exact:true}).waitFor();
  await connections.getByRole('button',{name:'Present value',exact:true}).waitFor();
  const reference = correlation.getByRole('region',{name:'Definition'}).getByRole('link',{name:/PDF p\. 431/});
  assert.match(await reference.getAttribute('href'), /#page=431$/);
  const [popup] = await Promise.all([context.waitForEvent('page'), reference.click()]);
  await popup.close();
  assert.ok(await correlation.getByRole('heading',{name:'Net present value',exact:true}).isVisible());

  await correlation.getByRole('searchbox',{name:'Search concepts'}).fill('correlation coefficient');
  await correlation.getByRole('list',{name:'Vocabulary results'}).getByRole('button',{name:'Correlation coefficient',exact:true}).click();
  await connections.getByRole('button',{name:'Covariance',exact:true}).waitFor();
  assert.ok(await connections.getByRole('button',{name:'Portfolio risk',exact:true}).isVisible());

  await page.setViewportSize({width: 375, height: 750});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await page.getByRole('button', { name: 'Concept map', exact: true }).click();
  assert.equal(await map.getByRole('button', {name:/^Reading 4:/}).getAttribute('aria-expanded'),'true');
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
  assert.equal(await page.getByLabel('Starting point').inputValue(), 'fundamentals');
});

test('a reader can reopen the desk and their attached edition at the next unfinished passage', async t => {
  const launch = await browserProfile(t);
  let context = await launch();
  let page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  assert.equal(await page.getByRole('navigation', {name:'Workspace'}).isVisible(),false);
  assert.equal(await page.locator('a[data-visit]').count(), 0);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  const ready = waitForBook;
  await ready(page);
  assert.equal(await page.locator('.book-group summary').filter({hasText:/Reading \d+ /}).count(),26);
  const chapterSummaries=page.locator('.book-group').filter({has:page.locator('summary',{hasText:/^Reading \d+ /})}).locator('.chapter-summary');
  assert.equal(await chapterSummaries.count(),26);
  const finalReading=page.locator('.book-group').filter({has:page.locator('summary',{hasText:'Reading 26 Business Models'})});
  await finalReading.locator('summary').click();
  assert.match(await finalReading.locator('.chapter-summary').innerText(), /what a firm offers, whom it serves/);
  assert.ok(await finalReading.getByRole('button',{name:/Module 26\.1/}).isVisible());
  await page.getByLabel('Search all pages').fill('dividend yield');
  assert.ok(await page.locator('#book-results').getByRole('link',{name:'PDF p. 19',exact:true}).isVisible());
  await page.getByRole('button',{name:'Reading route',exact:true}).click();
  await page.getByLabel('Study goal').selectOption('portfolio');
  await page.getByLabel('Starting point').selectOption('fundamentals');
  await page.getByRole('button', { name: /View connection evidence.*inferred/ }).first().click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  assert.match(await page.locator(':focus').getAttribute('aria-label'), /View connection evidence/);
  const source = page.getByRole('link', { name: 'Read pp. 71–72' });
  assert.match(await source.getAttribute('href'), /^blob:.*#page=71$/);
  const second = await context.newPage();
  await second.goto(appURL);
  await ready(second);
  await second.getByRole('button', { name: 'Whole book' }).click();
  await second.locator('.worked-list summary').click();
  const [popup] = await Promise.all([context.waitForEvent('page'), source.click({button:'middle'})]);
  await popup.close();
  const visitedRow = second.getByRole('row').filter({ hasText: '71–72' });
  await visitedRow.getByRole('cell', { name:'Visited', exact:true }).waitFor();
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
  await page.getByRole('button', { name: 'Finish and continue' }).click();
  await context.close();
  context = await launch();
  page = await context.newPage();
  await page.goto(appURL);
  await ready(page);
  assert.equal(await page.getByLabel('Starting point').inputValue(), 'fundamentals');
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
  await page.getByRole('button', { name: 'Whole book' }).click();
  await page.locator('.worked-list summary').click();
  const row = page.getByRole('row').filter({ hasText: '71–72' });
  assert.equal(await row.getByRole('cell').last().innerText(), 'Read');
  await row.getByRole('button', {name:'Present value'}).click();
  await page.getByRole('button', {name:'110', exact:true}).click();
  await page.getByText('Review this calculation. Divide 110', {exact:false}).waitFor();
  await page.getByRole('button', {name:'300', exact:true}).click();
  await page.getByRole('button', {name:'200 now', exact:true}).click();
  await page.getByText('Two correct applications recorded.', {exact:false}).waitFor();
  const later = await context.newPage();
  await later.goto(appURL);
  await ready(later);
  assert.equal(await later.locator('#passage-title').innerText(), 'Present value');
  await later.getByRole('button', {name:'105', exact:true}).click();
  await later.getByText('Review the discounting example before continuing to NPV.').waitFor();
  await later.getByRole('button', {name:'Finish discounting review'}).click();
  assert.equal(await later.locator('#passage-title').innerText(), 'Net present value');
  await later.close();

  await page.locator('#attach').setInputFiles({name:'Other.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-test')});
  await page.getByText(/could not be read as a PDF/i).waitFor();
  await page.getByRole('button',{name:'Reading route',exact:true}).click();
  assert.match(await page.getByRole('link', { name: 'Read pp. 431–432' }).getAttribute('href'), /^blob:.*#page=431$/);
  await page.getByLabel('Study goal').selectOption('valuation');
  assert.equal(await page.locator('#passage-title').innerText(), 'Income return');
  await page.setViewportSize({width:375,height:750});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await page.locator('#attach').setInputFiles(textbook('Mechanics.pdf', 'Momentum', [
    ' is the product of mass and velocity.',
    ' is conserved here. Sample <em>text</em>.'
  ]));
  await waitForBook(page,'Mechanics');
  assert.equal(await page.locator('#book-name').innerText(),'Mechanics');
  assert.equal(await page.getByLabel('Study goal').locator('option').count(),2);
  await page.getByLabel('Search all pages').fill('momentum');
  assert.ok(await page.getByText('2 matching pages').isVisible());
  assert.equal(await page.locator('#book-results em').count(),0);
  await page.getByLabel('Search all pages').fill('');
  await page.locator('.book-group summary').last().click();
  await page.locator('.book-group').last().getByRole('button').first().click();
  assert.equal(await page.locator('#passage-title').innerText(),'Chapter 2 Systems');
  await page.getByRole('button',{name:/View connection evidence/}).first().click();
  assert.equal(await page.locator('.evidence blockquote').count(),2);
  assert.equal(await page.locator('.evidence a').last().getAttribute('href').then(s=>s.split('#')[1]),'page=2');
  await page.reload();
  await waitForBook(page);
  assert.equal(await page.locator('#passage-title').innerText(),'Chapter 2 Systems');
  // Recreate the previous release's saved state: only the Book 1 blob was indexed by digest.
  await page.evaluate(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('study-assistant-books',1);r.onsuccess=()=>resolve(r.result);});
    await new Promise(resolve=>{
      const tx=db.transaction('pdfs','readwrite'), store=tx.objectStore('pdfs');
      store.delete('active-book'); store.delete('book-index/'+BookIndex.version+'/'+BookSource.digest);
      tx.oncomplete=resolve;
    });
    db.close();
  });
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('.book-group summary').filter({hasText:/Reading \d+ /}).count(),26);
  assert.equal(await page.getByLabel('Study goal').inputValue(),'valuation');

  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.evaluate(() => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    localStorage.setItem(prefix + 'practice/discounting', '{broken');
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix + 'practice/discounting/attempts/')) localStorage.setItem(key, '{broken');
    }
    localStorage.setItem(prefix + 'goal', 'portfolio');
    localStorage.setItem(prefix + 'start/portfolio', 'fundamentals');
  });
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  assert.equal(await page.getByLabel('Study goal').inputValue(), 'portfolio');
  assert.equal(await page.getByLabel('Starting point').inputValue(), 'fundamentals');
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  await page.locator('.worked-list summary').click();
  const completedPresent = page.getByRole('row').filter({ hasText: '71–72' });
  assert.equal(await completedPresent.getByRole('cell').last().innerText(), 'Read');
  await completedPresent.getByRole('button', { name: 'Present value' }).click();
  await page.getByRole('button', { name: '100', exact: true }).click();
  await page.getByText('Correct. Divide 110', { exact: false }).waitFor();
  const repairedAttempts = await page.evaluate(() => learning.attempts(
    'study-assistant/v1/' + BookSource.digest + '/'));
  assert.equal(repairedAttempts.length, 1);
  assert.equal(repairedAttempts[0].id, 'single-payment');
  assert.equal(repairedAttempts[0].correct, true);
  assert.equal(repairedAttempts[0].unaided, true);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Toggle sidebar', exact: true }).click();
  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  await page.locator('.worked-list summary').click();
  assert.equal(await completedPresent.getByRole('cell').last().innerText(), 'Read');
  await completedPresent.getByRole('button', { name: 'Present value' }).click();
  assert.ok(await page.getByRole('button', { name: '200 now', exact: true }).isVisible());
  assert.deepEqual(pageErrors, []);
});

test('CFA indexed sections cite possible explanations without changing the current reading task', { timeout: 120000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  const ready = () => waitForBook(page);
  await ready();

  const report = await page.evaluate(() => {
    const sections = whole.groups.flatMap(group => group.sections);
    const samples = [19, 47, 71, 431].map(requestedPage => {
      const section = sections.find(candidate => candidate.page <= requestedPage && candidate.end >= requestedPage);
      if (!section) throw new Error('No indexed section contains PDF page ' + requestedPage);
      const started = performance.now();
      const suggestions = BookIndex.suggestExplanations(whole, section.id);
      const firstMs = performance.now() - started;
      const cachedStarted = performance.now();
      const cached = BookIndex.suggestExplanations(whole, section.id);
      const cachedMs = performance.now() - cachedStarted;
      return { requestedPage, section, firstMs, cachedMs, repeatedSuggestions: cached,
        suggestions: suggestions.map(suggestion => ({ ...suggestion,
          fromQuote: BookIndex.excerpt(whole.pages[suggestion.fromPage - 1].text, suggestion.term, 260, suggestion.fromPosition),
          toQuote: BookIndex.excerpt(whole.pages[suggestion.toPage - 1].text, suggestion.term, 260, suggestion.toPosition)
        })) };
    });
    const failures = [];
    let checkedSuggestions = 0;
    for (const section of sections) {
      const suggestions = BookIndex.suggestExplanations(whole, section.id);
      if (suggestions.length > 3) failures.push(section.id + ': more than three suggestions');
      if (new Set(suggestions.map(suggestion => suggestion.term)).size !== suggestions.length) {
        failures.push(section.id + ': duplicate suggested term');
      }
      for (const suggestion of suggestions) {
        checkedSuggestions++;
        const { term, fromPage, fromPosition, toPage, toPosition, to } = suggestion;
        const source = whole.pages[fromPage - 1], destination = whole.pages[toPage - 1];
        const destinationSection = sections.find(candidate => candidate.id === to);
        const prefix = section.id + ' / ' + term + ': ';
        // These passages define a larger subject, not the matching suffix:
        // central tendency of returns, expected value, and geopolitical risk.
        if ((term === 'returns' && toPage === 95) || (term === 'value' && toPage === 116) ||
            (term === 'risk' && toPage === 351)) {
          failures.push(prefix + 'the cited definition belongs to a different subject on page ' + toPage);
        }
        if (!Number.isInteger(fromPosition) || fromPosition < 0 ||
            source?.text.slice(fromPosition, fromPosition + term.length).toLowerCase() !== term) {
          failures.push(prefix + 'source term does not match its offset');
        }
        if (!Number.isInteger(toPosition) || toPosition < 0 ||
            destination?.text.slice(toPosition, toPosition + term.length).toLowerCase() !== term) {
          failures.push(prefix + 'definition term does not match its offset');
        }
        if (!Number.isInteger(fromPage) || fromPage < section.page || fromPage > section.end) {
          failures.push(prefix + 'source page is outside the current section');
        }
        if (!Number.isInteger(toPage) || !destinationSection || toPage < destinationSection.page || toPage > destinationSection.end) {
          failures.push(prefix + 'definition page is outside its destination section');
        }
        if (BookIndex.sectionAt(whole, fromPage, fromPosition)?.id !== section.id) {
          failures.push(prefix + 'source text is owned by another section');
        }
        if (BookIndex.sectionAt(whole, toPage, toPosition)?.id !== to) {
          failures.push(prefix + 'definition text is owned by another section');
        }
        if (to === section.id) failures.push(prefix + 'definition is inside the current section');
      }
    }
    return { samples, failures, checkedSections: sections.length, checkedSuggestions };
  });
  assert.deepEqual(report.failures, []);
  const rates = report.samples.find(sample => sample.requestedPage === 19);
  assert.equal(rates.suggestions.some(suggestion => suggestion.term === 'range' && suggestion.fromPage === 24), false,
    'An ordinary range of compounding periods is not the statistical range concept');
  const returns = report.samples.find(sample => sample.requestedPage === 47);
  assert.equal(returns.suggestions.some(suggestion => suggestion.term === 'time-weighted return'), false,
    'Time-weighted return is already explained in the current module on page 49');
  assert.ok(report.checkedSuggestions > 0);
  const chosen = report.samples.find(sample => sample.suggestions.length);
  assert.ok(chosen, 'At least one sampled CFA section must offer an explanation');
  t.diagnostic('Checked ' + report.checkedSuggestions + ' suggestion references across ' + report.checkedSections + ' indexed sections.');
  for (const sample of report.samples) {
    assert.deepEqual(sample.repeatedSuggestions, sample.suggestions.map(({fromQuote, toQuote, ...suggestion}) => suggestion));
    t.diagnostic(JSON.stringify({
      requestedPage: sample.requestedPage, section: sample.section.name,
      suggestionCount: sample.suggestions.length,
      firstMs: Number(sample.firstMs.toFixed(3)), cachedMs: Number(sample.cachedMs.toFixed(3)),
      suggestions: sample.suggestions.map(suggestion => ({term: suggestion.term,
        fromPage: suggestion.fromPage, toPage: suggestion.toPage,
        source: suggestion.fromQuote.slice(0, 220), definition: suggestion.toQuote.slice(0, 220)}))
    }));
  }

  const sectionButton = page.locator('button[data-section="' + chosen.section.id + '"]').first();
  const contentsGroup = page.locator('.book-group').filter({ has: sectionButton });
  await contentsGroup.locator('summary').click();
  await sectionButton.click();
  assert.equal(await page.locator('#passage-title').innerText(), chosen.section.name);
  const choices = async () => ({
    goal: await page.getByLabel('Study goal').inputValue(),
    start: await page.getByLabel('Starting point').inputValue(),
    route: await page.locator('.route').innerText()
  });
  const before = await choices();
  const explanation = page.getByRole('region', { name: 'Possible explanations' }).locator('.explanation').first();
  const suggestion = chosen.suggestions[0];
  assert.equal(await explanation.getAttribute('data-explanation'), suggestion.term);
  assert.equal(await explanation.getAttribute('open'), '');
  assert.equal(await explanation.locator('blockquote').first().textContent(), suggestion.fromQuote);
  assert.equal(await explanation.locator('blockquote').last().textContent(), suggestion.toQuote);
  const useLink = explanation.getByRole('link', { name: 'Open use · PDF p. ' + suggestion.fromPage, exact: true });
  const targetLink = explanation.getByRole('link', { name: 'Read explanation · PDF p. ' + suggestion.toPage, exact: true });
  assert.equal(await useLink.getAttribute('data-visit'), chosen.section.id);
  assert.equal(await targetLink.getAttribute('data-visit'), suggestion.to);
  assert.equal(new URL(await useLink.getAttribute('href')).hash, '#page=' + suggestion.fromPage);
  assert.equal(new URL(await targetLink.getAttribute('href')).hash, '#page=' + suggestion.toPage);
  const [popup] = await Promise.all([context.waitForEvent('page'), targetLink.click()]);
  await popup.close();
  assert.equal(await page.locator('#passage-title').innerText(), chosen.section.name);
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.deepEqual(await choices(), before);
  assert.equal(await page.getByRole('button', { name: 'Finish and continue', exact: true }).count(), 0);

  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  const sourceRow = page.locator('.book-group li').filter({ has: page.locator('button[data-section="' + chosen.section.id + '"]') });
  const targetRow = page.locator('.book-group li').filter({ has: page.locator('button[data-section="' + suggestion.to + '"]') });
  assert.match(await sourceRow.locator('span').textContent(), /Unread$/);
  assert.match(await targetRow.locator('span').textContent(), /Visited$/);
  await page.reload();
  await ready();
  assert.equal(await page.locator('#passage-title').innerText(), chosen.section.name);
  assert.equal(await page.locator('.reading .state').count(), 0);
  assert.deepEqual(await choices(), before);
});

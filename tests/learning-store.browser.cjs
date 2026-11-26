const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, browserProfile } = require('./helpers.cjs');

test('concurrent browser submissions survive an offline restart without replacing legacy progress', { timeout: 60000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  const errors = [];
  for (const page of pages) page.on('pageerror', error => errors.push(error.message));
  await Promise.all(pages.map(async page => {
    await page.goto(appURL);
    await page.waitForFunction(() => typeof LearningStore !== 'undefined' && typeof Practice !== 'undefined');
  }));
  const prefix = 'study-assistant/v1/concurrent-browser-book/';
  const legacy = {
    id: 'single-payment', correct: false, unaided: true,
    session: '1-legacy', time: 2, explanation: 'An existing answer.'
  };
  const raw = JSON.stringify([legacy]);
  await pages[0].evaluate(({ prefix, raw }) => {
    localStorage.setItem(prefix + 'practice/discounting', raw);
    localStorage.setItem(prefix + 'read/present', '1');
  }, { prefix, raw });

  // Hold each write after its read so both tabs submit from the same saved history.
  await Promise.all(pages.map(page => page.evaluate(() => {
    const pending = [];
    const storage = {
      get length() { return localStorage.length; },
      key: index => localStorage.key(index),
      getItem: key => localStorage.getItem(key),
      setItem: (key, value) => pending.push([key, value])
    };
    window.pendingPractice = LearningStore.create({ getStorage: () => storage, parseAttempts: Practice.parseAttempts });
    window.publishPractice = () => {
      for (const [key, value] of pending.splice(0)) localStorage.setItem(key, value);
    };
  })));
  const answers = [
    { id: 'single-payment', correct: true, unaided: true, session: '10-a', time: 200, explanation: 'First tab answer.' },
    { id: 'compare-payments', correct: true, unaided: true, session: '10-b', time: 100, explanation: 'Second tab answer.' }
  ];
  const eventIds = await Promise.all(pages.map((page, index) => page.evaluate(({ prefix, answer }) => {
    return window.pendingPractice.recordAttempt(prefix, answer);
  }, { prefix, answer: answers[index] })));
  assert.notEqual(eventIds[0], eventIds[1]);
  await pages[1].evaluate(() => window.publishPractice());
  await pages[0].evaluate(() => window.publishPractice());
  const expected = [legacy, ...answers.map((answer, index) => ({ ...answer, eventId: eventIds[index] }))
    .sort((a, b) => a.eventId < b.eventId ? -1 : 1)];
  for (const page of pages) {
    // Chromium propagates a different tab's localStorage writes asynchronously.
    await page.waitForFunction(({prefix, ids}) => ids.every(id =>
      localStorage.getItem(prefix + 'practice/discounting/attempts/' + id) !== null), {prefix, ids:eventIds});
    assert.deepEqual(await page.evaluate(prefix => window.pendingPractice.attempts(prefix), prefix), expected);
    assert.equal(await page.evaluate(prefix => localStorage.getItem(prefix + 'practice/discounting'), prefix), raw);
  }
  await context.close();

  const reopened = await launch();
  const page = await reopened.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(appURL);
  await page.waitForFunction(() => typeof LearningStore !== 'undefined' && typeof Practice !== 'undefined');
  const restored = await page.evaluate(prefix => {
    const store = LearningStore.create({ getStorage: () => localStorage, parseAttempts: Practice.parseAttempts });
    return { attempts: store.attempts(prefix), read: store.get(prefix + 'read/present') };
  }, prefix);
  assert.deepEqual(restored, { attempts: expected, read: '1' });
  assert.deepEqual(errors, []);
});

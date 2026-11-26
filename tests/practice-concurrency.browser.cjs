const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appURL, cfaPDF, browserProfile, waitForBook } = require('./helpers.cjs');

test('concurrent failed checks retain independent reviews when a stale completion arrives last', { timeout: 120000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ready = waitForBook;
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  await ready(page);
  await page.evaluate(() => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    const attempt = (id, time) => ({
      id, time, session: '50-benchmark', correct: true, unaided: true,
      explanation: 'Stored calculation feedback.'
    });
    localStorage.setItem(prefix + 'goal', 'portfolio');
    localStorage.setItem(prefix + 'start/portfolio', 'fundamentals');
    localStorage.setItem(prefix + 'read/present', '1');
    localStorage.setItem(prefix + 'visited/present', '1');
    localStorage.setItem(prefix + 'practice/discounting', JSON.stringify([
      attempt('single-payment', 100), attempt('compare-payments', 110)
    ]));
    sessionStorage.setItem('study-practice-session', '300-tab-a');
  });
  await page.reload();
  await ready(page);

  const second = await context.newPage();
  second.on('pageerror', error => errors.push(error.message));
  await second.addInitScript(() => sessionStorage.setItem('study-practice-session', '300-tab-b'));
  await second.goto(appURL);
  await ready(second);
  for (const target of [page, second]) {
    assert.equal(await target.locator('#passage-title').innerText(), 'Present value');
    assert.ok(await target.getByRole('button', { name: '105', exact: true }).isVisible());
  }
  const snapshot = await second.evaluate(() => Object.entries(localStorage));

  await page.getByRole('button', { name: '105', exact: true }).click();
  await page.getByText('Review the discounting example before continuing to NPV.').waitFor();
  const reviewedAttempt = await page.evaluate(() => learning.attempts(
    'study-assistant/v1/' + BookSource.digest + '/').at(-1));
  assert.equal(reviewedAttempt.correct, false);
  const secondReview = second.getByRole('button', { name: 'Finish discounting review', exact: true });
  await secondReview.waitFor();
  const staleReviewButton = await secondReview.elementHandle();
  assert.equal(await staleReviewButton.getAttribute('data-practice-reviewed'), reviewedAttempt.eventId);
  await page.getByRole('button', { name: 'Finish discounting review', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');

  // B read before A answered, but its write arrives after A finished review. Frozen
  // reads give both events the same order; the nil UUID sorts before A's v4 UUID.
  const lateEventId = '00000000-0000-0000-0000-000000000000';
  assert.ok(lateEventId < reviewedAttempt.eventId);
  const { eventId: reviewedEventId, ...answer } = reviewedAttempt;
  const schedule = await second.evaluate(({ snapshot, lateEventId, reviewedEventId, answer }) => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    const frozen = new Map(snapshot);
    const adapter = {
      get length() { return frozen.size; },
      key(index) { return [...frozen.keys()][index] ?? null; },
      getItem(key) { return frozen.get(key) ?? null; },
      setItem(key, value) {
        frozen.set(key, String(value));
        localStorage.setItem(key, value);
      }
    };
    const writer = LearningStore.create({ getStorage: () => adapter, parseAttempts: Practice.parseAttempts });
    writer.recordAttempt(prefix, { ...answer, session: '300-tab-b' }, lateEventId);
    const namespace = prefix + 'practice/discounting/attempts/';
    return {
      lateOrder: JSON.parse(localStorage.getItem(namespace + lateEventId)).order,
      reviewedOrder: JSON.parse(localStorage.getItem(namespace + reviewedEventId)).order,
      acknowledgement: localStorage.getItem(prefix + 'practice/reviewed/' + reviewedEventId)
    };
  }, { snapshot, lateEventId, reviewedEventId, answer });
  assert.equal(schedule.lateOrder, schedule.reviewedOrder);
  assert.equal(schedule.acknowledgement, '1');

  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Present value');
  assert.ok(await page.getByText('Review the discounting example before continuing to NPV.').isVisible());
  const finishReview = page.getByRole('button', { name: 'Finish discounting review', exact: true });
  assert.equal(await finishReview.getAttribute('data-practice-reviewed'), lateEventId);
  await finishReview.click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');

  // Deliver the original D button through the real delegated click handler after
  // C is reviewed. Its stale completion must not replace C's acknowledgement.
  await second.evaluate(button => {
    document.querySelector('#workspace').append(button);
    button.click();
  }, staleReviewButton);
  assert.equal(await second.locator('#passage-title').innerText(), 'Net present value');
  await page.getByRole('button', { name: 'Reading route', exact: true }).click();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');

  const saved = await page.evaluate(({ lateEventId, reviewedEventId }) => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    return {
      attempts: learning.attempts(prefix),
      acknowledgements: [lateEventId, reviewedEventId].map(eventId => learning.get(prefix + 'practice/reviewed/' + eventId))
    };
  }, { lateEventId, reviewedEventId });
  assert.equal(saved.attempts.length, 4);
  assert.deepEqual(saved.attempts.slice(2).map(attempt => ({ eventId: attempt.eventId, correct: attempt.correct })), [
    { eventId: lateEventId, correct: false }, { eventId: reviewedEventId, correct: false }
  ]);
  assert.deepEqual(saved.acknowledgements, ['1', '1']);
  assert.deepEqual(errors, []);
});

test('competing check results display feedback from the authoritative passed check', { timeout: 120000 }, async t => {
  const launch = await browserProfile(t);
  const context = await launch();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ready = () => waitForBook(page);
  await page.goto(appURL);
  await page.waitForFunction(() => !document.querySelector('#attach').disabled);
  await page.getByLabel('Open textbook PDF').setInputFiles(cfaPDF);
  await ready();
  const passedFeedback = 'The project payment discounts to its initial cost.';
  const failedFeedback = 'Later competing answer used the future amount without discounting.';
  await page.evaluate(({ passedFeedback, failedFeedback }) => {
    const prefix = 'study-assistant/v1/' + BookSource.digest + '/';
    const attempt = (id, time, correct = true, explanation = 'Stored benchmark feedback.') => ({
      id, time, correct, explanation, session: '200-check', unaided: true
    });
    localStorage.setItem(prefix + 'goal', 'portfolio');
    localStorage.setItem(prefix + 'start/portfolio', 'fundamentals');
    localStorage.setItem(prefix + 'read/present', '1');
    localStorage.setItem(prefix + 'visited/present', '1');
    localStorage.setItem(prefix + 'practice/discounting', JSON.stringify([
      attempt('single-payment', 100), attempt('compare-payments', 110)
    ]));
    learning.recordAttempt(prefix, attempt('project-payment', 210, true, passedFeedback), 'check-passed');
    learning.recordAttempt(prefix, attempt('project-payment', 211, false, failedFeedback), 'check-missed');
    sessionStorage.setItem('study-practice-session', '300-return');
  }, { passedFeedback, failedFeedback });
  await page.reload();
  await ready();
  assert.equal(await page.locator('#passage-title').innerText(), 'Net present value');
  await page.getByRole('button', { name: 'Whole book', exact: true }).click();
  await page.locator('.worked-list summary').click();
  await page.getByRole('row').filter({ hasText: '71–72' }).getByRole('button', { name: 'Present value' }).click();
  assert.equal(await page.locator('.reading [role="status"]').innerText(), 'Correct. ' + passedFeedback);
  assert.ok(await page.getByText('Later application passed.', { exact: true }).isVisible());
  assert.equal(await page.getByText(failedFeedback, { exact: false }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Finish discounting review', exact: true }).count(), 0);
  const stored = await page.evaluate(() => learning.attempts('study-assistant/v1/' + BookSource.digest + '/'));
  assert.equal(stored.length, 4);
  assert.deepEqual(stored.slice(2).map(attempt => attempt.correct), [true, false]);
  assert.deepEqual(errors, []);
});

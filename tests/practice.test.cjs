const { test } = require('node:test');
const assert = require('node:assert/strict');
const Practice = require('../src/reading/practice.js');

function attempt(id, changes = {}) {
  return { id, correct: true, unaided: true, session: '1000-first', time: 1100,
    explanation: 'Saved explanation.', ...changes };
}

test('a missed discounting answer offers a fresh calculation, without counting a success', () => {
  const first = Practice.plan([], '1000-first');
  assert.equal(first.phase, 'practice');
  assert.equal(first.blocksReading, false);
  assert.equal(first.question.id, 'single-payment');
  assert.equal(first.question.choices[first.question.answer], '100');
  const retry = Practice.plan([attempt('single-payment', { correct: false })], '1000-first');
  assert.equal(retry.phase, 'practice');
  assert.match(retry.question.prompt, /360 due in one year/);
  assert.equal(retry.question.choices[retry.question.answer], 300);
});

test('the practice benchmark needs two different unaided applications', () => {
  const assisted = Practice.plan([attempt('single-payment', { unaided: false })], '1000-first');
  assert.equal(assisted.question.id, 'single-payment');
  const repeated = Practice.plan([attempt('single-payment'), attempt('single-payment')], '1000-first');
  assert.equal(repeated.question.id, 'compare-payments');
  assert.equal(repeated.phase, 'practice');
});

test('two successes pause repetition until a later session offers a project application', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments', { time: 1200 })];
  assert.deepEqual(Practice.plan(attempts, '1000-first'), { phase: 'paused', blocksReading: false });
  assert.deepEqual(Practice.plan(attempts, '1200-at-qualification'), { phase: 'paused', blocksReading: false });
  const later = Practice.plan(attempts, '1300-later');
  assert.equal(later.phase, 'check');
  assert.equal(later.blocksReading, true);
  assert.equal(later.question.id, 'project-payment');
  assert.equal(later.question.choices[later.question.answer], '0');
});

test('a missed later application preserves the earlier evidence for the reading planner', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments'),
    attempt('project-payment', { correct: false, session: '1300-later', time: 1400 })];
  const before = structuredClone(attempts);
  const result = Practice.plan(attempts, '1300-later');
  assert.equal(result.phase, 'review');
  assert.equal(result.blocksReading, true);
  assert.equal(result.question, undefined);
  assert.equal(result.delayed.correct, false);
  assert.equal(result.delayed.explanation, 'Saved explanation.');
  assert.deepEqual(attempts, before);
});

test('missing, malformed, and non-array stored practice data starts with a usable question', () => {
  for (const raw of [undefined, null, '', '{broken', 'null', '{}', 'true', '42', '"history"']) {
    const attempts = Practice.parseAttempts(raw);
    assert.deepEqual(attempts, []);
    assert.equal(Practice.plan(attempts, '1000-first').question.id, 'single-payment');
  }
});

test('restoring practice keeps valid successes and misses while discarding damaged records', () => {
  const success = attempt('single-payment');
  const miss = attempt('compare-payments', { correct: false, explanation: 'Try discounting twice.' });
  const malformed = [null, [], 'attempt', 4,
    attempt('unknown-question'),
    attempt('compare-payments', { correct: 'false' }),
    attempt('compare-payments', { unaided: 'true' }),
    attempt('compare-payments', { session: '' }),
    attempt('compare-payments', { session: '   ' }),
    attempt('compare-payments', { time: -1 }),
    attempt('compare-payments', { time: 1.5 }),
    attempt('compare-payments', { time: Number.MAX_SAFE_INTEGER + 1 }),
    attempt('compare-payments', { time: '1200' }),
    attempt('compare-payments', { explanation: null }),
    { id: 'compare-payments', correct: true, unaided: true }];
  const restored = Practice.parseAttempts(JSON.stringify([success, ...malformed, miss]));
  assert.deepEqual(restored, [success, miss]);
  const plan = Practice.plan(restored, '1300-later');
  assert.equal(plan.phase, 'practice');
  assert.equal(plan.question.id, 'compare-payments');
});

test('restoring a valid completed benchmark preserves later-session scheduling', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments', { time: 1200 })];
  const restored = Practice.parseAttempts(JSON.stringify(attempts));
  assert.deepEqual(Practice.plan(restored, '1000-first'), { phase: 'paused', blocksReading: false });
  assert.equal(Practice.plan(restored, '1300-later').question.id, 'project-payment');
});

test('same-session retries reach a pause without losing earned applications', () => {
  const attempts = [attempt('single-payment', { correct: false })];
  assert.equal(Practice.plan(attempts, '1000-first').question.choices[1], 300);
  attempts.push(attempt('single-payment', { correct: false, time: 1120 }));
  const retry = Practice.plan(attempts, '1000-first');
  assert.equal(retry.phase, 'practice');
  assert.match(retry.question.prompt, /420 due in one year/);
  assert.equal(retry.question.choices[retry.question.answer], 350);

  attempts.push(attempt('single-payment', { time: 1140 }));
  assert.equal(Practice.plan(attempts, '1000-first').question.id, 'compare-payments');
  attempts.push(attempt('single-payment', { correct: false, time: 1160 }));
  assert.equal(Practice.plan(attempts, '1000-first').question.id, 'compare-payments');
  attempts.push(attempt('compare-payments', { correct: false, time: 1180 }));
  const comparisonRetry = Practice.plan(attempts, '1000-first');
  assert.match(comparisonRetry.question.prompt, /300 now or 375.00 in two years/);
  assert.equal(comparisonRetry.question.choices[comparisonRetry.question.answer], 'The future payment');
  attempts.push(attempt('compare-payments', { time: 1200 }));
  assert.deepEqual(Practice.plan(attempts, '1000-first'), { phase: 'paused', blocksReading: false });
});

test('passing the later application releases reading and offers no further question', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments'),
    attempt('project-payment', { session: '1300-later', time: 1400 })];
  for (const reviewed of [new Set(), new Set(['1'])]) {
    assert.deepEqual(Practice.plan(attempts, '1500-return', reviewed), {
      phase: 'ready', blocksReading: false, delayed: attempts[2]
    });
  }
});

test('acknowledging a failed later application finishes review without erasing its result', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments'),
    attempt('project-payment', { correct: false, session: '1300-later', time: 1400 })];
  assert.deepEqual(Practice.plan(attempts, '1500-return'), {
    phase: 'review', blocksReading: true, delayed: attempts[2]
  });
  assert.deepEqual(Practice.plan(attempts, '1500-return', new Set(['1'])), {
    phase: 'ready', blocksReading: false, delayed: attempts[2]
  });
});

test('a stored review acknowledgement cannot complete unfinished practice or a pending check', () => {
  assert.equal(Practice.plan([], '1000-first', new Set(['1'])).phase, 'practice');
  const attempts = [attempt('single-payment'), attempt('compare-payments', { time: 1200 })];
  assert.deepEqual(Practice.plan(attempts, '1000-first', new Set(['1'])), { phase: 'paused', blocksReading: false });
  const later = Practice.plan(attempts, '1300-later', new Set(['1']));
  assert.equal(later.phase, 'check');
  assert.equal(later.blocksReading, true);
  assert.equal(later.question.id, 'project-payment');
});

test('later retries neither postpone earned qualification nor replace the recorded delayed result', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments', { time: 1200 }),
    attempt('single-payment', { session: '1300-later', time: 1400 })];
  assert.equal(Practice.plan(attempts, '1300-later').phase, 'check');
  const miss = attempt('project-payment', { correct: false, session: '1300-later', time: 1420 });
  attempts.push(miss, attempt('project-payment', { session: '1500-retry', time: 1520 }));
  assert.deepEqual(Practice.plan(attempts, '1500-retry'), {
    phase: 'review', blocksReading: true, delayed: miss
  });
});

test('review acknowledgement follows its attempt when concurrent failed checks merge in a different order', () => {
  const benchmark = [attempt('single-payment'), attempt('compare-payments', { time: 1200 })];
  const earlier = attempt('project-payment', {
    correct: false, session: '1300-tab-c', time: 1400, eventId: 'event-c'
  });
  const reviewed = attempt('project-payment', {
    correct: false, session: '1300-tab-d', time: 1400, eventId: 'event-d'
  });
  assert.deepEqual(Practice.plan([...benchmark, reviewed], '1500-return', new Set(['event-d'])), {
    phase: 'ready', blocksReading: false, delayed: reviewed
  });
  const merged = [...benchmark, earlier, reviewed];
  assert.deepEqual(Practice.plan(merged, '1500-return', new Set(['event-d'])), {
    phase: 'review', blocksReading: true, delayed: earlier
  });
  assert.deepEqual(Practice.plan(merged, '1500-return', new Set(['event-c'])), {
    phase: 'ready', blocksReading: false, delayed: earlier
  });
});

test('a legacy review token cannot acknowledge a new failed check', () => {
  const attempts = [attempt('single-payment'), attempt('compare-payments'),
    attempt('project-payment', { correct: false, session: '1300-later', time: 1400, eventId: 'new-check' })];
  assert.deepEqual(Practice.plan(attempts, '1500-return', new Set(['1'])), {
    phase: 'review', blocksReading: true, delayed: attempts[2]
  });
  assert.deepEqual(Practice.plan(attempts, '1500-return', new Set(['new-check'])), {
    phase: 'ready', blocksReading: false, delayed: attempts[2]
  });
});

test('independent review acknowledgements keep either concurrent result ready after a stale completion', () => {
  const benchmark = [attempt('single-payment'), attempt('compare-payments', { time: 1200 })];
  const first = attempt('project-payment', {
    correct: false, session: '1300-tab-c', time: 1400, eventId: 'event-c'
  });
  const second = attempt('project-payment', {
    correct: false, session: '1300-tab-d', time: 1400, eventId: 'event-d'
  });
  for (const delayed of [[first, second], [second, first]]) {
    const reviewed = new Set([delayed[0].eventId]);
    assert.equal(Practice.plan([...benchmark, ...delayed], '1500-return', reviewed).phase, 'ready');
    reviewed.add(delayed[1].eventId);
    assert.deepEqual(Practice.plan([...benchmark, ...delayed], '1500-return', reviewed), {
      phase: 'ready', blocksReading: false, delayed: delayed[0]
    });
  }
});

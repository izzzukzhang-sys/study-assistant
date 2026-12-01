const { test } = require('node:test');
const assert = require('node:assert/strict');
const Practice = require('../src/reading/practice.js');

const attempt = (id, time, session, correct = true) => ({
  id, time, session, correct, unaided: true, explanation: 'Stored calculation feedback.'
});

test('recovering a damaged benchmark schedules a fresh later check instead of reusing an older one', () => {
  const original = [
    {...attempt('single-payment', 100, '50-original'), correct: 'damaged'},
    attempt('compare-payments', 110, '50-original'),
    attempt('project-payment', 210, '200-original-check')
  ];
  const restored = Practice.parseAttempts(JSON.stringify(original));
  assert.equal(Practice.plan(restored, '300-recovery', new Set(['1'])).question.id, 'single-payment');

  const recovered = [...restored, attempt('single-payment', 310, '300-recovery')];
  const current = Practice.plan(recovered, '300-recovery', new Set(['1']));
  assert.deepEqual(current, { phase: 'paused', blocksReading: false });
  const next = Practice.plan(recovered, '400-next', new Set(['1']));
  assert.equal(next.phase, 'check');
  assert.equal(next.blocksReading, true);
  assert.equal(next.question.id, 'project-payment');

  const freshMiss = {...attempt('project-payment', 410, '400-next', false), eventId: 'recovered-check'};
  assert.deepEqual(Practice.plan([...recovered, freshMiss], '400-next', new Set(['1'])), {
    phase: 'review', blocksReading: true, delayed: freshMiss
  });
  assert.deepEqual(Practice.plan([...recovered, freshMiss], '400-next', new Set(['recovered-check'])), {
    phase: 'ready', blocksReading: false, delayed: freshMiss
  });
  assert.deepEqual(recovered.slice(0, restored.length), restored);
});

test('a valid later check still belongs to its completed benchmark', () => {
  const attempts = [
    attempt('single-payment', 100, '50-start'),
    attempt('compare-payments', 110, '50-start'),
    attempt('project-payment', 210, '200-check')
  ];
  assert.deepEqual(Practice.plan(attempts, '300-return'), {
    phase: 'ready', blocksReading: false, delayed: attempts[2]
  });
});

test('a legacy acknowledged miss stays complete after reloading the saved attempts', () => {
  const attempts = [
    attempt('single-payment', 100, '50-start'),
    attempt('compare-payments', 110, '50-start'),
    attempt('project-payment', 210, '200-check', false)
  ];
  const restored = Practice.parseAttempts(JSON.stringify(attempts));
  const before = structuredClone(restored);
  assert.deepEqual(Practice.plan(restored, '300-return', new Set(['1'])), {
    phase: 'ready', blocksReading: false, delayed: attempts[2]
  });
  assert.deepEqual(restored, before);
});

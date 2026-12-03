const { test } = require('node:test');
const assert = require('node:assert/strict');
const LearningStore = require('../src/reading/learning-store.js');
const Practice = require('../src/reading/practice.js');

const prefix = 'study-assistant/v1/book-a/';
const historyKey = prefix + 'practice/discounting';
const eventPrefix = historyKey + '/attempts/';
const attempt = (id, session = '10-start', time = 20, correct = true) => ({
  id, correct, unaided: true, session, time, explanation: 'Stored calculation feedback.'
});

function storage(entries = []) {
  const data = new Map(entries);
  return {
    get length() { return data.size; },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  };
}

function create(backing, onUnavailable) {
  return LearningStore.create({ getStorage: () => backing, onUnavailable, parseAttempts: Practice.parseAttempts });
}

function queued(backing) {
  const writes = [];
  return {
    get length() { return backing.length; },
    key: index => backing.key(index),
    getItem: key => backing.getItem(key),
    setItem: (key, value) => writes.push([key, value]),
    publish: () => { for (const [key, value] of writes.splice(0)) backing.setItem(key, value); }
  };
}

test('two tabs reading the same history retain both independently recorded attempts after reload', () => {
  const legacy = attempt('single-payment', '1-legacy', 2, false);
  const raw = JSON.stringify([legacy]);
  const backing = storage([[historyKey, raw]]);
  const a = queued(backing), b = queued(backing);
  const first = create(a), second = create(b);
  assert.deepEqual(first.attempts(prefix), [legacy]);
  assert.deepEqual(second.attempts(prefix), [legacy]);
  const aAttempt = attempt('single-payment', '10-a', 30);
  const bAttempt = attempt('compare-payments', '10-b', 10);
  first.recordAttempt(prefix, aAttempt, 'writer-a');
  second.recordAttempt(prefix, bAttempt, 'writer-b');
  b.publish();
  a.publish();

  const expected = [legacy, { ...aAttempt, eventId: 'writer-a' }, { ...bAttempt, eventId: 'writer-b' }];
  assert.deepEqual(first.attempts(prefix), expected);
  assert.deepEqual(second.attempts(prefix), expected);
  assert.deepEqual(create(backing).attempts(prefix), expected);
  assert.equal(backing.getItem(historyKey), raw);
});

test('a later observed attempt follows its predecessors even when its wall clock runs backwards', () => {
  const backing = storage();
  const first = create(backing), second = create(backing);
  first.recordAttempt(prefix, attempt('single-payment', '10-a', 500), 'z-first');
  second.recordAttempt(prefix, attempt('compare-payments', '10-b', 100), 'a-second');
  first.recordAttempt(prefix, attempt('project-payment', '600-check', 700), 'm-third');

  const attempts = create(backing).attempts(prefix);
  assert.deepEqual(attempts.map(value => value.eventId), ['z-first', 'a-second', 'm-third']);
  assert.equal(Practice.plan(attempts, '800-return').phase, 'ready');
});

test('concurrent review acknowledgements retain each displayed event when earlier checks arrive later', () => {
  const backing = storage([[historyKey, JSON.stringify([
    attempt('single-payment'), attempt('compare-payments')
  ])]]);
  const a = queued(backing), b = queued(backing);
  create(a).recordAttempt(prefix, attempt('project-payment', '30-c', 40, false), 'check-c');
  create(b).recordAttempt(prefix, attempt('project-payment', '30-d', 40, false), 'check-d');
  b.publish();
  const reader = create(backing);
  const visible = reader.attempts(prefix);
  assert.equal(Practice.plan(visible, '50-review').delayed.eventId, 'check-d');
  const reviewed = () => new Set(['check-c', 'check-d'].filter(id => reader.get(prefix + 'practice/reviewed/' + id) === '1'));
  reader.set(prefix + 'practice/reviewed/check-d', '1');
  assert.equal(Practice.plan(visible, '50-review', reviewed()).phase, 'ready');

  a.publish();
  const plan = Practice.plan(reader.attempts(prefix), '50-review', reviewed());
  assert.equal(plan.phase, 'review');
  assert.equal(plan.delayed.eventId, 'check-c');
  reader.set(prefix + 'practice/reviewed/check-c', '1');
  assert.equal(Practice.plan(reader.attempts(prefix), '50-review', reviewed()).phase, 'ready');

  create(backing).set(prefix + 'practice/reviewed/check-d', '1');
  assert.deepEqual(reviewed(), new Set(['check-c', 'check-d']));
  const afterStaleAcknowledgement = Practice.plan(reader.attempts(prefix), '50-review', reviewed());
  assert.equal(afterStaleAcknowledgement.phase, 'ready');
  assert.equal(afterStaleAcknowledgement.delayed.eventId, 'check-c');
});

test('stable IDs make retries idempotent and conflicting reuse never replaces existing evidence', () => {
  const backing = storage();
  const store = create(backing);
  const original = attempt('single-payment');
  assert.equal(store.recordAttempt(prefix, original, 'submission'), 'submission');
  assert.equal(create(backing).recordAttempt(prefix, structuredClone(original), 'submission'), 'submission');
  assert.throws(() => store.recordAttempt(prefix, attempt('compare-payments'), 'submission'));
  assert.deepEqual(store.attempts(prefix), [{ ...original, eventId: 'submission' }]);
  assert.throws(() => store.recordAttempt(prefix, original, '1'), TypeError);
});

test('default event IDs preserve identical answers as separate submissions', () => {
  const store = create(storage());
  const original = attempt('single-payment');
  const first = store.recordAttempt(prefix, original);
  const second = store.recordAttempt(prefix, original);
  assert.notEqual(first, second);
  assert.equal(store.attempts(prefix).length, 2);
});

test('malformed records cannot erase valid legacy history or forge an event identity', () => {
  const valid = attempt('single-payment');
  const backing = storage([
    [historyKey, JSON.stringify([null, { ...valid, correct: 'yes' }, valid])],
    [eventPrefix + 'broken', '{'],
    [eventPrefix + 'no-order', JSON.stringify({ attempt: valid })],
    [eventPrefix + 'fraction', JSON.stringify({ order: 1.5, attempt: valid })],
    [eventPrefix + 'negative', JSON.stringify({ order: -1, attempt: valid })],
    [eventPrefix + 'unsafe', JSON.stringify({ order: Number.MAX_SAFE_INTEGER + 1, attempt: valid })],
    [eventPrefix + 'bad-attempt', JSON.stringify({ order: 1, attempt: { ...valid, id: 'unknown' } })],
    [eventPrefix + '1', JSON.stringify({ order: 1, attempt: valid })],
    [eventPrefix + 'nested/invalid', JSON.stringify({ order: 1, attempt: valid })],
    [eventPrefix + 'real-id', JSON.stringify({ order: 2, attempt: { ...valid, eventId: 'forged-id' } })]
  ]);
  const store = create(backing);
  assert.deepEqual(store.attempts(prefix), [valid, { ...valid, eventId: 'real-id' }]);
  backing.setItem(historyKey, '{malformed');
  assert.deepEqual(store.attempts(prefix), [{ ...valid, eventId: 'real-id' }]);
  store.recordAttempt(prefix, attempt('compare-payments'), 'new-valid');
  assert.deepEqual(store.attempts(prefix).map(value => value.eventId), ['real-id', 'new-valid']);
});

test('ordinary progress keeps its existing keys, observes other tabs, and remains isolated by book', () => {
  const backing = storage([[prefix + 'read/present', '1'], [prefix + 'goal', 'portfolio']]);
  const store = create(backing);
  assert.equal(store.get(prefix + 'read/present'), '1');
  assert.equal(store.get(prefix + 'goal'), 'portfolio');
  store.set(prefix + 'start/portfolio', 'fundamentals');
  assert.equal(backing.getItem(prefix + 'start/portfolio'), 'fundamentals');
  backing.setItem(prefix + 'goal', 'valuation');
  assert.equal(store.get(prefix + 'goal'), 'valuation');
  backing.removeItem(prefix + 'read/present');
  assert.equal(store.get(prefix + 'read/present'), undefined);
  store.recordAttempt(prefix, attempt('single-payment'), 'book-a-answer');
  assert.deepEqual(store.attempts('study-assistant/v1/book-b/'), []);
});

test('a storage access failure retains isolated session progress and reports the fallback once', () => {
  let notices = 0;
  const store = LearningStore.create({
    getStorage() { throw new Error('Storage blocked'); },
    onUnavailable: () => notices++, parseAttempts: Practice.parseAttempts
  });
  store.set(prefix + 'read/present', '1');
  store.recordAttempt(prefix, attempt('single-payment'), 'session-answer');
  assert.equal(store.get(prefix + 'read/present'), '1');
  assert.equal(store.get('study-assistant/v1/book-b/read/present'), undefined);
  assert.deepEqual(store.attempts(prefix).map(value => value.eventId), ['session-answer']);
  assert.deepEqual(store.attempts('study-assistant/v1/book-b/'), []);
  assert.equal(notices, 1);
});

for (const operation of ['getItem', 'setItem', 'length', 'key']) {
  test(operation + ' failure keeps already-read attempts and new session answers', () => {
    const legacy = attempt('single-payment');
    const backing = storage([[historyKey, JSON.stringify([legacy])]]);
    let notices = 0;
    const store = create(backing, () => notices++);
    store.recordAttempt(prefix, attempt('compare-payments'), 'saved-answer');
    assert.equal(store.attempts(prefix).length, 2);
    const fail = () => { throw new Error('Storage became unavailable'); };
    if (operation === 'length') Object.defineProperty(backing, 'length', { get: fail });
    else backing[operation] = fail;

    store.recordAttempt(prefix, attempt('project-payment', '30-return', 40), 'session-answer');
    const attempts = store.attempts(prefix);
    assert.deepEqual(attempts.map(value => value.id), ['single-payment', 'compare-payments', 'project-payment']);
    assert.equal(Practice.plan(attempts, '50-return').phase, 'ready');
    assert.equal(notices, 1);
  });
}

test('an explicit storage deletion is reflected after a successful refresh', () => {
  const backing = storage();
  const store = create(backing);
  store.recordAttempt(prefix, attempt('single-payment'), 'deleted-answer');
  assert.equal(store.attempts(prefix).length, 1);
  backing.removeItem(eventPrefix + 'deleted-answer');
  assert.deepEqual(store.attempts(prefix), []);
});

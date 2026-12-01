'use strict';

const LearningStore = (() => {
  const historyKey = prefix => prefix + 'practice/discounting';
  const eventsPrefix = prefix => historyKey(prefix) + '/attempts/';
  const validEventId = id => typeof id === 'string' && id !== '1' && /^[A-Za-z0-9_-]+$/.test(id);

  function create({ getStorage, onUnavailable = () => {}, parseAttempts }) {
    const memory = new Map();
    let available = true;

    function access(operation) {
      if (!available) return;
      try { return operation(getStorage()); }
      catch {
        available = false;
        onUnavailable();
      }
    }

    function get(key) {
      access(storage => {
        const value = storage.getItem(key);
        if (value === null) memory.delete(key);
        else memory.set(key, value);
      });
      return memory.get(key);
    }

    function set(key, value) {
      const stored = String(value);
      memory.set(key, stored);
      access(storage => storage.setItem(key, stored));
    }

    function event(raw, eventId) {
      if (!validEventId(eventId)) return null;
      let value;
      try { value = JSON.parse(raw); }
      catch { return null; }
      if (!value || !Number.isSafeInteger(value.order) || value.order < 1) return null;
      const [attempt] = parseAttempts(JSON.stringify([value.attempt]));
      return attempt ? { order: value.order, attempt, eventId } : null;
    }

    function records(prefix) {
      const namespace = eventsPrefix(prefix);
      access(storage => {
        const seen = new Set();
        const count = storage.length;
        for (let index = 0; index < count; index++) {
          const key = storage.key(index);
          if (key === null || !key.startsWith(namespace)) continue;
          const value = storage.getItem(key);
          if (value === null) continue;
          seen.add(key);
          memory.set(key, value);
        }
        for (const key of memory.keys()) {
          if (key.startsWith(namespace) && !seen.has(key)) memory.delete(key);
        }
      });
      const result = [];
      for (const [key, raw] of memory) {
        if (!key.startsWith(namespace)) continue;
        const record = event(raw, key.slice(namespace.length));
        if (record) result.push(record);
      }
      return result.sort((a, b) => a.order - b.order || (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));
    }

    function attempts(prefix) {
      const legacy = parseAttempts(get(historyKey(prefix)));
      return legacy.concat(records(prefix).map(record => ({ ...record.attempt, eventId: record.eventId })));
    }

    function recordAttempt(prefix, attempt, eventId = crypto.randomUUID()) {
      if (!validEventId(eventId)) throw new TypeError('Invalid practice event ID.');
      const key = eventsPrefix(prefix) + eventId;
      const previous = get(key);
      if (previous !== undefined) {
        const saved = event(previous, eventId);
        if (saved && JSON.stringify(saved.attempt) === JSON.stringify(attempt)) return eventId;
        throw new Error('A different practice attempt already uses this event ID.');
      }
      const saved = records(prefix);
      const order = (saved.at(-1)?.order || 0) + 1;
      if (!Number.isSafeInteger(order)) throw new RangeError('Practice event order is exhausted.');
      set(key, JSON.stringify({ order, attempt }));
      return eventId;
    }

    return { get, set, attempts, recordAttempt };
  }

  return { create };
})();

if (typeof module !== 'undefined') module.exports = LearningStore;

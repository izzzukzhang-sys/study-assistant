'use strict';

const Study = (() => {
  const empty = {passages:{},goals:{},connections:[],readingSummaries:{}};
  function forBook(digest) {
    return typeof PrivateCuration === 'undefined' ? null : PrivateCuration.forDigest(digest)?.study || null;
  }
  function planFor(goalId, startId, book = empty) {
    const goal = book.goals[goalId];
    if (goal.sections) return goal.sections.slice(goal.starts[startId].offset);
    const seen = new Set(goal.starts[startId].known);
    const order = [];
    function include(id) {
      if (seen.has(id)) return;
      seen.add(id);
      for (const prerequisite of book.passages[id].requires) include(prerequisite);
      order.push(id);
    }
    include(goal.target);
    return order;
  }

  function pageLabel(id, source = empty.passages) {
    const {page, end} = source[id];
    return end && end > page ? 'pp. ' + page + '–' + end : 'p. ' + page;
  }
  return {forBook,planFor,pageLabel};
})();

if (typeof module !== 'undefined') module.exports = Study;

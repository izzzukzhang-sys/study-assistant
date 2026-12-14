'use strict';

const NotebookData = (() => {
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const string = (value, limit) => typeof value === 'string' && value.length <= limit;
  const idOK = id => string(id, 1000) && id.length > 0 && !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
  const validAnchor = anchor => plain(anchor) && Number.isInteger(anchor.page) && anchor.page >= 1 && string(anchor.quote, 16000);

  function validEntry(entry) {
    if (!plain(entry) || !idOK(entry.id) || !string(entry.title, 1000) || !entry.title.trim() ||
        !string(entry.explanation, 100000) || !string(entry.question, 4000) ||
        !['local','model','personal'].includes(entry.origin) ||
        !['core','support','index','pending'].includes(entry.tier) ||
        !Number.isInteger(entry.groupIndex) || !Array.isArray(entry.evidence) || !entry.evidence.every(validAnchor)) return false;
    if (entry.aliases !== undefined && (!Array.isArray(entry.aliases) || !entry.aliases.every(name => string(name, 1000)))) return false;
    if (entry.scope !== undefined && !string(entry.scope, 1000)) return false;
    if (entry.conceptKey!==undefined && (!string(entry.conceptKey,1000) || !entry.conceptKey)) return false;
    if (entry.retained!==undefined && typeof entry.retained!=='boolean') return false;
    if (entry.profileWeights!==undefined) {
      const weights=(set,length)=>Array.isArray(set) && set.length===length && set.every(value=>Number.isInteger(value) && value>0) &&
        set.reduce((sum,value)=>sum+value,0)===100;
      if (!plain(entry.profileWeights) || !weights(entry.profileWeights.importance,5) || !weights(entry.profileWeights.depth,4)) return false;
    }
    if (entry.conceptKey !== undefined && !idOK(entry.conceptKey)) return false;
    if (entry.origin === 'personal') return entry.id.startsWith('personal-') && (!entry.relations || (Array.isArray(entry.relations) && !entry.relations.length));
    const gradesOK = (grades, length) => Array.isArray(grades) && grades.length === length &&
      grades.every(g => plain(g) && (g.grade === null || (Number.isInteger(g.grade) && g.grade >= 0 && g.grade <= 3)) &&
        string(g.reason, 10000) && string(g.quote, 16000) && Number.isInteger(g.page) && g.page >= 0);
    const scoreOK = value => Number.isFinite(value) && value >= 0 && value <= 100;
    return entry.groupIndex >= 0 && scoreOK(entry.importance) && scoreOK(entry.depth) &&
      gradesOK(entry.importanceGrades, 5) && gradesOK(entry.depthGrades, 4) &&
      ['brief','explain','worked'].includes(entry.depthLevel) && Array.isArray(entry.relations) &&
      entry.relations.every(r => plain(r) && string(r.target, 1000) && string(r.reason,10000) && validAnchor(r) &&
        ['prerequisiteFor','supports','conditionFor','related'].includes(r.type) &&
        (r.targetKey === undefined || idOK(r.targetKey)) &&
        (r.label === undefined || string(r.label, 1000)) &&
        (r.inferred === undefined || typeof r.inferred === 'boolean'));
  }

  function validate(doc, digest) {
    if (!plain(doc) || doc.version !== 1 || doc.digest !== digest || !/^[a-f0-9]{64}$/.test(doc.digest) ||
        !Number.isSafeInteger(doc.revision) || doc.revision < 0 || !string(doc.title, 1000) ||
        (doc.generation!==undefined && (!Number.isSafeInteger(doc.generation) || doc.generation<0)) ||
        (doc.indexVersion!==undefined && (!Number.isSafeInteger(doc.indexVersion) || doc.indexVersion<0)) ||
        !string(doc.goal, 4000) || !Array.isArray(doc.entries) || !plain(doc.edits) ||
        !doc.entries.every(validEntry)) throw new Error('Invalid notebook or different textbook. Choose a notebook file exported for this PDF.');
    const ids = new Set(doc.entries.map(entry => entry.id));
    if (ids.size !== doc.entries.length || !Object.entries(doc.edits).every(([id, edit]) => ids.has(id) && plain(edit) &&
        Object.keys(edit).every(key => ['explanation','pinned','boost','ideas','anchors'].includes(key)) &&
        (edit.anchors === undefined || (Array.isArray(edit.anchors) && edit.anchors.every(validAnchor))) &&
        (edit.explanation === undefined || string(edit.explanation, 100000)) &&
        (edit.pinned === undefined || typeof edit.pinned === 'boolean') &&
        (edit.boost === undefined || [0,8,15].includes(edit.boost)) &&
        (edit.ideas === undefined || (Array.isArray(edit.ideas) && edit.ideas.every(idea => string(idea, 100000)))))) {
      throw new Error('This notebook contains invalid entries or edits.');
    }
    return doc;
  }

  function create(book, entries) {
    return {version:1, revision:0, digest:book.digest, title:book.title, entries, edits:{}, goal:''};
  }

  function mergeEntries(current, incoming) {
    const entries = new Map(current.map(entry => [entry.id, entry]));
    for (const entry of incoming) entries.set(entry.id, entry);
    return [...entries.values()];
  }

  function mergeImport(doc, imported) {
    validate(imported, doc.digest);
    const goal = doc.goal || imported.goal;
    const importedEdits = forGoal(imported, goal);
    const edits = {...importedEdits, ...doc.edits};
    for (const [id, prior] of Object.entries(importedEdits)) {
      if (doc.edits[id]) edits[id] = {...prior, ...doc.edits[id],
        ideas:[...new Set([...(doc.edits[id].ideas || []), ...(prior.ideas || [])])]};
    }
    const current = doc.entries.filter(entry => entry.origin !== 'local');
    return {...doc, goal, edits,
      entries:mergeEntries(mergeEntries(doc.entries, imported.entries), current)};
  }

  function forGoal(doc, goal) {
    if (goal === doc.goal) return doc.edits;
    return Object.fromEntries(Object.entries(doc.edits).map(([id, {boost, ...edit}]) => [id, edit]));
  }

  function apply(doc, action) {
    const clean = (value, limit) => {
      if (!string(value, limit) || !value.trim()) throw new Error('Enter text within the allowed length.');
      return value.trim();
    };
    if (action.type === 'goal') {
      const goal = action.text.trim() ? clean(action.text, 4000) : '';
      return {...doc, goal, edits:forGoal(doc, goal)};
    }
    if (action.type === 'import') return mergeImport(doc, action.document);
    if (action.type === 'chatEdit') {
      const edit = action.document;
      if (edit?.format !== 'study-desk-edit/v1' || edit.digest !== doc.digest ||
          !['explanation','idea'].includes(edit.type) || !idOK(edit.id)) {
        throw new Error('Choose a chat edit for a concept in this textbook.');
      }
      if (edit.revision !== doc.revision) {
        throw Object.assign(new Error('The notebook changed after this concept was read. Read the current version before applying the chat edit.'), {status:409});
      }
      return apply(doc, {type:edit.type, id:edit.id, text:edit.text, source:action.source});
    }
    if (action.type === 'generated') return {...doc, entries:mergeEntries(doc.entries, action.entries)};
    if (action.type === 'add') {
      const entry = {id:action.id, title:clean(action.title, 1000), explanation:clean(action.text, 100000),
        groupIndex:-1, origin:'personal', tier:'core', depthLevel:'brief', question:'', evidence:[], relations:[],
        importance:0, depth:0, importanceGrades:[], depthGrades:[]};
      return {...doc, entries:mergeEntries(doc.entries, [entry])};
    }
    const entry = doc.entries.find(entry => entry.id === action.id);
    if (!entry) throw new Error('This concept is missing.');
    const edit = {...doc.edits[action.id]};
    switch (action.type) {
      case 'explanation':
        edit.explanation = clean(action.text, 100000);
        break;
      case 'idea': edit.ideas = [...new Set([...(edit.ideas || []), clean(action.text, 100000)])]; break;
      case 'pin': edit.pinned = Boolean(action.value); break;
      case 'boost':
        if (![0,8,15].includes(action.value)) throw new Error('Choose one of the three goal priorities.');
        edit.boost = action.value;
        break;
      default: throw new Error('Unknown notebook action.');
    }
    if (action.type==='explanation' || action.type==='idea') {
      edit.anchors ||= entry.evidence;
      const source=action.source;
      if (source?.quote && !edit.anchors.some(item=>item.page===source.page && item.quote===source.quote)) {
        edit.anchors=[...edit.anchors,{page:source.page,quote:source.quote}];
      }
    }
    return {...doc, edits:{...doc.edits, [action.id]:edit}};
  }

  function display(doc) {
    return doc.entries.map(entry => {
      const edit = doc.edits[entry.id] || {};
      const anchors = [...(edit.anchors || []), ...entry.evidence];
      const evidence = [...new Map(anchors.map(anchor => [JSON.stringify([anchor.page,anchor.quote]),anchor])).values()];
      return {...entry, ...edit, evidence, chapterEvidence:entry.evidence, anchors:edit.anchors,
        ideas:edit.ideas || [], pinned:Boolean(edit.pinned), boost:doc.goal ? edit.boost || 0 : 0,
        personalRevision:edit.explanation !== undefined,
        generatedExplanation:edit.explanation && edit.explanation !== entry.explanation ? entry.explanation : undefined};
    });
  }

  function context(doc, id) {
    const entry = display(doc).find(item => item.id === id);
    if (!entry) throw new Error('This concept is missing.');
    return {
      book:doc.title, goal:doc.goal, concept:entry.title, explanation:entry.explanation,
      explanationOrigin:entry.personalRevision ? 'personal-revision' : entry.origin,
      ideas:entry.ideas, evidence:entry.evidence, originalCitations:entry.anchors || [], question:entry.question, relations:entry.relations,
      instructions:'Discuss this concept using the quoted PDF pages. Distinguish the author’s definition from inferences, prepared summaries and personal notes. Check the original PDF before calculating with unverified notation. When the reader asks to save, return the editTemplate object as a JSON file with the agreed text. Use explanation to replace the displayed explanation or idea to append a thought.',
      editTemplate:{format:'study-desk-edit/v1',digest:doc.digest,revision:doc.revision,id,type:'explanation',text:''}
    };
  }

  return {create, validate, apply, display, context};
})();
if (typeof module !== 'undefined') module.exports = NotebookData;

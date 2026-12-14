'use strict';

const NotebookEngine = (() => {
  const bookIndex = typeof module !== 'undefined' && module.exports ? require('../textbook/book-index.js') : BookIndex;
  const fieldProfiles = typeof module !== 'undefined' && module.exports ? require('../textbook/field-profiles.js') : FieldProfiles;
  const importanceDimensions = [
    {label:'Learning objective', weight:30}, {label:'Prerequisite role', weight:25},
    {label:'Textbook application', weight:20}, {label:'Reuse across contexts', weight:15},
    {label:'Distinction value', weight:10}
  ];
  const depthDimensions = [
    {label:'Reasoning steps', weight:35}, {label:'Consequences of error', weight:30},
    {label:'Background knowledge', weight:20}, {label:'Representation changes', weight:15}
  ];
  const clean = value => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
  const key = value => clean(value).normalize('NFKC').toLowerCase();
  const idFor = (groupIndex, title) => 'concept/' + groupIndex + '/' + encodeURIComponent(key(title));
  const localCache = new WeakMap();
  const relationTypes = new Set(['prerequisiteFor','supports','conditionFor']);
  const kinds = new Set(['concept','condition','example','background']);

  function weighted(dimensions, grades, skipGoal = false) {
    let available = 0, total = 0;
    for (const [i, dimension] of dimensions.entries()) {
      if (skipGoal && i === 0) continue;
      available += dimension.weight;
      total += dimension.weight * grades[i].grade;
    }
    return 100 * total / (3 * available);
  }

  function personalScore(entry, bonus = 0) {
    return Math.min(100, entry.importance + ([8, 15].includes(bonus) ? bonus : 0));
  }

  function grade(value, reason, source) {
    return {grade:value, reason, page:source?.page || 0, quote:source?.quote || ''};
  }

  function dimensions(profile, name, standard) {
    return standard.map((dimension,i)=>({...dimension,weight:profile?.[name][i] ?? dimension.weight}));
  }

  function classify(entries,profile) {
    const targets = new Map();
    const importance=dimensions(profile,'importance',importanceDimensions);
    const depth=dimensions(profile,'depth',depthDimensions);
    for (const entry of entries) {
      entry.importance = weighted(importance, entry.importanceGrades, !entry.goalAvailable);
      entry.depth = weighted(depth, entry.depthGrades);
      if (profile) entry.profileWeights={importance:profile.importance,depth:profile.depth};
      entry.depthLevel = entry.depth < 30 ? 'brief' : entry.depth < 60 ? 'explain' : 'worked';
      entry.tier = entry.importance >= 35 ? 'support' : 'index';
      if (entry.kind === 'concept' && (entry.importance >= 65 || entry.explicitGoal)) entry.tier = 'core';
      if (entry.reviewReason) entry.tier = 'pending';
      for (const name of [entry.title, ...entry.aliases]) {
        const normalized = key(name);
        targets.set(normalized, targets.has(normalized) && targets.get(normalized) !== entry ? null : entry);
      }
    }
    // Only the first set of core goals can promote a direct prerequisite.
    const coreIds = new Set(entries.filter(entry => entry.tier === 'core').map(entry => entry.id));
    for (const entry of entries) {
      if (entry.tier === 'pending') continue;
      for (const relation of entry.relations) {
        const target = targets.get(key(relation.target));
        if (!target || target === entry || target.tier === 'pending') continue;
        relation.targetId = target.id;
        if (relation.type === 'prerequisiteFor' && entry.kind === 'concept' && coreIds.has(target.id)) {
          entry.tier = 'core';
        }
        if (relation.type === 'conditionFor' && entry.tier === 'index' && entry.depthGrades[1].grade >= 2) {
          entry.tier = 'support';
        }
      }
    }
    return entries;
  }

  function owner(index, groupIndex, page, start, end) {
    const group = index.groups[groupIndex];
    if (page < group.page || page > group.end) return false;
    const first = bookIndex.sectionAt(index, page, start);
    const last = bookIndex.sectionAt(index, page, end - 1);
    const belongs = section => section && group.sections.some(item => item.id === section.id);
    if (belongs(first) && belongs(last)) return first.id;
    if (index.groups.some((other, i) => i !== groupIndex && other.page <= page && other.end >= page)) return false;
    return null;
  }

  function locate(index, groupIndex, source, suppliedPages) {
    const page = source?.page, quote = clean(source?.quote);
    if (!Number.isInteger(page) || !quote || page < 1 || page > index.pages.length) return null;
    if (suppliedPages && !suppliedPages.get(page)?.some(text => text.includes(quote))) return null;
    const text = index.pages[page - 1].text;
    for (let pos = text.indexOf(quote); pos >= 0; pos = text.indexOf(quote, pos + 1)) {
      const sectionId = owner(index, groupIndex, page, pos, pos + quote.length);
      if (sectionId !== false) return {page, quote, sectionId};
    }
    return null;
  }

  function fromModel(index, groupIndex, batch, suppliedPages) {
    if (!index.groups[groupIndex] || typeof batch?.goalAvailable !== 'boolean' || !Array.isArray(batch.concepts)) {
      throw new Error('The chapter response is missing its goals status or concept list.');
    }
    const excerpts = suppliedPages ? new Map() : null;
    for (const fragment of suppliedPages || []) {
      if (!excerpts.has(fragment.page)) excerpts.set(fragment.page, []);
      excerpts.get(fragment.page).push(clean(fragment.text));
    }
    const local = seed(index, groupIndex);
    const localNames = new Map(local.map(entry => [key(entry.title), entry.id]));
    const entries = [];
    for (const candidate of batch.concepts) {
      if (!clean(candidate?.title)) throw new Error('A chapter concept has no title.');
      const problems = new Set();
      const resolve = source => locate(index, groupIndex, source, excerpts);
      const evidence = [];
      for (const supplied of Array.isArray(candidate.evidence) ? candidate.evidence : []) {
        const citation = resolve(supplied);
        if (citation) evidence.push(citation);
        else problems.add('A source excerpt could not be matched to the supplied chapter.');
      }
      if (!evidence.length) problems.add('A verified textbook excerpt is needed.');
      function readGrades(items, dimensions) {
        if (!Array.isArray(items) || items.length !== dimensions.length) problems.add('Incomplete score breakdown.');
        return dimensions.map((dimension, i) => {
          const item = items?.[i];
          const value = item?.grade;
          if (!Number.isInteger(value) || value < 0 || value > 3 || !clean(item?.reason)) {
            problems.add('A score or its reason is missing.');
            return grade(0, 'Awaiting review.');
          }
          const citation = value || item.quote || item.page ? resolve(item) : null;
          if (!citation && (value || item.quote || item.page)) {
            problems.add('A score cites text outside the supplied chapter.');
            return grade(0, 'Source needs review.');
          }
          return grade(value, clean(item.reason), citation);
        });
      }
      const importanceGrades = readGrades(candidate.importanceGrades, importanceDimensions);
      const depthGrades = readGrades(candidate.depthGrades, depthDimensions);
      const title = clean(candidate.title);
      const aliases = [...new Set((Array.isArray(candidate.aliases) ? candidate.aliases : []).map(clean).filter(Boolean))];
      const relations = [];
      for (const item of Array.isArray(candidate.relations) ? candidate.relations : []) {
        const citation = resolve(item);
        if (!citation || !relationTypes.has(item.type) || !clean(item.target) || !clean(item.reason)) {
          problems.add('A relationship needs a valid type, target, reason and source.');
          continue;
        }
        relations.push({type:item.type, target:clean(item.target), reason:clean(item.reason), ...citation});
      }
      if (!kinds.has(candidate.kind) || !clean(candidate.explanation) || !clean(candidate.question)) {
        problems.add('The concept type, explanation or recall prompt needs review.');
      }
      if (candidate.explicitGoal && (!batch.goalAvailable || importanceGrades[0].grade !== 3)) {
        problems.add('The explicit learning objective needs matching evidence.');
      }
      entries.push({
        id:localNames.get(key(title)) || aliases.map(name => localNames.get(key(name))).find(Boolean) || idFor(groupIndex, title),
        title, aliases, groupIndex, sectionId:evidence[0]?.sectionId || null, origin:'model',
        kind:candidate.kind, goalAvailable:batch.goalAvailable, explicitGoal:candidate.explicitGoal === true,
        explanation:cleanMultiline(candidate.explanation), question:clean(candidate.question), evidence,
        importanceGrades, depthGrades, relations, reviewReason:[...problems].join(' ')
      });
    }
    return classify(mergeSynonyms(entries),index.profile);
  }

  function cleanMultiline(text) {
    return typeof text === 'string' ? text.replace(/\r\n/g, '\n').trim() : '';
  }

  function mergeSynonyms(entries) {
    // Ambiguous shared abbreviations stay separate. An explicit alias of a complete title is stronger.
    const byTitle = new Map(entries.map(entry => [key(entry.title), entry]));
    const byId = new Map();
    for (const entry of entries) {
      const existing = byId.get(entry.id);
      if (existing && key(existing.title) !== key(entry.title) &&
          !existing.aliases.some(name => key(name) === key(entry.title)) &&
          !entry.aliases.some(name => key(name) === key(existing.title))) {
        existing.id = idFor(existing.groupIndex, existing.title);
        entry.id = idFor(entry.groupIndex, entry.title);
      }
      byId.set(entry.id, entry);
    }
    const merged = new Map();
    for (const entry of entries) {
      const synonym = entry.aliases.map(name => byTitle.get(key(name))).find(other => other && other !== entry && !other.reviewReason);
      const id = synonym ? [entry.id, synonym.id].sort()[0] : entry.id;
      const prior = merged.get(id) || (synonym && merged.get(synonym.id));
      if (!prior) {
        merged.set(id, {...entry, id});
        continue;
      }
      const preferred = prior.reviewReason && !entry.reviewReason ? entry : prior;
      merged.set(id, {...preferred, id, aliases:[...new Set([...prior.aliases, prior.title, ...entry.aliases, entry.title])].filter(name => name !== preferred.title)});
    }
    return [...merged.values()];
  }

  const objective = /(?:learning (?:objectives?|outcomes?)|you (?:should|will) be able to|(?:^|\b)LOS\s*\d|学习目标|学习成果|本[章节]目标)/iu;
  const goalAction = /\b(?:explain|describe|identify|calculate|compare|distinguish|interpret|apply|understand|evaluate|use|define|demonstrate)\b|(?:掌握|理解|计算|说明|辨别|应用|解释|比较)/iu;
  const chineseDefinition = /^[“「]?([\p{Script=Han}]{2,16})[”」]?(?:是指|指的是|定义为)/u;
  const application = /\b(?:example|exercise|calculate|calculated|comput(?:e|ed)|determine|application|case study|using|solve|apply|applied)\b|例题|例如|计算|应用|案例/iu;
  const contrast = /\b(?:whereas|unlike|differs? from|distinguish|in contrast|instead of)\b|区别|不同于|区分/iu;
  const condition = /\b(?:only if|provided that|unless|except when|assuming|if and only if)\b|只有|当且仅当|除非|前提是/iu;
  const reasoning = /\b(?:because|therefore|hence|as a result|it follows|consequently)\b|因为|因此|所以|可得/iu;
  const representation = /[=∑Σ√]|\b(?:equation|figure|diagram|formula|graph)\b|公式|图示|如图/u;
  const calculation = /\b(?:step\s+\d|substitut\w*|first,|next,|finally,)\b|第[一二三四]步|代入/iu;
  const genericTitle = /^(?:opening pages|pages? \d|contents\b|references\b|bibliography\b|key concepts\b|learning outcomes?\b|answer key\b|index$|目录$|参考文献$)/iu;
  const ignoredTerm = /^(?:example|question|solution|learning objectives?|chapter|module|reading|part|unit|figure|table)\b/iu;
  const escapePattern = value => value.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const segmenter = new Intl.Segmenter(undefined, {granularity:'sentence'});

  function shortTitle(value) {
    return clean(value).replace(/^(?:(?:chapter|reading|module|part|unit)\s+)?(?:\d+(?:\.\d+)*|[IVX]+)\b[\s.|:–—-]*/iu, '').trim();
  }
  function eligible(value) {
    return value.length >= 2 && value.length <= 100 && /[\p{L}]/u.test(value) && !genericTitle.test(value) && !ignoredTerm.test(value) &&
      !bookIndex.isReferenceLabel(value);
  }

  function sentences(index, groupIndex) {
    const records = [], group = index.groups[groupIndex];
    for (let page = group.page; page <= group.end; page++) {
      const text = index.pages[page - 1].text;
      // Section headings are often concatenated with their opening sentence by a PDF text layer.
      const boundaries = new Set([0, text.length]);
      for (const section of group.sections.filter(s => s.page === page)) {
        const position = text.indexOf(section.name);
        if (position >= 0 && text.indexOf(section.name, position + 1) < 0) {
          boundaries.add(position);
          boundaries.add(position + section.name.length);
        }
      }
      const offsets = [...boundaries].sort((a,b) => a - b);
      for (let i = 1; i < offsets.length; i++) {
        const start = offsets[i-1], chunk = text.slice(start, offsets[i]);
        for (const {segment, index:offset} of segmenter.segment(chunk)) {
          const quote = segment.trim();
          if (quote.length < 3) continue;
          const position = start + offset + segment.indexOf(quote);
          records.push({page, quote, position});
        }
      }
    }
    return records;
  }

  function extractedNames(index, group, records) {
    const names = new Map(), emphasized = new Map();
    const add = raw => {
      const name = clean(raw);
      if (eligible(name) && !names.has(key(name))) names.set(key(name), name);
    };
    for (const section of group.sections) add(shortTitle(section.name));
    for (let page = group.page; page <= group.end; page++) {
      const record = index.pages[page-1];
      for (const term of record.terms) if (eligible(term)) emphasized.set(key(term),term);
      for (const term of bookIndex.formulaTopics(record)) add(term);
    }
    for (const source of records) {
      const english = bookIndex.definedSubject(source.quote);
      if (english) add(english);
      const usage = bookIndex.usageMeaning(source.quote);
      if (usage) add(usage.term);
      for (const term of bookIndex.taskTerms(source.quote)) add(term);
      if (fieldProfiles.evidence(index.profile,'notation',source.quote)) {
        const named=source.quote.match(/^(?:the )?([\p{L}][\p{L} -]{1,44}?) (?:denotes?|is denoted by)\b/iu)?.[1];
        if (named) add(named);
      }
      const chinese = source.quote.match(chineseDefinition);
      if (chinese) add(chinese[1]);
    }
    return new Map(bookIndex.completeTerms(emphasized.keys(), names.keys()).map(term=>[term,names.get(term) || emphasized.get(term)]));
  }

  function matchSources(names, records) {
    const uses = new Map([...names.keys()].map(name => [name, []]));
    const sorted = [...names.keys()].sort((a,b) => b.length - a.length);
    for (let start = 0; start < sorted.length; start += 200) {
      const words = sorted.slice(start, start + 200).map(term => {
        // Han text has no required spaces around a technical term.
        return /\p{Script=Han}/u.test(term) ? escapePattern(term) : '(?<![\\p{L}\\p{N}])' + escapePattern(term) + '(?![\\p{L}\\p{N}])';
      });
      const pattern = new RegExp(words.join('|'), 'giu');
      for (const source of records) {
        const found = new Set([...source.quote.matchAll(pattern)].map(match => key(match[0])));
        for (const term of found) uses.get(term)?.push(source);
      }
    }
    return uses;
  }

  function collectLocal(index, groupIndex) {
    const group = index.groups[groupIndex];
    const sharedPages = new Set(index.groups.flatMap((other, i) => {
      if (i === groupIndex) return [];
      const first = Math.max(other.page, group.page), last = Math.min(other.end, group.end);
      return first > last ? [] : Array.from({length:last-first+1}, (_,offset) => first+offset);
    }));
    const records = sentences(index, groupIndex).filter(source => !sharedPages.has(source.page) ||
      owner(index, groupIndex, source.page, source.position, source.position + source.quote.length) !== false);
    const goals = new Set();
    for (let i = 0; i < records.length; i++) {
      if (!objective.test(records[i].quote)) continue;
      if (goalAction.test(records[i].quote)) goals.add(records[i]);
      for (let j = i + 1; j < records.length && records[j].page === records[i].page; j++) {
        if (!goalAction.test(records[j].quote.slice(0, 48))) break;
        goals.add(records[j]);
      }
    }
    const names = extractedNames(index, group, records);
    const glossary = bookIndex.vocabulary(index);
    for (const {term,aliases,definitions} of glossary.entriesAt(groupIndex)) {
      if (!aliases.length && !definitions.some(source=>source.groupIndex===groupIndex) && !index.profile?.concepts?.includes(term)) continue;
      for (const name of [term,...aliases]) if (!names.has(key(name))) names.set(key(name),name);
    }
    const uses = matchSources(names, records);
    const byConcept = new Map();
    const sourceSections = new Map();
    for (const [term,matches] of uses) {
      for (const source of matches) {
        if (!sourceSections.has(source)) {
          const candidates = group.sections.filter(section=>section.page<=source.page && section.end>=source.page);
          const sectionId = candidates.length===1 ? candidates[0].id : bookIndex.sectionAt(index,source.page,source.position)?.id;
          sourceSections.set(source,sectionId);
        }
        const sectionId = sourceSections.get(source);
        const resolved = glossary.resolve(term,sectionId,source);
        const identity = resolved?.key || term;
        if (!byConcept.has(identity)) byConcept.set(identity,{concept:resolved,term:resolved?.term || term,matches:new Set()});
        byConcept.get(identity).matches.add(source);
      }
    }
    const titles = new Set(group.sections.map(section => key(shortTitle(section.name))).filter(eligible));
    const chapterTitle = key(shortTitle(group.title));
    if (eligible(chapterTitle)) titles.add(chapterTitle);
    // A sentence can mention several concepts while defining only one of them.
    // Use the same subject, sense and complete source span as the book index.
    for (const item of byConcept.values()) {
      item.definition = item.concept?.definitions.find(source=>source.groupIndex===groupIndex && !objective.test(source.quote))
        || [...item.matches].find(source=>source.quote.match(chineseDefinition)?.[1]===item.term);
    }
    const inferredGoal = [...byConcept.values()].some(item=>item.definition && titles.has(item.term));
    const goalAvailable = goals.size > 0 || inferredGoal;
    const entries = [];
    for (const {term,concept,matches:sources,definition:defining} of byConcept.values()) {
      const matches = [...sources].sort((a,b)=>a.page-b.page || a.position-b.position);
      const find = predicate => matches.find(source => predicate(source.quote, source));
      const field = signal => find(text=>!objective.test(text) && fieldProfiles.evidence(index.profile,signal,text));
      const goal = find((text, source) => goals.has(source));
      const numeric=field('calculation'), assumptions=field('assumptions'), derivation=field('derivation'), notation=field('notation');
      const applied = find(text => application.test(text) && !objective.test(text)) || numeric;
      const rule = find(text => condition.test(text)) || assumptions, compared = find(text => contrast.test(text));
      const steps = find(text => calculation.test(text)) || derivation, infer = find(text => reasoning.test(text));
      const form = find(text => representation.test(text)) || notation;
      const substantive = find(text => key(text) !== term && !objective.test(text));
      const main = defining || applied || substantive || goal || matches[0];
      const reasonGrade = (value, reason, source) => source ? grade(value, reason, source) : grade(0, 'No matching passage found in this chapter.');
      const importanceGrades = [
        goal ? grade(3, 'Named in a learning objective.', goal) :
          reasonGrade(2, 'Inferred from the section title and explanatory text.', inferredGoal && titles.has(term) && defining),
        grade(0, 'No explicit dependency found.'),
        applied ? grade(2, applied===numeric ? 'The passage uses the concept in a calculation.' : 'Used in a worked context.', applied) :
          reasonGrade(1, 'The text explains its meaning.', defining),
        grade(0, 'Distinct applications require evidence of different uses.'),
        compared ? grade(2, 'The author contrasts concepts or uses.', compared) : grade(0, 'No explicit distinction found.')
      ];
      const depthGrades = [
        steps ? grade(2, steps===derivation ? 'The passage explains a derivation.' : 'A calculation or sequence is shown.', steps) :
          reasonGrade(1, 'The text gives a reason.', infer),
        reasonGrade(2, 'The passage states a condition or distinction affecting interpretation.', rule || compared),
        grade(0, 'No sourced prerequisite gap identified.'),
        reasonGrade(2, form===notation ? 'The passage explains notation or the quantities it represents.' : 'The passage refers to a formula or diagram.', form)
      ];
      const evidence = [];
      for (const source of [main,numeric,assumptions,derivation,notation,rule,compared,applied,steps,infer,form,goal]) {
        if (!source || evidence.some(item=>item.page===source.page && item.quote.includes(source.quote))) continue;
        evidence.push({page:source.page,quote:source.quote});
      }
      const title = names.get(term) || term;
      const section = group.sections.find(s => s.page <= main.page && s.end >= main.page);
      const sectionId = group.sections.filter(s => s.page <= main.page && s.end >= main.page).length === 1 ?
        section.id : bookIndex.sectionAt(index,main.page,main.position)?.id || null;
      const identity = concept?.scope ? title+'@'+concept.key.slice(concept.key.lastIndexOf('@')+1) : title;
      entries.push({id:idFor(groupIndex, identity), title, aliases:concept?.aliases || [], conceptKey:concept?.key, scope:concept?.scope,
        groupIndex, sectionId, origin:'local', kind:'concept',
        goalAvailable, explicitGoal:Boolean(goal && (defining || applied || substantive)), evidence, importanceGrades, depthGrades,
        explanation:main.quote, question:'How would you explain ' + title + ' using this chapter?', relations:[], reviewReason:''});
    }
    for (const entry of entries) {
      const concept = glossary.terms.get(entry.conceptKey);
      for (const rel of concept?.relations || []) {
        if (rel.from!==concept.key || rel.groupIndex!==groupIndex) continue;
        const target = glossary.terms.get(rel.to).term;
        const {id:sectionId,type,label,inferred,page,quote} = rel;
        const reason = inferred ? entry.title + ' ' + label + ' ' + target + ' in this example.' : quote;
        entry.relations.push({type,label,inferred,target,targetKey:rel.to,reason,sectionId,page,quote});
        const roleGrade = type === 'prerequisiteFor' ? 3 : type === 'supports' ? 1 : 0;
        if (roleGrade > entry.importanceGrades[1].grade) {
          entry.importanceGrades[1] = grade(roleGrade, 'The passage describes its role in ' + target + '.', rel);
        }
      }
    }
    for (const entry of classify(entries,index.profile)) {
      const limit = {brief:1, explain:2, worked:4}[entry.depthLevel];
      entry.explanation = entry.evidence.slice(0,limit).map(citation => citation.quote).join('\n\n');
      if (entry.depthLevel === 'worked') entry.question = 'How would you apply ' + entry.title + ', and which conditions matter?';
      else if (entry.depthLevel === 'explain') entry.question = 'Why does ' + entry.title + ' matter in this passage?';
    }
    return entries;
  }

  function seed(index, groupIndex) {
    if (!localCache.has(index)) localCache.set(index, new Map());
    const cache = localCache.get(index);
    const indices = groupIndex === undefined ? index.groups.map((_, i) => i) : [groupIndex];
    return indices.flatMap(i => {
      if (!index.groups[i]) throw new Error('Unknown textbook chapter.');
      if (!cache.has(i)) cache.set(i, collectLocal(index, i));
      return cache.get(i);
    });
  }

  return {importanceDimensions, depthDimensions, dimensions, idFor, personalScore, seed, fromModel};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = NotebookEngine;

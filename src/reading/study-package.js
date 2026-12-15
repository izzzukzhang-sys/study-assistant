'use strict';

const StudyPackage = (() => {
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const id = value => text(value) && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const count = value => Number.isSafeInteger(value) && value >= 0;
  // PDF.js may split off punctuation. Preserve case, superscripts and subscripts in notation.
  const normalize = value => value.normalize('NFC').trim().replace(/\s+/g,' ').replace(/\s+([.,;:!?])/g,'$1');

  function requireValid(condition, message) {
    if (!condition) throw new Error(message);
  }

  function unique(values, label, allowEmpty = false) {
    const ids = Array.isArray(values) && new Set(values);
    requireValid(ids && (allowEmpty || ids.size) && ids.size === values.length && values.every(id),
      'Check the ' + label + ' IDs. Each must be present and unique.');
    return ids;
  }

  function outline(entry) {
    return record(entry) && id(entry.id) && text(entry.title) && text(entry.overview) &&
      typeof entry.provisional === 'boolean';
  }

  function score(report) {
    if (!report.coverage.complete) return 'Coverage incomplete';
    if (!report.eligible) return 'No definitions or reusable formulas to score';
    return report.correct + '/' + report.eligible + ' · ' +
      Number((100 * report.correct / report.eligible).toFixed(1)) + '%';
  }

  function validateReport(report, readingIds) {
    const strings = values => Array.isArray(values) && values.every(text);
    const {coverage, eligible, correct, misses, unsupported, uncertain, gaps, research} = report || {};
    requireValid(record(coverage) && strings(coverage.unchecked) &&
      coverage.complete === (coverage.unchecked.length === 0) &&
      count(eligible) && count(correct) && strings(misses) && misses.length === eligible - correct &&
      strings(unsupported) && strings(uncertain), 'Check the coverage and counts in the request report.');
    requireValid(Array.isArray(gaps) && gaps.every(gap => record(gap) && id(gap.readingId) &&
      (!readingIds || readingIds.has(gap.readingId)) && text(gap.description) &&
      typeof gap.critical === 'boolean'), 'Check the learning gaps in the request report.');
    unique(gaps.map(gap => gap.id), 'learning gap', true);
    requireValid(record(research) && text(research.reason) &&
      ['skipped','declined','disabled','unresolved','supplemented'].includes(research.decision) &&
      research.recommended === (research.decision !== 'skipped') &&
      research.recommended === gaps.some(gap => gap.critical), 'Check the research decision in the request report.');
  }

  function validBox(box) {
    return Array.isArray(box) && box.length === 4 &&
      box.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
      box[0] < box[2] && box[1] < box[3];
  }

  function webCitation(url) {
    if (!text(url) || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return false;
    const parsed = new URL(url);
    return !parsed.username && !parsed.password;
  }

  function validateReading(reading, key, report) {
    requireValid(reading?.id === key && Array.isArray(reading.evidence) &&
      Array.isArray(reading.sections) && Array.isArray(reading.selfChecks) &&
      Array.isArray(reading.supplements), 'Check the contents of reading ' + key + '.');
    const evidence = unique(reading.evidence.map(ref => ref?.id), 'evidence');
    unique(reading.sections.map(section => section?.id), 'reading section');
    const items = [];
    for (const section of reading.sections) {
      requireValid(text(section.title) && Array.isArray(section.items), 'Check the sections of reading ' + key + '.');
      for (const item of section.items) {
        requireValid(text(item?.title) && ['mention','definition','formula','substitution','exercise'].includes(item.kind) &&
          evidence.has(item.evidenceId) && (item.uncertain === undefined || typeof item.uncertain === 'boolean') &&
          (item.explanation === undefined || (!item.uncertain && text(item.explanation))),
          'Check the items and evidence in reading ' + key + '.');
        items.push(item.id);
      }
    }
    unique(items, 'reading item');
    unique(reading.selfChecks.map(check => check?.id), 'self-check', true);
    for (const check of reading.selfChecks) {
      requireValid(text(check.question) && text(check.answer) && evidence.has(check.evidenceId),
        'Check the self-check and its evidence in reading ' + key + '.');
    }
    const gaps = new Set(report.gaps.filter(gap => gap.critical && gap.readingId === key).map(gap => gap.id));
    for (const supplement of reading.supplements) {
      requireValid(report.research.decision === 'supplemented' && gaps.has(supplement?.gapId) &&
        text(supplement.title) && text(supplement.text) && webCitation(supplement.url),
        'Check the web supplement, research decision and citation in reading ' + key + '.');
    }
  }

  async function validateLocations(reading, key, pages, getText) {
    const checked = new Map();
    for (const reference of reading.evidence) {
      const page = reference?.page;
      requireValid(Number.isInteger(page) && page > 0 && page <= pages && text(reference.label) &&
        (reference.box === undefined || validBox(reference.box)), 'Check the PDF page, region and label for ' + key + '.');
      if (reference.match !== undefined) {
        if (!checked.has(page)) checked.set(page, normalize(await getText(page)));
        const content = checked.get(page);
        const phrase = text(reference.match) && normalize(reference.match);
        const position = phrase ? content.indexOf(phrase) : -1;
        requireValid(position >= 0, 'The cited text was not found on PDF p. ' + page + '.');
        reference.ambiguous = !reference.box && content.indexOf(phrase, position + 1) !== -1;
      }
    }
  }

  async function open({read, digest, pages, getText}) {
    async function json(name) {
      const raw = await read(name);
      try {
        return JSON.parse(raw.replace(/^\uFEFF/,''));
      } catch {
        throw new Error('Cannot read ' + name + '. Check the study package.');
      }
    }
    const book = await json('book.json');
    requireValid(book?.format === 'study-package/v1', 'Choose a supported study package (v1).');
    requireValid(/^[a-f0-9]{64}$/.test(digest) && book.source?.sha256 === digest &&
      count(pages) && pages > 0 && book.source.pages === pages, 'Choose the matching original PDF for this study package.');
    requireValid(text(book.title) && text(book.scope) && count(book.revision) && book.revision > 0 &&
      (Object.hasOwn(book, 'reading') !== Object.hasOwn(book, 'chapters')), 'Check the study package outline.');
    const chapters = [];
    if (book.chapters !== undefined) {
      for (const key of unique(book.chapters, 'chapter')) {
        const chapter = await json('chapters/' + key + '.json');
        requireValid(outline(chapter) && chapter.id === key && Array.isArray(chapter.readings) &&
          chapter.readings.length, 'Check the chapter outline for ' + key + '.');
        chapters.push(chapter);
      }
    }
    const readings = chapters.length ? chapters.flatMap(chapter => chapter.readings) : [book.reading];
    requireValid(readings.every(outline), 'Check the reading outline.');
    const readingIds = unique(readings.map(r => r.id), 'reading');
    const report = await json('report.json');
    validateReport(report, readingIds);

    async function loadReading(key) {
      requireValid(readingIds.has(key), 'Choose a reading in this outline.');
      const reading = await json('readings/' + key + '.json');
      validateReading(reading, key, report);
      await validateLocations(reading, key, pages, getText);
      return reading;
    }

    return {book, report, chapters, readings, loadReading};
  }

  async function checkAll(options) {
    const desk = await open(options);
    let supplements = 0, scoreable = 0;
    for (const reading of desk.readings) {
      const content = await desk.loadReading(reading.id);
      supplements += content.supplements.length;
      for (const section of content.sections) {
        scoreable += section.items.filter(item => !item.uncertain &&
          (item.kind === 'definition' || item.kind === 'formula')).length;
      }
    }
    requireValid(desk.report.correct <= scoreable, 'The score exceeds the number of eligible items delivered.');
    requireValid(desk.report.research.decision !== 'supplemented' || supplements > 0,
      'The report lists research but the package has no cited supplement.');
    return desk;
  }

  return {open, checkAll, validateLocations, validateReport, webCitation, score};
})();

if (typeof module !== 'undefined') module.exports = StudyPackage;

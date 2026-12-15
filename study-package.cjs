'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {openPDF} = require('./src/reading/package-pdf.cjs');
const StudyPackage = require('./src/reading/study-package.js');

const usage = 'node study-package.cjs score REFERENCE.json CHECKS.json SCORE.json | decide SCORE.json DECISION.json RESULT.json | check FOLDER PDF | freeze REFERENCE FROZEN | inspect DRAFT PDF | prepare DRAFT PDF OUTPUT [PREVIOUS] | export FOLDER PDF OUTPUT';

class PreparationError extends Error {}
function requireInput(ok, message) {
  if (!ok) throw new PreparationError(message);
}

async function json(file) {
  try {
    return JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    throw new PreparationError('Cannot read input. Check the file and UTF-8 JSON syntax.');
  }
}

const text = value => typeof value === 'string' && value.trim().length > 0;
const identifier = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
const uniqueIds = list => Array.isArray(list) && list.every(row => identifier(row?.id)) &&
  new Set(list.map(row => row.id)).size === list.length;
const validGaps = gaps => uniqueIds(gaps) && gaps.every(gap =>
  identifier(gap.readingId) && text(gap.description) && typeof gap.critical === 'boolean');

function passed(check) {
  requireInput(typeof check?.fidelity === 'boolean' && typeof check.context === 'boolean',
    'Record separate fidelity and context checks.');
  const ok = check.fidelity && check.context;
  requireInput(ok ? !check.uncertain : text(check.reason), 'Identify unresolved notation or the specific failure.');
  return ok;
}

function score(reference, checks) {
  const {pages, unchecked, gaps, items} = reference;
  requireInput(Array.isArray(pages) && pages.length && pages.every(page => Number.isSafeInteger(page) && page > 0)
    && Array.isArray(unchecked) && unchecked.every(text) && validGaps(gaps), 'Check the requested pages, unchecked locations and learning gaps.');
  requireInput(uniqueIds(items) && items.every(item => ['definition', 'formula'].includes(item.kind) &&
    text(item.label) && pages.includes(item.page)), 'Use distinct in-scope references for definitions and reusable formulas.');
  const references = new Map(items.map(item => [item.id, item]));
  const captured = new Set();
  const uncertain = [], unsupported = [];
  requireInput(uniqueIds(checks), 'Use one distinct check per candidate.');
  for (const check of checks) {
    requireInput(['definition', 'formula', 'mention', 'substitution', 'exercise', 'visual', 'inferred', 'unavailable', 'prerequisite', 'connection', 'step'].includes(check.kind),
      'Unknown candidate kind.');
    if (passed(check)) {
      requireInput(!('recheck' in check), 'Only a failed item can be rechecked.');
    } else {
      requireInput(check.recheck && !Object.hasOwn(check.recheck, 'recheck'), 'Recheck a failed item exactly once.');
      if (!passed(check.recheck)) {
        (check.recheck.uncertain ? uncertain : unsupported).push(check.recheck.reason);
        continue;
      }
    }
    if (!['definition', 'formula'].includes(check.kind)) continue;
    const item = references.get(check.reference);
    if (item?.kind === check.kind) captured.add(item.id);
    else unsupported.push('No matching reference for ' + check.id);
  }
  const recommended = gaps.some(gap => gap.critical);
  const reason = recommended ? 'The source leaves a learning-critical question unanswered.'
    : 'No learning-critical gap was identified in the reviewed material.';
  return {
    coverage:{complete:!unchecked.length, unchecked},
    correct:captured.size, eligible:items.length,
    misses:items.filter(item => !captured.has(item.id)).map(item => item.label),
    unsupported, uncertain, gaps,
    research:{recommended, reason:text(reference.reason) ? reference.reason : reason}
  };
}

function cited(response) {
  return response?.supported === true && text(response.title) && text(response.text) &&
    StudyPackage.webCitation(response.url);
}

function decide(score, input) {
  requireInput(validGaps(score.gaps) && score.research && !Object.hasOwn(score.research, 'decision'),
    'Start with a scored request that has no previous research decision.');
  const critical = score.gaps.filter(gap => gap.critical);
  requireInput(score.research.recommended === Boolean(critical.length), 'Check the research recommendation.');
  let decision = 'skipped';
  const handoff = [], supplements = [];
  if (critical.length) {
    requireInput(typeof input?.approved === 'boolean', 'Resolve the learner’s decision once for all critical gaps.');
    if (!input.approved) decision = 'declined';
    else if (input.webEnabled !== true) decision = 'disabled';
    else {
      const responses = Array.isArray(input.responses) ? input.responses : [];
      for (const gap of critical) {
        handoff.push(gap.description);
        const response = responses.find(entry => entry?.gapId === gap.id);
        if (cited(response)) {
          const {gapId, text, title, url} = response;
          supplements.push({gapId, text, title, url});
        }
      }
      decision = supplements.length ? 'supplemented' : 'unresolved';
    }
  }
  const report = {...score, research:{...score.research, decision}};
  StudyPackage.validateReport(report);
  return {report, handoff, supplements};
}

async function packageFiles(folder) {
  const files = new Map();
  async function list(directory, prefix) {
    requireInput((await fs.lstat(directory)).isDirectory(), 'Select a package folder without links.');
    for (const entry of await fs.readdir(directory, {withFileTypes:true})) {
      const name = prefix + entry.name;
      const file = path.join(directory, entry.name);
      if (!prefix && ['chapters', 'readings'].includes(name)) {
        await list(file, name + '/');
      } else if (entry.name !== '.DS_Store') {
        requireInput(entry.isFile() && entry.name.endsWith('.json'), 'Keep only package JSON files in the selected folder.');
        files.set(name, file);
      }
    }
  }
  await list(folder, '');
  return files;
}

async function check(folder, pdfFile) {
  const files = await packageFiles(folder);
  const bytes = await fs.readFile(pdfFile);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pdf = await openPDF(bytes).catch(() => { throw new PreparationError('Cannot open the supplied PDF.'); });
  let reading = 0, current = 'book.json';
  async function read(name) {
    current = name;
    if (name.startsWith('readings/')) reading++;
    const file = files.get(name);
    requireInput(file, 'A file named by the outline is missing or repeated.');
    files.delete(name);
    const stat = await fs.lstat(file);
    requireInput(stat.isFile() && stat.size <= 2 * 1024 * 1024, 'Use regular JSON files of at most 2 MiB each.');
    return new TextDecoder('utf-8', {fatal:true}).decode(await fs.readFile(file));
  }
  try {
    const desk = await StudyPackage.checkAll({read, digest, pages:pdf.pages, getText:pdf.getText});
    requireInput(!files.size, 'Remove unlisted files from the package.');
    const count = desk.readings.length;
    return 'Checked ' + count + (count === 1 ? ' reading. ' : ' readings. ') + StudyPackage.score(desk.report);
  } catch (error) {
    if (error instanceof PreparationError) throw error;
    const location = reading ? 'reading ' + reading : 'package metadata';
    const id = path.basename(current, '.json');
    const detail = /^(Check |Choose |The |Cannot read )/.test(error.message)
      ? error.message.replaceAll(current, 'the JSON file').replaceAll(' ' + id + '.', ' this record.') : 'Verify the JSON and PDF.';
    throw new PreparationError('Unable to validate ' + location + '. ' + detail);
  } finally {
    await pdf.close();
  }
}

async function run(args) {
  const [command, first, second, output] = args;
  if (!command || command === 'help') return usage;
  if ((command==='check' && args.length===3 && await fs.stat(path.join(first,'manifest.json')).catch(()=>false)) ||
      (command==='inspect' && args.length===3) || (command==='prepare' && [4,5].includes(args.length)) || (command==='export' && args.length===4)) {
    try {
      return await require('./src/reading/markdown-delivery.cjs').run(command,first,second,output,args[4]);
    } catch(error) {
      if (error.code || error instanceof SyntaxError || error instanceof TypeError) throw error;
      throw new PreparationError(error.message);
    }
  }
  if (command==='freeze' && args.length===3) {
    const reference=require('./src/reading/markdown-review.cjs').freeze(await json(first));
    await fs.writeFile(second,JSON.stringify(reference,null,2)+'\n',{flag:'wx',mode:0o600});
    return 'Frozen source inventory.';
  }
  if (command === 'check' && args.length === 3) return check(first, second);
  requireInput(['score', 'decide'].includes(command) && args.length === 4, usage);
  const prepare = command === 'score' ? score : decide;
  const data = prepare(await json(first), await json(second));
  await fs.writeFile(output, JSON.stringify(data, null, 2) + '\n', {flag:'wx', mode:0o600});
  return command === 'score' ? StudyPackage.score(data) : 'Research ' + data.report.research.decision + '.';
}

module.exports = {score, decide};

if (require.main === module) run(process.argv.slice(2)).then(console.log).catch(error => {
  if (error instanceof PreparationError) console.error(error.message);
  else if (error.code === 'EEXIST') console.error('Choose a new output file. Existing files are preserved.');
  else console.error('Cannot prepare the package. Check the inputs and file permissions.');
  process.exitCode = 1;
});

'use strict';

const StudyItems = (() => {
  const present = value => typeof value === 'string' && value.trim().length > 0;

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function requireFields(fields, ...names) {
    for (const name of names) check(present(fields[name]), 'Provide the ' + name + ' field.');
  }

  function concept(fields) {
    requireFields(fields, 'Term', 'Sense', 'Role', 'Status');
    const statuses = new Map([['Definition','definition'], ['Mention','mention'],
      ['Inferred meaning','inferred'], ['Definition unavailable','unavailable']]);
    const kind = statuses.get(fields.Status);
    check(kind && ['core','supporting','assumed prerequisite','incidental'].includes(fields.Role),
      'Check the concept role and definition status.');
    check((kind === 'definition') === present(fields.Definition) &&
      (kind === 'inferred') === present(fields['Inferred meaning']),
      'Keep a stated definition separate from a mention or inferred meaning.');
    if (kind === 'unavailable') requireFields(fields, 'Search extent', 'Place of need');
    return {kind};
  }

  function arithmetic(value, answerText) {
    const parts = /^([+-]?\d{1,30}(?:\.\d{1,30})?)\s*([*/+×÷-])\s*([+-]?\d{1,30}(?:\.\d{1,30})?)\s*=\s*([+-]?\d{1,30}(?:\.\d{1,30})?)$/.exec(value);
    if (!parts) return false;
    const [,left,op,right,answer] = parts;
    if (answerText !== undefined && answerText.match(/^[+-]?\d+(?:\.\d+)?(?=$|\s)/)?.[0] !== left) return false;
    const numbers = [left, right, answer];
    const precision = Math.max(...numbers.map(n => n.split('.')[1]?.length || 0));
    const scale = 10n ** BigInt(precision);
    const [x,y,z] = numbers.map(n => {
      const [whole, fraction = ''] = n.split('.');
      return BigInt(whole + fraction.padEnd(precision, '0'));
    });
    if (op === '+') return x + y === z;
    if (op === '-') return x - y === z;
    if (op === '*' || op === '×') return x * y === z * scale;
    return y !== 0n && x * scale === y * z;
  }

  function equation(fields) {
    const {Status = 'Reusable equation'} = fields;
    const derivations = ['Textbook derivation', 'AI-expanded textbook derivation', 'Independent AI derivation'];
    check(Object.keys(fields).every(name => !/derivation/i.test(name) || derivations.includes(name)),
      'Label the source of each derivation.');
    if (Status === 'Uncertain notation' || Status === 'Source only') {
      check(!['Equation','AI explanation','Interpretation',...derivations].some(name => fields[name]),
        'Keep uncertain notation and unchecked reconstructions out of the accepted equation.');
      return {kind:'formula', uncertain:Status === 'Uncertain notation'};
    }
    requireFields(fields, 'Equation', 'Variables', 'Conditions', 'Interpretation');
    check(['Reusable equation','Substitution'].includes(Status) &&
      ['Notation check','Reasoning check','Units check'].every(name => fields[name] === 'Pass'),
      'Check the equation type, printed notation, reasoning and units.');
    if (fields['Numerical check']) check(arithmetic(fields['Numerical check']), 'Check the numerical calculation.');
    return {kind:Status === 'Substitution' ? 'substitution' : 'formula'};
  }

  function visual(fields) {
    requireFields(fields, 'Caption', 'Description', 'Interpretation', 'Visual type');
    check(['Chart','Table','Diagram','Illustration'].includes(fields['Visual type']), 'Identify the visual type.');
    if (fields['Source only']) {
      check(!fields.Asset && fields['Visual check'] !== 'Pass', 'Keep the original visual without a reconstruction.');
    } else {
      requireFields(fields, 'Asset', 'Transformations');
      check(/^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.png$/i.test(fields.Asset), 'Use a local PNG asset.');
      check(fields['Visual check'] === 'Pass' &&
        Object.keys(fields).every(key => !key.endsWith(' check') || fields[key] === 'Pass'),
        'Keep the source only until the visual passes review.');
    }
    return {kind:'visual'};
  }

  function exercise(fields, origin) {
    requireFields(fields, 'Set', 'Number', 'Question');
    check(['textbook','generated'].includes(origin), 'Separate generated practice from textbook exercises.');
    if (!fields.Answer) {
      requireFields(fields, 'Obstacle');
      return {kind:'exercise', verification:'Unresolved', scoreable:false};
    }
    requireFields(fields, 'Method', 'Reasoning', 'Check type', 'Method check', 'Key status');
    const status = fields['Key status'];
    check(['Agrees','Conflicts','Absent','Pending'].includes(status), 'Check the key status.');
    if (status !== 'Pending') requireFields(fields, 'Key search');
    if (['Agrees','Conflicts'].includes(status)) requireFields(fields, 'Published answer', 'Reconciliation');
    else check(!fields['Published answer'], 'Reconcile the published answer after the key search.');

    const type = fields['Check type'];
    check(['Calculation','Proof','Algebra','Conceptual','Multiple choice','Open response'].includes(type),
      'Choose a check type for this exercise.');
    const calculation = type === 'Calculation';
    const reverse = fields['Reverse calculation'];
    if (reverse) check(calculation && arithmetic(reverse, fields.Answer), 'Check the answer and reverse calculation.');
    const checked = fields['Method check'] === 'Pass' && present(fields.Check) &&
      (!calculation || (fields['Precision check'] === 'Pass' && present(reverse)));
    const verification = !checked || status === 'Pending' ? 'Unverified' :
      status === 'Conflicts' ? 'Disputed' : status === 'Agrees' ? 'Textbook confirmed' : 'Independently verified';
    return {kind:'exercise', verification, scoreable:checked && ['Agrees','Absent'].includes(status)};
  }

  const readers = {concept, equation, visual, exercise};

  function normalize(item) {
    const {fields} = item;
    check(Object.hasOwn(readers, item.type), 'Check the learning item type.');
    const result = {...item, ...readers[item.type](fields, item.origin)};
    if (fields['AI explanation']) result.explanation = fields['AI explanation'];
    return result;
  }

  return {normalize};
})();

if (typeof module !== 'undefined') module.exports = StudyItems;

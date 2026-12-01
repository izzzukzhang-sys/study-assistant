'use strict';

const Practice = (() => {
  const questions = [
    {
      id: 'single-payment', version: 0, prompt: 'What is the present value of 110 due in one year at a 10% annual discount rate?',
      choices: ['100', '110', '121'], answer: 0,
      explanation: 'Divide 110 by 1.10 to express the future payment in today’s money.'
    },
    {
      id: 'compare-payments', version: 1, prompt: 'At a 5% annual discount rate, which is worth more today: 200 now or 210 in two years?',
      choices: ['210 in two years', '200 now', 'They have the same value'], answer: 1,
      explanation: 'Discount 210 twice: 210 ÷ 1.05² is about 190.48, which is below 200.'
    },
    {
      id: 'project-payment', version: 2, prompt: 'A project costs 500 today and pays 605 in two years. At a 10% annual discount rate, what is its NPV?',
      choices: ['105', '50', '0'], answer: 2,
      explanation: 'The discounted inflow is 605 ÷ 1.10² = 500. Subtract the initial cost of 500.'
    }
  ];

  function parseAttempts(raw) {
    if (typeof raw !== 'string') return [];
    let attempts;
    try { attempts = JSON.parse(raw); }
    catch { return []; }
    if (!Array.isArray(attempts)) return [];
    return attempts.filter(attempt => attempt && typeof attempt === 'object' && !Array.isArray(attempt) &&
      questions.some(question => question.id === attempt.id) &&
      typeof attempt.correct === 'boolean' && typeof attempt.unaided === 'boolean' &&
      typeof attempt.session === 'string' && attempt.session.trim().length > 0 &&
      Number.isSafeInteger(attempt.time) && attempt.time >= 0 && typeof attempt.explanation === 'string');
  }

  function questionFor(question, attempts) {
    const version = attempts.filter(attempt => attempt.id === question.id).length;
    if (!version) return question;
    const value = 250 + version * 50;
    const futureWins = version % 2 === 1;
    const premium = futureWins ? 1.25 : 1.15;
    const variant = question.version === 0
      ? {prompt: 'At a 20% annual discount rate, what is the present value of ' + (value * 6 / 5) + ' due in one year?',
         choices: [value + 50, value, value - 50], answer: 1,
         explanation: 'Divide the future amount by 1.20 to get ' + value + '.'}
      : {prompt: 'At a 10% annual discount rate, which is worth more today: ' + value + ' now or ' + (value * premium).toFixed(2) + ' in two years?',
         choices: ['The future payment', 'They have the same value', 'The payment today'], answer: futureWins ? 0 : 2,
         explanation: 'The two-year payment would need to be at least 121% of the amount available today to match its present value.'};
    return {...question, ...variant};
  }

  function plan(attempts, session, reviewed = new Set()) {
    const successes = questions.slice(0, 2).map(question =>
      attempts.findIndex(attempt => attempt.id === question.id && attempt.correct && attempt.unaided)
    );
    const missing = successes.indexOf(-1);
    if (missing !== -1) {
      return {phase: 'practice', blocksReading: false, question: questionFor(questions[missing], attempts)};
    }
    const qualificationIndex = Math.max(...successes);
    const delayed = attempts.find((attempt, index) => index > qualificationIndex && attempt.id === questions[2].id);
    if (delayed) {
      return delayed.correct || reviewed.has(delayed.eventId || '1')
        ? {phase: 'ready', blocksReading: false, delayed}
        : {phase: 'review', blocksReading: true, delayed};
    }
    return Number(session.split('-')[0]) > attempts[qualificationIndex].time
      ? {phase: 'check', blocksReading: true, question: questions[2]}
      : {phase: 'paused', blocksReading: false};
  }

  return {plan,parseAttempts};
})();

if (typeof module !== 'undefined') module.exports = Practice;

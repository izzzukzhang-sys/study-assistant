'use strict';

const Study = (() => {
  const passages = {
    present: {
      name: 'Present value', page: 71, end: 72, reading: 4, requires: [],
      task: 'Discount a single future payment in Module 4.1. Stop after the first zero-coupon bond example.',
      why: 'A cash flow has to be expressed at a common date before you can compare it with another payment.'
    },
    npv: {
      name: 'Net present value', page: 431, end: 432, reading: 24, requires: ['present'],
      task: 'Read the Net Present Value subsection, then follow the project cash flows on the next page.',
      why: 'Move from discounting one payment to combining several. Here the rate is given and the resulting value is the unknown.'
    },
    irr: {
      name: 'Internal rate of return', page: 433, reading: 24, requires: ['npv'],
      task: 'Read the opening explanation of IRR. Identify the rate that makes the discounted inflows cover the outflows.',
      why: 'Reverse the NPV question. The cash flows are known, and you are solving for the rate. This prepares you for the portfolio calculation.'
    },
    money: {
      name: 'Money-weighted return', page: 47, end: 48, reading: 3, requires: ['irr'],
      task: 'Follow the investor’s deposits, dividend and final withdrawal in Module 3.1. Explain why their timing matters.',
      why: 'The book applies IRR to an investor’s own cash flows. Connecting the portfolio example to IRR gives the calculated return an interpretation.'
    },
    income: {
      name: 'Income return', page: 19, reading: 1, requires: [],
      task: 'Separate the price change from the cash paid out during the holding period.',
      why: 'Dividend yield first appears as an example of the income component of return.'
    },
    dividends: {
      name: 'Dividends', page: 35, reading: 2, requires: ['income'],
      task: 'Read the paragraph on equities and locate the payment that flows from the issuer to the shareholder.',
      why: 'The earlier return calculation included a cash payment. Here you see where it comes from and why its amount can vary.'
    },
    yield: {
      name: 'Dividend yield', page: 80, reading: 4, requires: ['dividends'],
      task: 'Locate the expected dividend in the constant-growth model and compare it with the current share price.',
      why: 'The income concept returns in valuation. The dividend here is expected, whereas the earlier holding-period calculation used income already received.'
    }
  };

  const connections = [
    { from: 'present', to: 'npv', label: 'is used to calculate', inferred: true,
      reason: 'Page 71 discounts one cash flow. Page 431 sums the present values of the project’s cash flows. The single-payment calculation appears inside the project calculation.' },
    { from: 'npv', to: 'irr', label: 'equals zero at the',
      reason: 'On page 432 the project’s NPV follows from a given rate. Page 433 defines IRR by the value of NPV at that rate.' },
    { from: 'money', to: 'irr', label: 'is a portfolio application of',
      reason: 'Page 47 explicitly identifies money-weighted return as an IRR. Compare the investor’s cash flows on page 48 with the project cash flows on page 433.' },
    { from: 'income', to: 'dividends', label: 'can come from',
      reason: 'Page 19 includes dividends in the income part of return. Page 35 describes the company as the source of the payment.' },
    { from: 'dividends', to: 'yield', label: 'enter the numerator of',
      reason: 'Page 35 describes dividend payments. Page 80 divides the expected dividend per share by the current share price.' },
    { from: 'income', to: 'yield', label: 'connects to equity valuation through', inferred: true,
      reason: 'Compare the observed income on page 19 with the expected dividend on page 80. The valuation model puts a forward-looking version of the income component to work.' },
    { from: 'dividends', to: 'money', label: 'affect the cash flows used in', inferred: true,
      reason: 'The distribution introduced on page 35 changes the investor’s cash contribution in the example on page 48. It is one reason to trace the actual cash flows.' }
  ];

  const goals = {
    portfolio: {
      name: 'Money-weighted return', target: 'money',
      starts: {
        application: { label: 'Start with the portfolio example', known: ['irr'] },
        discounting: { label: 'Review NPV and IRR', known: ['present'] },
        fundamentals: { label: 'Start with discounting', known: [] }
      }
    },
    valuation: {
      name: 'Dividend yield in valuation', target: 'yield',
      starts: {
        fundamentals: { label: 'Start with the income part of return', known: [] },
        dividends: { label: 'Start with dividends', known: ['income'] },
        application: { label: 'Go straight to valuation', known: ['dividends'] }
      }
    }
  };

  function planFor(goalId, startId, book = {goals, passages}) {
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

  function pageLabel(id, source = passages) {
    const {page, end} = source[id];
    return end && end > page ? 'pp. ' + page + '–' + end : 'p. ' + page;
  }
  return { passages, goals, connections, planFor, pageLabel };
})();

if (typeof module !== 'undefined') module.exports = Study;

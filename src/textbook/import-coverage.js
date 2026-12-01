'use strict';

const ImportCoverage = (() => {
  function range(pages, start, end) {
    const coverage = {total: Math.max(0, end - start + 1), checked: 0, recovered: [], unverified: [], unchecked: []};
    for (let n = start; n <= end; n++) {
      const record = pages[n - 1];
      if (!record) {
        coverage.unchecked.push(n);
        continue;
      }
      coverage.checked++;
      if (!record.text || record.textSource === 'unverified') coverage.unverified.push(n);
      else if (record.textSource === 'ocr') coverage.recovered.push(n);
    }
    return coverage;
  }

  function summarize(pages) {
    return range(pages, 1, pages.length);
  }

  function describe(coverage) {
    const pages = count => count === 1 ? 'page' : 'pages';
    const details = [coverage.checked + ' of ' + coverage.total + ' PDF pages checked.'];
    if (coverage.recovered.length) details.push('Text recovered on ' + coverage.recovered.length + ' ' + pages(coverage.recovered.length) + '.');
    if (coverage.unverified.length) details.push('Text unverified on ' + coverage.unverified.length + ' ' + pages(coverage.unverified.length) + '.');
    return details.join(' ');
  }

  return {range, summarize, describe};
})();

const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir, homedir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const appURL = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const cfaPDF = process.env.CFA_BOOK1_PDF || path.join(homedir(), 'Desktop/Study Assistant/CFA level 1/CFA 2027 Level I Schweser Notes Book 1.pdf');

async function waitForBook(page, title) {
  await page.waitForFunction(expected => !document.querySelector('#desk-content').hidden &&
    !document.querySelector('#attach').disabled && (!expected || document.querySelector('#book-name').textContent === expected),
  title, {timeout:90000});
}

async function browserProfile(t) {
  const directory = path.resolve(tmpdir());
  const profile = await mkdtemp(path.join(directory, 'study-desk-browser-'));
  const contexts = [];
  t.after(async () => {
    try {
      await Promise.all(contexts.map(context => context.close()));
    } finally {
      const resolved = path.resolve(profile);
      assert.equal(path.dirname(resolved), directory);
      assert.ok(path.basename(resolved).startsWith('study-desk-browser-'));
      await rm(resolved, { recursive: true, force: true });
    }
  });
  return async () => {
    const context = await chromium.launchPersistentContext(profile, {
      executablePath: process.env.STUDY_CHROME,
      headless: true,
      offline: true,
      args: ['--disable-background-networking', '--disable-component-update']
    });
    contexts.push(context);
    return context;
  };
}

// Two text pages without bookmarks exercise the chapter-heading fallback.
function textbook(name, term, bodies) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>'];
  const pdfString = value => value.replace(/[\\()]/g, '\\$&');
  for (const [i, title] of ['Chapter 1 Motion', 'Chapter 2 Systems'].entries()) {
    const lines = Array.isArray(bodies[i]) ? bodies[i] : [bodies[i]];
    const stream = 'BT /B 18 Tf 40 740 Td (' + title + ') Tj 0 -30 Td /B 12 Tf (' + pdfString(term) +
      ') Tj /R 12 Tf (' + pdfString(lines[0]) + ') Tj' +
      lines.slice(1).map(line=>' 0 -18 Td ('+pdfString(line)+') Tj').join('') + ' ET';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /B 7 0 R /R 8 0 R >> >> /Contents ' + (4 + i * 2) + ' 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream'
    );
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(body.length);
    body += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = body.length;
  body += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(body) };
}

module.exports = { appURL, cfaPDF, browserProfile, textbook, waitForBook };

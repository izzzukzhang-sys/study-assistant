'use strict';

const ReadingPlan = (() => {
  const storageKey = 'reading-plan';
  const maxBytes = 64 * 1024;
  const header = /^<!-- study-desk-reading-plan\/v1 sha256=([a-f0-9]{64}) scope=(study|exam) -->$/i;
  const gradedSections = new Set(['Core concepts', 'Supporting notes']);
  const normalize = text => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  function citation(target, pages) {
    if (!target.startsWith('#page=')) return { error: 'Use a textbook PDF page link.' };
    const fields = new URLSearchParams(target.slice(1));
    const keys = [...fields.keys()];
    if (keys.some(key => !['page', 'match', 'kind', 'box'].includes(key)) || new Set(keys).size !== keys.length) {
      return { error: 'Invalid PDF locator.' };
    }
    const page = Number(fields.get('page'));
    if (!/^[1-9]\d*$/.test(fields.get('page')) || !pages[page - 1]) {
      return { error: 'Page is outside this PDF.' };
    }
    const match = normalize(fields.get('match') || '');
    const kind = fields.get('kind') || 'source';
    if (!['source', 'objective', 'practice'].includes(kind) || ((fields.has('match') || kind !== 'source') && !/[\p{L}\p{N}]/u.test(match))) {
      return { error: 'Provide the printed objective or practice locator.' };
    }
    if (match && !normalize(pages[page - 1].text).includes(match)) {
      return { error: 'Locator text could not be found on PDF p. ' + page + '.' };
    }
    let box;
    if (fields.has('box')) {
      const parts = fields.get('box').split(',');
      box = parts.map(Number);
      if (parts.length !== 4 || parts.some(part => !/^(?:[01](?:\.\d+)?|\.\d+)$/.test(part)) ||
          box.some(value => value > 1) || box[0] >= box[2] || box[1] >= box[3]) {
        return { error: 'Invalid highlighted region on PDF p. ' + page + '.' };
      }
    }
    return { page, box, match, kind };
  }

  function inline(text, pages) {
    const parts = [];
    let start = 0;
    for (const token of text.matchAll(/\[([^\]\n]+)\]\(([^)\n]*)\)|\*\*([^*\n]+)\*\*/g)) {
      if (token.index > start) parts.push({ text: text.slice(start, token.index) });
      if (token[3]) parts.push({ text: token[3], bold: true });
      else parts.push({ text: token[1], citation: citation(token[2], pages) });
      start = token.index + token[0].length;
    }
    if (start < text.length) parts.push({ text: text.slice(start) });
    return parts;
  }

  function blocks(lines, pages) {
    return lines.join('\n').trim().split(/\n\s*\n/).filter(Boolean).map(block => {
      const rows = block.split('\n');
      if (rows.every(row => row.startsWith('- '))) {
        return { items: rows.map(row => inline(row.slice(2), pages)) };
      }
      return { parts: inline(rows.join(' '), pages) };
    });
  }

  function review(content, requiresExamEvidence) {
    const references = content.flatMap(block => block.parts || block.items.flat()).flatMap(part => part.citation || []);
    if (references.some(ref => ref.error)) return 'Check the flagged PDF citations.';
    if (!references.length) return 'Add a PDF citation for this step.';
    if (!content.some(block => block.parts?.[0]?.bold && block.parts[0].text === 'Why.' &&
        block.parts.slice(1).some(part => !part.citation && part.text.trim()))) {
      return 'Explain why this step belongs here.';
    }
    if (requiresExamEvidence && !references.some(ref => ref.kind === 'objective')) {
      const practice = new Set(references.filter(ref => ref.kind === 'practice').map(ref => ref.page + ':' + ref.match));
      if (practice.size < 2) return 'Cite a stated learning objective or distinct practice items.';
    }
    return '';
  }

  function parse(markdown, book) {
    if (typeof markdown !== 'string' || new TextEncoder().encode(markdown).length > maxBytes) {
      throw new Error('Choose a Markdown reading plan of 64 KB or less.');
    }
    const [identity, titleLine, ...body] = markdown.trim().split(/\r?\n/).map(line => line.trim());
    const metadata = identity.match(header);
    const title = titleLine?.match(/^# (\S.*)$/)?.[1];
    const invalid = 'Choose a Study Desk Markdown reading plan with a title and at least one Core concepts step.';
    if (!metadata || !title) throw new Error(invalid);
    if (metadata[1].toLowerCase() !== book.digest) {
      throw new Error('Open the same textbook PDF before importing this reading plan.');
    }
    const intro = { lines: [], steps: [] };
    const sections = new Map();
    let section = intro, current = intro;
    for (const line of body) {
      if (line.startsWith('## ')) {
        const name = line.slice(3);
        if (sections.has(name)) throw new Error('Use each reading plan section heading once.');
        section = current = { title: name, lines: [], steps: [] };
        sections.set(name, section);
      } else if (line.startsWith('### ') && gradedSections.has(section.title)) {
        current = { title: line.slice(4), lines: [] };
        section.steps.push(current);
      } else {
        current.lines.push(line);
      }
    }
    if (!sections.get('Core concepts')?.steps.length) throw new Error(invalid);
    const pages = book.index.pages;
    return {
      title,
      intro: blocks(intro.lines, pages),
      sections: [...sections.values()].map(({title, lines, steps}) => ({
        title,
        content: blocks(lines, pages),
        steps: steps.map(step => {
          const content = blocks(step.lines, pages);
          return { title: step.title, content, review: review(content, title === 'Core concepts' && metadata[2].toLowerCase() === 'exam') };
        })
      }))
    };
  }

  function render(plan, escapeHTML, link) {
    if (!plan) return '<section class="panel reading"><h1>Reading plan</h1><p>Import a Markdown plan for this textbook to follow its steps and open their PDF sources.</p></section>';
    const inlineHTML = parts => parts.map(({text, bold, citation}) => {
      if (citation?.error) return '<span class="plan-warning">' + escapeHTML(text) + ' (' + escapeHTML(citation.error) + ')</span>';
      if (citation) return link(citation, text + ' · PDF p. ' + citation.page, text);
      return bold ? '<strong>' + escapeHTML(text) + '</strong>' : escapeHTML(text);
    }).join('');
    const contentHTML = blocks => blocks.map(({parts, items}) => items
      ? '<ul>' + items.map(item => '<li>' + inlineHTML(item) + '</li>').join('') + '</ul>'
      : '<p>' + inlineHTML(parts) + '</p>').join('');
    const sectionHTML = ({title, content, steps}) => {
      const core = title === 'Core concepts';
      const mixed = steps.some(step => step.review);
      const list = core ? 'ol' : 'ul';
      const heading = core && mixed ? 'Reading steps' : title;
      const rows = steps.map(step => '<li><h3>' + escapeHTML(step.title) + '</h3>' +
        (step.review ? '<p class="plan-warning"><strong>Needs review.</strong> ' + escapeHTML(step.review) + '</p>'
          : core && mixed ? '<p class="reading-meta">Core concept</p>' : '') + contentHTML(step.content) + '</li>').join('');
      return '<section><h2>' + escapeHTML(heading) + '</h2>' + contentHTML(content) +
        (rows ? '<' + list + ' class="plan-steps">' + rows + '</' + list + '>' : '') + '</section>';
    };
    return '<article class="panel reading reading-plan" aria-labelledby="reading-plan-title">' +
      '<h1 id="reading-plan-title" tabindex="-1">' + escapeHTML(plan.title) + '</h1>' +
      contentHTML(plan.intro) + plan.sections.map(sectionHTML).join('') + '</article>';
  }

  return { storageKey, maxBytes, parse, render };
})();

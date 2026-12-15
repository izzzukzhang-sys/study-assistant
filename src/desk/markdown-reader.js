'use strict';

const MarkdownReader = (() => {
  const labels = {definition:'Definition', mention:'Mention', inferred:'Inferred meaning',
    unavailable:'Definition unavailable', formula:'Reusable equation', substitution:'Worked substitution',
    visual:'Visual', exercise:'Exercise'};

  function content(source, reading, link, html) {
    function paragraph(value, title) {
      return value ? '<p>' + (title ? '<strong>' + html(title) + '</strong> · ' : '') + html(value) + '</p>' : '';
    }
    function layer(title, body) {
      return body ? '<details><summary>' + html(title) + '</summary>' + body + '</details>' : '';
    }
    function material(item) {
      const f = item.fields;
      const fields = (...names) => names.map(key => paragraph(f[key],key)).join('');
      const layers = (...names) => names.map(key => layer(key,paragraph(f[key]))).join('');
      if (item.type === 'concept') {
        return (f.Term !== item.title ? fields('Term') : '') + fields('Sense','Role') +
          paragraph(f.Definition) + (item.kind === 'mention' ? paragraph('Definition unavailable.') : '') +
          fields('Inferred meaning','Prerequisite','Place of need','Search extent') +
          layers('AI explanation','Intuition','Example','Misconceptions');
      }
      if (item.type === 'equation') {
        if (f.Status === 'Source only') return paragraph('Use the printed equation in the original source.','Source only');
        if (item.uncertain || f.Status === 'Uncertain notation') {
          return '<p class="plan-warning">Uncertain notation. Check the original before using this equation.</p>';
        }
        return '<p class="package-equation">' + html(f.Equation) + '</p>' +
          fields('Variables','Conditions','Interpretation') +
          layers('Textbook derivation','AI-expanded textbook derivation','Independent AI derivation','AI explanation');
      }
      if (item.type === 'visual') {
        const image = item.assetUrl ? '<img src="' + html(item.assetUrl) + '" alt="' + html(f.Description) + '">' : '';
        return '<figure>' + image + '<figcaption>' + html(f.Caption) + '</figcaption></figure>' +
          fields('Visual type','Description','Transformations','Source only','Interpretation') + layers('AI explanation');
      }
      if (item.type === 'exercise') {
        return paragraph(f.Set + ' · ' + f.Number) + paragraph(f.Question) + fields('Essential choices','Figure') +
          '<div class="exercise-checks">' + layers('Optional choices','Hint') +
          layer('Reasoning',fields('Method','Reasoning','AI explanation')) + layers('Answer') +
          layer('Reconciliation',paragraph(item.verification,'Verification') +
            fields('Obstacle','Check type','Check','Method check','Precision check','Reverse calculation',
              'Key status','Key search','Published answer','Reconciliation') +
            (item.scoreable ? '' : paragraph('Excluded from correctness scoring.'))) + '</div>';
      }
      throw new Error('This learning item cannot be displayed.');
    }
    function renderItem(item) {
      const label = item.origin === 'generated' ? 'Generated practice' :
        item.type === 'equation' && !item.fields.Equation ? 'Formula reference' : labels[item.kind];
      return '<div class="package-item" tabindex="-1" data-learning-item="' + html(item.id) + '">' +
        '<p class="eyebrow">' + html(label) + '</p><h3>' + html(item.title) + '</h3>' + material(item) +
        '<p><strong>Source evidence</strong> · ' + link(item.evidenceId,null,item.id) + '</p></div>';
    }
    function group(items, title) {
      return items.length ? '<section>' + (title ? '<h2>' + html(title) + '</h2>' : '') +
        items.map(renderItem).join('') + '</section>' : '';
    }
    const title = source.readingById.get(reading.id).title;
    const exercises = reading.sections.flatMap(section => section.items.filter(item => item.type === 'exercise'));
    return reading.sections.map(section => group(section.items.filter(item => item.type !== 'exercise'),
      section.title === title || section.title === section.items[0].title ? '' : section.title)).join('') +
      group(exercises.filter(item => item.origin !== 'generated'),'Exercises') +
      group(exercises.filter(item => item.origin === 'generated'),'Generated practice');
  }

  function connect(root, source, reading, trail, select, html, citation) {
    const {items,links,steps,topics} = source.navigation;
    const listed = items.filter(item => item.kind !== 'step' && item.kind !== 'connection');
    const byId = new Map(listed.map(item => [item.id,item]));
    const article = root.querySelector('#package-reading');
    const back = document.createElement('button');
    back.className = 'secondary package-return';
    back.hidden = !trail.length;
    back.textContent = '← Back to reading';
    article.prepend(back);

    function jump(id, label) {
      const target = byId.get(id);
      if (!target) throw new Error('A required connection has no learning item.');
      const context = target.readingId !== reading.id ? ' · ' + source.readingById.get(target.readingId).title : '';
      return '<button type="button" class="text-action" data-jump="' + html(id) + '">' +
        html(label || target.title) + html(context) + '</button>';
    }
    function related(item) {
      const connections = [];
      for (const link of links) {
        const forward = link.from === item.id;
        if (!forward && link.to !== item.id && (!item.conceptId || link.to !== item.conceptId)) continue;
        const to = forward ? link.to : link.from;
        const targets = byId.has(to) ? [byId.get(to)] : listed.filter(target => target.conceptId === to);
        const destination = link.pending ? '<span class="muted">Pending · ' + html(link.label) + '</span>' :
          targets.map(target => jump(target.id)).join(', ');
        const relation = html(link.relation) + ' · ' + html(link.basis);
        connections.push('<li>' + (forward ? relation + ' → ' + destination : destination + ' → ' + relation) +
          '<p>' + html(link.explanation) + '</p>' + citation(link.evidenceId || link.id) + '</li>');
      }
      if (item.conceptId) {
        for (const peer of listed.filter(i => i.conceptId === item.conceptId && i.id !== item.id)) {
          connections.push('<li>Same concept · ' + jump(peer.id) + '</li>');
        }
      }
      return connections.length ? '<h4>Connections</h4><ul>' + connections.join('') + '</ul>' : '';
    }
    for (const card of root.querySelectorAll('[data-learning-item]')) {
      card.insertAdjacentHTML('beforeend',related(byId.get(card.dataset.learningItem)));
    }
    const exercises = listed.filter(i => i.kind === 'exercise');
    const goal = source.book.goal || steps[0]?.goal;
    const detail = (label,text) => text ? '<p><strong>' + html(label) + '</strong> · ' + html(text) + '</p>' : '';
    const route = steps.length ? '<details class="package-plan"><summary>Reading Route</summary><ol>' +
      steps.map(step => '<li>' + jump(step.target,step.title) +
        detail(step.objectiveBasis + ' objective',step.objective) + '<p>' + html(step.action) + '</p>' +
        detail('Outcome',step.outcome) + detail('Core concepts',step.core) + detail('Supporting notes',step.notes) +
        detail('Priority',step.priority) + '<p>' + html(step.reason) + '</p>' +
        (step.flagged ? '<p class="plan-warning">Priority needs review · ' + html(step.practiceCount) +
          (step.practiceCount === 1 ? ' distinct question' : ' distinct questions') + '</p>' : '') +
        citation(step.id) + '</li>').join('') + '</ol></details>' : '';
    const exerciseList = exercises.length ? '<details><summary>Exercises</summary><ul>' +
      exercises.map(item => '<li>' + jump(item.id) + '</li>').join('') + '</ul></details>' : '';
    const topicList = topics.map(topic => '<details><summary>' + html(topic.title) + '</summary><ul>' +
      topic.items.map(id => '<li>' + jump(id) + '</li>').join('') + '</ul></details>').join('');
    const panel = document.createElement('nav');
    panel.className = 'panel route package-browse';
    panel.setAttribute('aria-label','Study materials');
    panel.innerHTML = detail('Goal',goal) +
      route + exerciseList + (topicList ? '<h3>Topics</h3>' + topicList : '') +
      '<h3>Source index</h3><input type="search" aria-label="Find a learning item" placeholder="Find a learning item">' +
      '<select aria-label="Filter by type"><option value="">All types</option>' +
      [...new Set(listed.map(i => i.kind))].map(kind => '<option value="' + html(kind) + '">' +
        html(labels[kind]) + '</option>').join('') + '</select><div class="package-results" aria-live="polite"></div>';
    if (listed.length > 1 || goal || route || exerciseList || topicList) root.querySelector('.package-report').before(panel);
    const search = panel.querySelector('input');
    const type = panel.querySelector('select');
    function filter() {
      const term = search.value.toLocaleLowerCase().trim();
      const found = listed.filter(item => (!type.value || type.value === item.kind) &&
        item.title.toLocaleLowerCase().includes(term));
      panel.querySelector('.package-results').innerHTML = found.length ?
        found.map(item => jump(item.id)).join('') : '<p>No matching items</p>';
    }
    search.oninput = type.onchange = filter;
    filter();

    function snapshot(control) {
      return {id:reading.id, y:window.scrollY,
        search:search.value, type:type.value,
        expanded:[...root.querySelectorAll('details')].map(node => node.open),
        focus:[...root.querySelectorAll('[data-jump]')].indexOf(control)};
    }
    function restore(page, point) {
      const browse = page.querySelector('.package-browse');
      if (browse) {
        browse.querySelector('select').value = point.type;
        browse.querySelector('input').value = point.search;
        browse.querySelector('input').dispatchEvent(new Event('input'));
      }
      page.querySelectorAll('details').forEach((node,i) => { node.open = point.expanded[i]; });
      page.querySelectorAll('[data-jump]')[point.focus]?.focus({preventScroll:true});
      window.scrollTo(0,point.y);
    }
    root.addEventListener('click',async event => {
      const control = event.target.closest('button[data-jump]');
      if (!control && event.target !== back) return;
      const item = control && byId.get(control.dataset.jump);
      const previous = trail.at(-1);
      const next = item ? trail.concat(snapshot(control)) : trail.slice(0,-1);
      const page = await select(item ? item.readingId : previous.id,next);
      if (!page) return;
      if (page === root) {
        trail = next;
        back.hidden = !trail.length;
      }
      if (!item) return restore(page,previous);
      const card = page.querySelector('[data-learning-item="' + CSS.escape(item.id) + '"]');
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
    });
  }

  return {content,connect};
})();

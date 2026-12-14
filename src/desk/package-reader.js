'use strict';

const PackageReader = (() => {
  function folderReader(files) {
    const entries = new Map();
    for (const file of files) {
      const path = file.webkitRelativePath.split('/').slice(1).join('/');
      if (entries.has(path)) throw new Error('Choose one package folder with unique filenames.');
      entries.set(path,file);
    }
    return async path => {
      const file = entries.get(path);
      if (!file) throw new Error('Missing ' + path + '. Choose the folder containing book.json.');
      if (file.size > 2 * 1024 * 1024) throw new Error(path + ' exceeds the 2 MB file limit.');
      const bytes = await file.arrayBuffer();
      try {
        return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      } catch {
        throw new Error('Cannot read ' + path + '. Save it as valid UTF-8.');
      }
    };
  }

  async function prepare(files, pdf, pdfLink) {
    const read = folderReader(files);
    const digest = await PDFReader.fingerprint(await pdf.arrayBuffer());
    const {url, retain, release} = pdfLink(pdf,digest);
    let doc;
    function dispose() {
      release();
      doc?.destroy().catch(() => {});
    }
    try {
      doc = await PDFReader.openPreview(url);
      const desk = await StudyPackage.open({
        read, digest, pages:doc.numPages,
        async getText(page) {
          const content = await (await doc.getPage(page)).getTextContent();
          return content.items.map(item => item.str).join(' ');
        }
      });
      const readingById = new Map(desk.readings.map(entry => [entry.id,entry]));
      return {...desk, readingById, digest, doc, url, retain, dispose};
    } catch (error) {
      dispose();
      if (!doc) throw new Error('Choose an unlocked, readable PDF.');
      throw error;
    }
  }

  function connect({showPackage, openSource, escapeHTML:html, pdfLink}) {
    const dialog = document.querySelector('#package-dialog');
    const form = document.querySelector('#package-import');
    const open = document.querySelector('#open-package');
    const selection = document.querySelector('#package-selection');
    const status = document.querySelector('#package-status');
    const workspace = document.querySelector('#package-workspace');
    const attach = document.querySelector('#attach');
    let active, pending, records, generation = 0;

    function cancelSelection() {
      generation++;
      workspace.querySelector('#package-outline')?.removeAttribute('aria-busy');
    }

    function overview(entry) {
      return '<p class="muted">' + (entry.provisional ? '<strong>Provisional</strong> · ' : '') +
        html(entry.overview) + '</p>';
    }

    function outline(container, source, current) {
      container.classList.add('package-outline','route');
      container.innerHTML = source.chapters.map(chapter =>
        '<section><h3>' + html(chapter.title) + '</h3>' + overview(chapter) +
        '<ol>' + chapter.readings.map(entry => '<li><button data-reading="' + html(entry.id) + '"' +
          (entry.id === current ? ' aria-current="step"' : '') + '>' + html(entry.title) + '</button>' +
          overview(entry) + '</li>').join('') + '</ol></section>').join('');
      container.onclick = async event => {
        const button = event.target.closest('button[data-reading]');
        if (!button) return;
        const id = button.dataset.reading;
        const message = current ? workspace.querySelector('#package-reading-status') : status;
        const request = ++generation;
        message.textContent = '';
        if (id === current) {
          container.removeAttribute('aria-busy');
          return;
        }
        container.setAttribute('aria-busy','true');
        try {
          const reading = await source.loadReading(id);
          if (request === generation) display(source,reading);
        } catch (error) {
          if (request === generation) {
            message.textContent = error.message;
            message.scrollIntoView({block:'nearest'});
          }
        } finally {
          if (request === generation) container.removeAttribute('aria-busy');
        }
      };
    }

    function readingHTML(source, reading, evidence) {
      const entry = source.readingById.get(reading.id);
      function link(id, label, itemId) {
        const ref = evidence.get(id);
        const target = itemId ? ' data-item="' + html(itemId) + '"' : '';
        return '<a data-evidence="' + html(id) + '"' + target + ' target="_blank" rel="noopener" href="' +
          source.url + '#page=' + ref.page + '">' + html(label || ref.label) + ' · PDF p. ' + ref.page + '</a>';
      }
      const kinds = {definition:'Definition',mention:'Mention',formula:'Formula',substitution:'Worked substitution',exercise:'Exercise'};
      function itemHTML(item) {
        return '<div class="package-item"><p class="eyebrow">' + kinds[item.kind] + '</p><h3>' +
          html(item.title) + '</h3>' + (item.kind === 'mention' && !item.explanation ? '<p>Definition unavailable.</p>' : '') +
          (item.uncertain ? '<p class="plan-warning">Uncertain. Check the original before using this item.</p>' : '') +
          '<p><strong>Source evidence</strong> · ' + link(item.evidenceId,null,item.id) + '</p>' +
          (item.explanation ? '<p><strong>AI explanation</strong> · ' + html(item.explanation) + '</p>' : '') + '</div>';
      }
      return '<h1 tabindex="-1">' + html(entry.title) + '</h1>' + overview(entry) +
        reading.sections.map(section => '<section>' + (section.title === entry.title ? '' : '<h2>' + html(section.title) + '</h2>') +
          section.items.map(itemHTML).join('') + '</section>').join('') +
        reading.selfChecks.map(check => '<section class="package-check"><h3>Self-check</h3><p>' + html(check.question) +
          '</p><div class="actions"><button class="secondary" aria-expanded="false">Reveal answer</button>' +
          link(check.evidenceId,'Check the source') + '</div><p hidden>' + html(check.answer) + '</p></section>').join('') +
        reading.supplements.map(ref => {
          const gap = source.report.gaps.find(item => item.id === ref.gapId);
          return '<section><h3>Web supplement</h3><p><strong>' + html(gap.description) +
            '</strong></p><p>' + html(ref.text) + '</p><a target="_blank" rel="noopener noreferrer" href="' +
            html(ref.url) + '">' + html(ref.title) + '</a></section>';
        }).join('');
    }

    function reportHTML({report, book, readingById}, reading) {
      const {coverage, misses, unsupported, uncertain, gaps, research} = report;
      const supplemented = new Set(reading.supplements.map(ref => ref.gapId));
      function gapLabel(gap) {
        if (!gap.critical) return gap.description;
        if (supplemented.has(gap.id)) return gap.description + ' · Web supplement';
        if (gap.readingId !== reading.id && research.decision === 'supplemented') {
          return gap.description + ' · See ' + readingById.get(gap.readingId).title;
        }
        return gap.description + ' · Unresolved';
      }
      const list = (title, items) => items.length ? '<h3>' + title + '</h3><ul>' +
        items.map(item => '<li>' + html(item) + '</li>').join('') + '</ul>' : '';
      return '<h2>Request report</h2><p class="muted">' + html(book.scope) + ' · Revision ' + book.revision + '</p>' +
        (coverage.complete ? '<p>Review complete</p>' : '') + '<p><strong>' + StudyPackage.score(report) + '</strong></p>' +
        list('Unchecked locations',coverage.unchecked) + list('Missing or incorrect',misses) +
        list('Unsupported',unsupported) + list('Uncertain',uncertain) +
        list('Learning gaps', gaps.map(gapLabel)) +
        '<h3>Research · ' + html(research.decision) + '</h3><p>' +
        (research.recommended ? 'Recommended. ' : 'No research recommended. ') + html(research.reason) + '</p>';
    }

    function display(source, reading) {
      const evidence = new Map(reading.evidence.map(locator => [locator.id,locator]));
      const next = document.createElement('div');
      next.className = 'desk';
      next.innerHTML = '<div class="reading-column"><article class="panel reading" id="package-reading">' +
        readingHTML(source,reading,evidence) + '</article><section id="package-records" class="panel reading"></section></div>' +
        '<aside class="route-column"><p id="package-reading-status" class="plan-warning" role="status"></p>' +
        '<section class="panel route package-report">' + reportHTML(source,reading) + '</section></aside>';
      if (source.chapters.length) {
        const navigation = document.createElement('nav');
        navigation.id = 'package-outline';
        navigation.className = 'panel';
        navigation.setAttribute('aria-label','Study outline');
        outline(navigation,source,reading.id);
        next.querySelector('#package-reading-status').after(navigation);
      }
      function preview(ref) {
        cancelSelection();
        return openSource(source,ref);
      }
      const personal = PackageRecords.create({
        digest:source.digest, revision:source.book.revision, reading,
        outline:source.readingById, evidence, openSource:preview
      });
      personal.render(next.querySelector('#package-records'));
      next.querySelector('#package-reading').onclick = async event => {
        const button = event.target.closest('button');
        if (button) {
          const answer = button.parentElement.nextElementSibling;
          answer.hidden = !answer.hidden;
          button.textContent = answer.hidden ? 'Reveal answer' : 'Hide answer';
          button.setAttribute('aria-expanded',String(!answer.hidden));
          return;
        }
        const link = event.target.closest('a[data-evidence]');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const ref = evidence.get(link.dataset.evidence);
        if (await preview(ref)) personal.visit(ref.id,link.dataset.item);
      };
      source.retain();
      records?.dispose();
      if (active !== source) active?.dispose();
      active = source;
      pending = null;
      records = personal;
      workspace.replaceChildren(next);
      if (dialog.open) dismiss();
      showPackage(source.book.title);
      next.querySelector('h1').focus({preventScroll:true});
      window.scrollTo(0,0);
    }

    function syncPicker() {
      open.disabled = attach.disabled;
      if (attach.disabled) cancelSelection();
    }
    new MutationObserver(syncPicker).observe(attach,{attributes:true,attributeFilter:['disabled']});
    syncPicker();
    open.onclick = () => {
      cancelSelection();
      form.reset();
      form.hidden = false;
      for (const control of form.elements) control.disabled = false;
      status.textContent = '';
      dialog.showModal();
    };
    function dismiss() {
      generation++;
      pending?.dispose();
      pending = null;
      form.reset();
      selection.onclick = null;
      selection.replaceChildren();
      selection.removeAttribute('aria-busy');
      dialog.close();
    }
    document.querySelector('#package-cancel').onclick = dismiss;
    dialog.oncancel = event => { event.preventDefault(); dismiss(); };
    form.onsubmit = async event => {
      event.preventDefault();
      const request = ++generation;
      for (const control of form.elements) control.disabled = true;
      status.textContent = 'Checking the package and PDF…';
      try {
        const source = await prepare(form.querySelector('#package-folder').files,form.querySelector('#package-pdf').files[0],pdfLink);
        if (request !== generation || !dialog.open) return source.dispose();
        pending = source;
        if (source.chapters.length) {
          form.hidden = true;
          status.textContent = '';
          outline(selection,source);
          const prompt = document.createElement('h3');
          prompt.textContent = source.book.title + ' · Choose a reading';
          selection.prepend(prompt);
          selection.querySelector('button').focus();
          return;
        }
        const reading = await source.loadReading(source.book.reading.id);
        if (request === generation && dialog.open) display(source,reading);
      } catch (error) {
        if (request === generation) {
          pending?.dispose();
          pending = null;
          for (const control of form.elements) control.disabled = false;
          status.textContent = error.message;
        }
      }
    };
    return {
      get active() { return active?.book.title; },
      close() {
        if (dialog.open) dismiss();
        generation++;
        records?.dispose();
        active?.dispose();
        records = active = null;
        workspace.hidden = true;
        workspace.replaceChildren();
      }
    };
  }
  return {connect};
})();

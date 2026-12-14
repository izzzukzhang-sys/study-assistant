'use strict';

const ReadingIdentity = (() => {
  const format = 'study-desk-position/v1';
  const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
  const shortId = value => typeof value === 'string' && value.length <= 160;

  function parse(raw, book) {
    const mark = JSON.parse(raw);
    if (mark?.format !== format) throw new Error('Choose a Study Desk reading identity file.');
    if (mark.digest !== book.digest) throw new Error('Open the same textbook PDF before importing this position.');
    const {page, point, passage, goal, start, indexVersion, revision} = mark;
    if (!Number.isInteger(page) || page < 1 || page > book.index.pages.length ||
        !(point === null || (Array.isArray(point) && point.length === 2 && point.every(unit))) ||
        ![passage, goal, start, revision].every(shortId) || !Number.isInteger(indexVersion)) {
      throw new Error('This identity file contains an invalid reading position.');
    }
    return {format, digest:book.digest, page, point, passage, goal, start, indexVersion, revision};
  }

  function label(mark) {
    const where = mark.point ? ' (' + mark.point.map(n => Math.round(n * 100) + '%').join(', ') + ')' : '';
    return 'page ' + mark.page + where;
  }

  function connect({current, readSaved, savePosition, resume}) {
    const dialog = document.querySelector('#position-dialog');
    const preview = dialog.querySelector('#position-preview');
    const marker = dialog.querySelector('#position-marker');
    const region = dialog.querySelector('#position-region');
    const openPDF = dialog.querySelector('#position-open-pdf');
    const pageInput = dialog.querySelector('#position-page');
    const status = dialog.querySelector('#position-status');
    const savedButton = dialog.querySelector('#position-saved');
    const currentButton = dialog.querySelector('#position-current');
    const fileInput = dialog.querySelector('#position-import');
    let book, draft, currentMark, localRevision, documentPromise, renderTask, generation = 0, importRequest = 0;

    function saved() {
      const raw = readSaved();
      if (!raw) return null;
      try { return parse(raw, book); } catch { return null; }
    }

    function refreshSaved() {
      const mark = saved();
      savedButton.hidden = !mark;
      if (mark) savedButton.textContent = 'Local bookmark · ' + label(mark);
    }

    function drawMarker() {
      marker.hidden = !draft.point || preview.querySelector('canvas').hidden;
      if (!marker.hidden) {
        marker.style.left = draft.point[0] * 100 + '%';
        marker.style.top = draft.point[1] * 100 + '%';
      }
    }

    async function show(mark, message = '', box, source) {
      const request = ++generation;
      renderTask?.cancel();
      draft = mark;
      pageInput.value = mark.page;
      preview.querySelector('canvas').hidden = true;
      marker.hidden = true;
      region.hidden = true;
      openPDF.href = (source || book).url + '#page=' + mark.page;
      status.textContent = message || 'Loading page…';
      try {
        const doc = source?.doc || await (documentPromise ||= PDFReader.openPreview(book.url));
        if (request !== generation) return;
        const page = await doc.getPage(mark.page);
        if (request !== generation) return;
        const unscaled = page.getViewport({scale:1});
        const viewport = page.getViewport({scale:1200 / Math.max(unscaled.width, unscaled.height)});
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        renderTask = page.render({canvasContext:canvas.getContext('2d'), viewport});
        await renderTask.promise;
        if (request !== generation) return;
        preview.querySelector('canvas').replaceWith(canvas);
        if (box?.length === 4 && box.every(unit) && box[0] < box[2] && box[1] < box[3]) {
          const [left,top,right,bottom] = box;
          Object.assign(region.style,{left:left*100+'%',top:top*100+'%',width:(right-left)*100+'%',height:(bottom-top)*100+'%'});
          region.hidden = false;
          const target = region.getBoundingClientRect();
          const center = target.top + target.height / 2;
          dialog.scrollTop += center - dialog.getBoundingClientRect().top - dialog.clientHeight / 2;
        }
        drawMarker();
        status.textContent = message || 'PDF ' + label(mark);
        return true;
      } catch {
        if (request === generation) {
          status.textContent = 'Page preview unavailable.';
          openPDF.hidden = false;
        }
      }
    }

    function setBook(next) {
      if (dialog.open) dialog.close();
      book = next;
    }
    function openSource(source, reference) {
      if (!Number.isInteger(reference.page) || reference.page < 1 || reference.page > source.doc.numPages) return false;
      dialog.classList.add('source-preview','package-preview');
      dialog.querySelector('#position-title').textContent = reference.label;
      preview.removeAttribute('aria-describedby');
      preview.setAttribute('aria-label','Source on PDF page ' + reference.page);
      openPDF.hidden = false;
      dialog.showModal();
      dialog.scrollTop = 0;
      return show({page:reference.page},'',reference.box,source);
    }
    function open(reference) {
      dialog.classList.remove('package-preview');
      preview.setAttribute('aria-describedby','position-hint');
      preview.setAttribute('aria-label','Bookmark location on PDF page');
      currentMark = {format, digest:book.digest, indexVersion:book.index.version, revision:'',
        point:null, ...current()};
      const prior = saved();
      localRevision = prior?.revision;
      currentButton.hidden = !prior;
      currentButton.textContent = 'Current passage · page ' + currentMark.page;
      pageInput.max = book.index.pages.length;
      refreshSaved();
      openPDF.hidden = !reference;
      dialog.classList.toggle('source-preview',Boolean(reference));
      dialog.querySelector('#position-title').textContent = reference?.label || 'Reading position';
      dialog.showModal();
      dialog.scrollTop = 0;
      if (reference) show({...currentMark,page:reference.page},'',reference.box);
      else show(prior || currentMark);
    }
    document.querySelector('#reading-position').onclick = () => open();
    dialog.addEventListener('close', () => {
      generation++;
      importRequest++;
      renderTask?.cancel();
      renderTask = null;
      documentPromise?.then(doc => doc.destroy()).catch(() => {});
      documentPromise = null;
    });
    savedButton.onclick = () => { const mark = saved(); if (mark) show(mark); };
    currentButton.onclick = () => show(currentMark);
    pageInput.onchange = () => {
      if (pageInput.reportValidity()) show({...draft, page:pageInput.valueAsNumber, point:null, revision:''});
    };

    function place(x,y) {
      const clamp = n => Math.round(Math.min(1, Math.max(0,n)) * 10000) / 10000;
      draft = {...draft, point:[clamp(x),clamp(y)], revision:''};
      region.hidden = true;
      drawMarker();
      status.textContent = 'PDF ' + label(draft);
    }
    preview.onclick = event => {
      if (dialog.classList.contains('package-preview')) return;
      if (preview.querySelector('canvas').hidden) return;
      const rect = preview.getBoundingClientRect();
      const point = [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height]
        .map(n => Math.min(1,Math.max(0,n)));
      place(...point);
    };
    preview.onkeydown = event => {
      if (dialog.classList.contains('package-preview')) return;
      const delta = {ArrowLeft:[-.01,0], ArrowRight:[.01,0], ArrowUp:[0,-.01], ArrowDown:[0,.01]}[event.key];
      if (!delta || preview.querySelector('canvas').hidden) return;
      event.preventDefault();
      const [x,y] = draft.point || [.5,.5];
      place(x + delta[0],y + delta[1]);
    };

    fileInput.onchange = async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      const request = ++importRequest;
      try {
        if (file.size > 8192) throw new Error('Choose a reading identity file under 8 KB.');
        const raw = await file.text();
        if (request !== importRequest) return;
        const imported = parse(raw, book);
        refreshSaved();
        show(imported, 'Imported ' + label(imported) + '. Choose Save and resume to use it.');
      } catch (error) {
        if (request === importRequest) status.textContent = error instanceof SyntaxError ? 'Invalid JSON identity file.' : error.message;
      }
    };

    function identityFile() {
      if (!pageInput.reportValidity()) return null;
      const prior = saved();
      const unchanged = prior && ['page','passage','goal','start','indexVersion'].every(k => prior[k] === draft[k]) &&
        JSON.stringify(prior.point) === JSON.stringify(draft.point);
      draft = {...draft, revision:unchanged ? prior.revision : draft.revision || crypto.randomUUID()};
      return draft;
    }
    dialog.querySelector('#position-export').onclick = () => {
      const mark = identityFile();
      if (!mark) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(mark)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = book.title + '.reading-position.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      status.textContent = 'Exported ' + label(mark) + '.';
    };
    dialog.querySelector('#position-apply').onclick = () => {
      const mark = identityFile();
      if (!mark) return;
      const latest = saved();
      if (latest?.revision !== localRevision) {
        localRevision = latest?.revision;
        refreshSaved();
        status.textContent = 'The local bookmark changed. Review it or choose Save and resume again to keep this position.';
        return;
      }
      savePosition(JSON.stringify(mark));
      localRevision = mark.revision;
      currentButton.hidden = false;
      refreshSaved();
      const found = resume(mark);
      status.textContent = 'Saved PDF ' + label(mark) + (found ? '.' : '. Restored by page because the passage could not be identified.');
    };
    return {setBook, openSource, openReference:reference => {
      if (Number.isInteger(reference.page) && reference.page >= 1 && reference.page <= book.index.pages.length) open(reference);
    }};
  }
  return {connect};
})();

'use strict';

const PackageRecords = (() => {
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, action) {
    const node = element('button',text,'secondary');
    node.type = 'button';
    node.onclick = action;
    return node;
  }

  function matches(record, target, revision) {
    const old = record.locator, next = target.locator;
    if (record.itemId !== target.itemId || old.page !== next.page ||
        old.match !== next.match || JSON.stringify(old.box) !== JSON.stringify(next.box)) return false;
    if (old.box || (old.match && !next.ambiguous)) return true;
    return record.revision === revision && old.id === next.id && old.label === next.label;
  }

  function parse(raw) {
    const record = JSON.parse(raw);
    const {itemId, title, locator, revision, kind, text} = record;
    if (!(itemId === null || typeof itemId === 'string') || typeof title !== 'string' ||
        !Number.isSafeInteger(revision) || revision < 1 ||
        !Number.isInteger(locator?.page) || locator.page < 1 || typeof locator.label !== 'string' ||
        typeof locator.id !== 'string' || (kind === 'note' ? typeof text !== 'string' : !['Visited','Read'].includes(kind))) {
      throw new Error('Invalid personal record.');
    }
    return record;
  }

  function create({digest, revision, reading, outline, evidence, openSource}) {
    const prefix = 'study-desk/package/v1/' + digest + '/';
    const scope = prefix + reading.id + '/';
    const items = reading.sections.flatMap(section => section.items.map(item => ({
      itemId:item.id, title:item.title, locator:evidence.get(item.evidenceId)
    })));
    const references = reading.evidence.map(locator => ({itemId:null, title:locator.label, locator}));
    const cited = new Set(items.map(item => item.locator.id));
    const targets = items.concat(references.filter(ref => !cited.has(ref.locator.id)));

    const progress = element('div');
    const notes = element('div');
    const review = element('section',null,'package-review');
    const message = element('p');
    message.setAttribute('role','status');
    let disposed = false, current;

    function save(target, kind, text, key = scope + crypto.randomUUID()) {
      const {itemId,title,locator} = target;
      try {
        localStorage.setItem(key,JSON.stringify({itemId,title,locator,revision,kind,text}));
      } catch {
        message.textContent = 'Browser storage unavailable. Your change could not be saved.';
        return false;
      }
      message.textContent = kind === 'note' ? 'Note saved in this browser.' : '';
      refresh();
      return true;
    }

    function visit(evidenceId, itemId) {
      if (disposed || current) return;
      const target = itemId ? items.find(item => item.itemId === itemId)
                            : references.find(ref => ref.locator.id === evidenceId);
      if (target?.locator.id === evidenceId) save(target,'Visited');
    }

    function showRecord(record, target, readingId) {
      const {locator,title,kind,text} = record;
      const row = element('div',null,'package-record');
      const citation = button(locator.label+' · PDF p. '+locator.page, async () => {
        if (await openSource(locator) && target) visit(target.locator.id,target.itemId);
      });
      const context = target ? target.title : title + ' · ' + readingId + ' · Revision ' + record.revision;
      row.append(element('strong',context),element('p',kind === 'note' ? text : kind),citation);
      (target ? notes : review).append(row);
    }

    function restore(key) {
      const readingId = key.slice(prefix.length).split('/')[0];
      if (readingId !== reading.id && outline.has(readingId)) return;
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const record = parse(raw);
      const available = record.itemId === null ? references : items;
      const candidates = readingId === reading.id ? available.filter(target => matches(record,target,revision)) : [];
      const target = candidates.length === 1 ? candidates[0]
        : record.revision === revision && candidates.find(ref => ref.locator.id === record.locator.id);
      if (!target || record.kind === 'note') showRecord(record,target,readingId);
      else if (!current || record.kind === 'Read') current = {key,record};
    }

    function refresh() {
      if (disposed) return;
      current = null;
      notes.replaceChildren();
      review.replaceChildren(element('h3','Earlier records for review'));
      try {
        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith(prefix)) continue;
          try { restore(key); }
          catch { message.textContent = 'One saved record could not be opened. It has been kept in this browser.'; }
        }
      } catch {
        message.textContent = 'Browser storage unavailable. Notes and progress cannot be restored.';
      }
      review.hidden = review.childElementCount === 1;
      const state = element('strong',current?.record.kind || 'Unread');
      state.dataset.passageState = '';
      progress.replaceChildren(state);
      if (current?.record.kind === 'Visited') {
        progress.append(button('Mark as read',() => save(current.record,'Read',undefined,current.key)));
      }
    }

    function storageChanged(event) {
      if (event.key === null || event.key.startsWith(prefix)) refresh();
    }

    function render(root) {
      const form = element('form');
      const choice = element('select');
      choice.setAttribute('aria-label','Note about');
      for (const {title,locator} of targets) choice.append(element('option',title+' · p. '+locator.page));
      const input = element('textarea');
      input.setAttribute('aria-label','Personal note');
      input.placeholder = 'Write a personal note';
      input.required = true;
      form.onsubmit = event => {
        event.preventDefault();
        if (input.value.trim() && save(targets[choice.selectedIndex],'note',input.value)) input.value = '';
      };
      form.append(choice,input,element('button','Save note','primary'));
      form.hidden = targets.length === 0;
      root.replaceChildren(element('h3','Notes and progress'),progress,form,message,notes,review);
      window.addEventListener('storage',storageChanged);
      refresh();
    }

    function dispose() {
      disposed = true;
      window.removeEventListener('storage',storageChanged);
    }
    return {render,visit,dispose};
  }
  return {create};
})();

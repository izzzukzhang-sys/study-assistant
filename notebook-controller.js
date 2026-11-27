'use strict';

const NotebookController = (() => {
  async function json(url, options) {
    let response;
    try { response = await fetch(url, options); }
    catch (error) {
      if (options?.signal?.aborted) throw error;
      throw new Error('Could not reach the local Study Desk server. Check that it is running and try again.');
    }
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error(body.error || 'Notebook request failed.'), {status:response.status});
    return body;
  }

  let database;
  function browserDB() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('study-desk-notebooks', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('books');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { database = undefined; throw error; });
    return database;
  }

  function storage(digest, disk) {
    const url = '/api/notebooks/' + digest;
    if (disk) return {
      read:async () => (await json(url)).notebook,
      write:async doc => (await json(url, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(doc)})).revision
    };
    async function transact(doc) {
      const db = await browserDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('books', doc ? 'readwrite' : 'readonly');
        const store = tx.objectStore('books');
        const get = store.get(digest);
        let result, failure;
        get.onsuccess = () => {
          try {
            const current = get.result === undefined ? null : NotebookData.validate(get.result, digest);
            if (!doc) { result = current; return; }
            if ((current?.revision ?? 0) !== doc.revision) {
              throw Object.assign(new Error('Another window saved this book. Review its latest notes and try again.'), {status:409});
            }
            result = doc.revision + 1;
            store.put({...doc, revision:result}, digest);
          } catch (error) { failure = error; tx.abort(); }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure || tx.error || new Error('Browser notebook storage is unavailable.'));
      });
    }
    return {read:() => transact(), write:transact};
  }

  function create(book,openFormulas) {
    const root = document.createElement('div');
    const disk = document.documentElement.dataset.notebookStorage === 'disk';
    const store = storage(book.digest, disk);
    let doc, view, loading, disposed = false;
    let writes = Promise.resolve();
    let status = disk ? 'Saved on this computer.' : 'Saved in this browser.';
    function render() { if (!disposed) view?.render(); }

    async function read() {
      const saved = await store.read();
      return saved === null ? null : NotebookData.validate(saved, book.digest);
    }
    async function change(action) {
      const write = writes.then(async () => {
        const next = NotebookData.validate(NotebookData.apply(doc, action), book.digest);
        try { next.revision = await store.write(next); }
        catch (error) {
          if (error.status === 409) doc = await read() || doc;
          throw error;
        }
        doc = next;
      });
      writes = write.catch(() => {});
      return write;
    }
    async function onAction(action) {
      switch (action.type) {
        case 'context':
        case 'export': {
          await writes;
          const context = action.type === 'context';
          const content = context ? NotebookData.context(doc, action.id) : doc;
          const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, context ? 2 : 0)], {type:'application/json'}));
          const link = document.createElement('a');
          link.href = url;
          link.download = book.title + (context ? '.chat-context.json' : '.notebook.json');
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          return;
        }
        case 'import':
          action.document = JSON.parse(await action.file.text());
          if (action.document?.format === 'study-desk-edit/v1') action.type = 'chatEdit';
          break;
        case 'add': action.id = 'personal-' + crypto.randomUUID(); break;
      }
      await change(action);
      return action.id;
    }
    async function initialize() {
      root.textContent = 'Opening book notebook…';
      try {
        doc = await read();
        if (disposed) return;
        if (!doc) {
          const entries = [];
          for (const [i, group] of book.index.groups.entries()) {
            root.textContent = 'Preparing local notes · ' + group.title;
            await new Promise(resolve => setTimeout(resolve, 0));
            if (disposed) return;
            entries.push(...NotebookEngine.seed(book.index, i));
          }
          doc = NotebookData.validate(NotebookData.create(book, entries), book.digest);
          try { doc.revision = await store.write(doc); }
          catch (error) {
            if (error.status !== 409) throw error;
            doc = await read();
            if (!doc) throw error;
          }
        }
        if (disposed) return;
        const chapters = book.index.groups.map((group,id) => ({id,title:group.title}));
        view = NotebookView.create({root, getState:() => ({entries:NotebookData.display(doc), chapters, goal:doc.goal,
          status}), onAction, openFormulas, hasFormulas:page => Boolean(book.index.pages[page-1]?.formulas.length),
          sourceLink:page => book.url + '#page=' + page});
        render();
      } catch (error) {
        root.textContent = 'Could not open this notebook. ' + error.message + ' ';
        const retry = document.createElement('button');
        retry.textContent = 'Retry';
        retry.onclick = () => { loading = initialize(); };
        root.append(retry);
      }
    }
    return {
      open(container) {
        if (root.parentNode !== container) container.replaceChildren(root);
        if (!loading) loading = initialize();
      },
      dispose() { disposed = true; root.remove(); }
    };
  }
  return {create};
})();

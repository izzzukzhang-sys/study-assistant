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

  function download(content,filename,pretty=true) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(content,null,pretty ? 2 : 0)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=filename;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function sourceFor(book,entry) {
    const vocabulary=BookIndex.vocabulary(book.index);
    const term=entry.title.toLowerCase(), source=(entry.chapterEvidence || entry.evidence)[0];
    const concept=vocabulary.terms.get(entry.conceptKey) || vocabulary.resolve(term,entry.sectionId,source);
    // A retained note can predate a split into distinct meanings.
    if (entry.scope && entry.scope!==concept?.scope) return {meaning:{kind:'gap'}};
    return {concept,...ConceptCorrelation.evidence(book,concept?.key || term,entry.sectionId,source)};
  }

  function readingHelp(book,entry,context,coverage,extractionRunning=false) {
    const {index}=book;
    const vocabulary=BookIndex.vocabulary(index);
    const {concept,meaning,preparedSummary,calculation}=sourceFor(book,entry);
    const relations=(concept?.relations || []).map(({from,to,page,quote,label,inferred})=>({
      from:vocabulary.terms.get(from)?.term || from,to:vocabulary.terms.get(to)?.term || to,
      page,quote,label,kind:inferred ? 'inferred' : 'stated'
    }));
    const equations=FormulaExtraction.forExport(index,entry);
    const chapters=index.groups.map(({title,page,end})=>({title,page,end,...ImportCoverage.range(book.coveragePages || index.pages,page,end)}));
    return {...context,book:book.title,bookDigest:book.digest,concept:entry.title,
      conceptKey:concept?.key || entry.conceptKey,scope:concept?.scope || entry.scope,aliases:concept?.aliases || entry.aliases,
      evidence:entry.evidence,definition:meaning,preparedSummary,calculation,equations,conceptRelationships:relations,
      searchCoverage:{extractionRunning,...coverage,chapters}};
  }

  function exportPreview(book,concept,coverage) {
    const sources=[...concept.definitions,...concept.inferences,...concept.uses];
    const sentences=new Intl.Segmenter(undefined,{granularity:'sentence'});
    const evidence=[];
    for (const {page,position,quote} of sources) {
      // An adjacent sentence can define another sense on this very page.
      const sentence=quote ? null : sentences.segment(book.index.pages[page-1].text).containing(position);
      const text=quote || BookIndex.excerpt(sentence.segment,concept.term,260,position-sentence.index);
      if (!evidence.some(anchor=>anchor.page===page && anchor.quote.includes(text))) evidence.push({page,quote:text});
      if (evidence.length===8) break;
    }
    const entry={title:concept.term,aliases:concept.aliases,evidence,conceptKey:concept.key};
    const context={instructions:'Use the available textbook evidence and report unchecked or unverified pages when they affect the answer. Check the original PDF before calculating with unverified notation. This export contains the evidence available during import.'};
    download(readingHelp(book,entry,context,coverage,true),book.title+'.chat-context.json');
  }

  function create(book,formulaLinks) {
    const root = document.createElement('div');
    const disk = document.documentElement.dataset.notebookStorage === 'disk';
    const store = storage(book.digest, disk);
    const coverage = ImportCoverage.summarize(book.index.pages);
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
        if (['idea','explanation','chatEdit'].includes(action.type)) {
          const entry=doc.entries.find(item=>item.id===(action.id || action.document?.id));
          if (entry) action.source=sourceFor(book,entry).meaning;
        }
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
          if (disposed) return;
          const context = action.type === 'context';
          const content = context ? readingHelp(book,NotebookData.display(doc).find(entry=>entry.id===action.id),
            NotebookData.context(doc,action.id),coverage) : doc;
          download(content,book.title+(context ? '.chat-context.json' : '.notebook.json'),context);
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
      root.textContent = 'Opening notebook…';
      try {
        doc = await read();
        if (disposed) return;
        if (NotebookRefresh.needed(doc,book.index)) {
          const entries = [];
          for (const [i, group] of book.index.groups.entries()) {
            root.textContent = 'Preparing local notes · ' + group.title;
            await new Promise(resolve => setTimeout(resolve, 0));
            if (disposed) return;
            entries.push(...NotebookEngine.seed(book.index, i));
          }
          const {generation=0,version:indexVersion}=book.index;
          for (let attempt=0;NotebookRefresh.needed(doc,book.index);attempt++) {
            const next=NotebookData.validate(doc ? NotebookRefresh.replace(doc,entries,generation,indexVersion) :
              {...NotebookData.create(book,entries),generation,indexVersion},book.digest);
            try {
              next.revision=await store.write(next);
              doc=next;
            } catch (error) {
              if (error.status!==409 || attempt>=2) throw error;
              doc=await read();
              if (disposed) return;
            }
          }
        }
        if (disposed) return;
        const chapters = book.index.groups.map((group,id) => ({id,title:group.title}));
        view = NotebookView.create({root, getState:() => ({entries:NotebookData.display(doc), chapters, goal:doc.goal,
          status,coverage}), onAction, formulaLinks, getEvidence:entry=>sourceFor(book,entry),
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
      prepare() { return loading ||= initialize(); },
      open(container) {
        if (root.parentNode !== container) container.replaceChildren(root);
        if (!loading) loading = initialize();
      },
      dispose() { disposed = true; root.remove(); }
    };
  }
  return {create,download,exportPreview};
})();

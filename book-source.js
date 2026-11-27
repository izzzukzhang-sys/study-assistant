'use strict';

const BookSource = {
  digest: '17f6dfc8a2a433addd511f17d9654a5a5e4948fe76cc2297d65bd3713b575f94',

  async connect({input, folder, shelf, shelfLabel, status}, activate) {
    let database;
    let activeDigest;
    let busy = false;
    const books = new Map(), folderBooks = new Map();
    const sourceURLs = new Map();
    const report = message => { status.textContent = message; };
    const titleOf = file => (file.name || 'Uploaded textbook').replace(/\.pdf$/i,'');
    function setBusy(value) {
      busy=value;
      input.disabled=folder.disabled=shelf.disabled=value;
    }
    function renderShelf() {
      shelf.replaceChildren(new Option('Choose a textbook', ''));
      function appendBooks(label, entries) {
        if (!entries.length) return;
        const group=document.createElement('optgroup');
        group.label=label;
        for (const [key,title] of entries.sort((a,b)=>a[1].localeCompare(b[1]))) group.append(new Option(title,key));
        shelf.append(group);
      }
      appendBooks('Opened books',[...books].map(([digest,file])=>[digest,titleOf(file)]));
      appendBooks('Selected folder',[...folderBooks].map(([key,file])=>[key,file.webkitRelativePath.split('/').slice(1).join('/') || file.name]));
      shelf.value=activeDigest || '';
      shelfLabel.hidden=!(books.size || folderBooks.size);
    }
    async function loadShelf() {
      const saved = await new Promise((resolve,reject) => {
        const tx=database.transaction('pdfs'), store=tx.objectStore('pdfs');
        const entries=[];
        const request=store.openKeyCursor();
        request.onsuccess=()=>{
          const row=request.result;
          if (!row) return;
          const key=row.key;
          if (typeof key==='string' && /^[a-f\d]{64}$/.test(key)) {
            const file=store.get(key);
            file.onsuccess=()=>{ if (file.result instanceof Blob) entries.push([key,file.result]); };
          }
          row.continue();
        };
        tx.oncomplete=()=>resolve(entries);
        tx.onabort=()=>reject(tx.error);
      });
      for (const [key,file] of saved) books.set(key,file);
    }
    const read = async key => {
      if (!database) return null;
      try {
        return await new Promise((resolve,reject) => {
          const request=database.transaction('pdfs').objectStore('pdfs').get(key);
          request.onsuccess=()=>resolve(request.result);
          request.onerror=()=>reject(request.error);
        });
      } catch {
        database.close();
        database=null;
        report('Book storage is unavailable. Open a PDF for this session.');
        return null;
      }
    };
    function usableIndex(index) {
      const strings = values => Array.isArray(values) && !values.includes(undefined) && values.every(value => typeof value === 'string');
      if (!index || index.version !== BookIndex.version || !Array.isArray(index.pages) || !index.pages.length ||
          !Array.isArray(index.groups) || !index.groups.length || !Array.isArray(index.links)) return false;
      for (const page of index.pages) {
        if (!page || typeof page.text !== 'string' || !strings(page.terms) || !strings(page.headings) ||
            !Array.isArray(page.formulas) || !page.formulas.every(FormulaExtraction.valid)) return false;
      }
      if (index.readable !== index.pages.filter(page => page.text.length > 0).length) return false;
      const range = (start,end,first,last) => Number.isInteger(start) && Number.isInteger(end) && start>=first && end>=start && end<=last;
      const sections = new Map();
      let covered = 0, previous = 0;
      for (const group of index.groups) {
        if (!group || typeof group.title !== 'string' || !range(group.page,group.end,1,index.pages.length) ||
            group.page < previous || group.page > covered+1 || !Array.isArray(group.sections) || !group.sections.length) return false;
        previous=group.page;
        covered=Math.max(covered,group.end);
        let sectionCovered=group.page-1, sectionPrevious=group.page;
        for (const section of group.sections) {
          if (!section || typeof section.id !== 'string' || !/^section-\d+-\d+$/.test(section.id) || sections.has(section.id) ||
              typeof section.name !== 'string' || !range(section.page,section.end,group.page,group.end) ||
              section.page < sectionPrevious || section.page > sectionCovered+1) return false;
          sections.set(section.id,section);
          sectionPrevious=section.page;
          sectionCovered=Math.max(sectionCovered,section.end);
        }
        if (sectionCovered !== group.end) return false;
      }
      if (covered !== index.pages.length) return false;
      const contains = (id,page) => sections.has(id) && range(page,page,sections.get(id).page,sections.get(id).end);
      const containsPosition = (page,position) => Number.isInteger(position) && position >= 0 && position < index.pages[page-1].text.length;
      for (const link of index.links) {
        if (!link || typeof link.label !== 'string' || typeof link.reason !== 'string' ||
            typeof link.term !== 'string' || !link.term.length || !contains(link.from,link.fromPage) || !contains(link.to,link.toPage) ||
            !containsPosition(link.fromPage,link.fromPosition) || !containsPosition(link.toPage,link.toPosition)) return false;
      }
      return true;
    }
    async function open(file, digest, restoring) {
      let bytes;
      if (!digest) {
        bytes=new Uint8Array(await file.arrayBuffer());
        const hash=await crypto.subtle.digest('SHA-256',bytes);
        digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      }
      const key='book-index/'+BookIndex.version+'/'+digest;
      let index=await read(key);
      const alreadyIndexed=usableIndex(index);
      if (!alreadyIndexed) {
        report('Opening the PDF…');
        index=await PDFReader.indexPDF(bytes || new Uint8Array(await file.arrayBuffer()),report);
      }
      let saved=Boolean(database);
      if (database && (!restoring || !alreadyIndexed)) {
        try {
          await new Promise((resolve,reject)=>{
            const tx=database.transaction('pdfs','readwrite'), store=tx.objectStore('pdfs');
            tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error);
            if (!restoring) store.put(file,digest);
            if (!alreadyIndexed) store.put(index,key);
            store.put(digest,'active-book');
          });
        } catch { saved=false; }
      }
      if (!sourceURLs.has(digest)) sourceURLs.set(digest,URL.createObjectURL(file));
      activate({url:sourceURLs.get(digest),digest,index,title:titleOf(file),showContents:!restoring || !alreadyIndexed});
      books.set(digest,file);
      activeDigest=digest;
      report(saved ? '' : 'Available for this session.');
    }
    function showError(error) {
      if (error?.name==='PasswordException') report('This PDF requires a password. Choose an unlocked copy.');
      else if (error?.name==='InvalidPDFException') report('This file could not be read as a PDF. Choose a valid PDF.');
      else report(error?.message || 'Could not index this PDF. Choose the file again.');
    }
    async function choose(file, digest, folderKey) {
      if (busy || !file) return;
      setBusy(true);
      report('Opening the PDF…');
      try {
        await open(file,digest,false);
        if (folderKey) folderBooks.delete(folderKey);
      } catch (error) { showError(error); }
      finally { renderShelf(); setBusy(false); }
    }
    setBusy(true);
    try {
      database=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('study-assistant-books',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('pdfs');
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
      await loadShelf().catch(()=>{});
      const digest=await read('active-book') || this.digest;
      const file=books.get(digest) || await read(digest);
      if (file instanceof Blob) await open(file,digest,true);
    } catch (error) { showError(error); }
    finally { renderShelf(); setBusy(false); }
    input.onchange=()=>{
      const file=input.files[0];
      input.value='';
      return choose(file);
    };
    folder.onchange=()=>{
      if (!folder.files.length || busy) return;
      folderBooks.clear();
      for (const file of folder.files) {
        if (/\.pdf$/i.test(file.name)) folderBooks.set('folder:'+folderBooks.size,file);
      }
      folder.value='';
      renderShelf();
      if (!folderBooks.size) report('No PDF textbooks found in this folder.');
      else if (!activeDigest) report('Choose a PDF from the bookshelf to start.');
    };
    shelf.onchange=()=>{
      const choice=shelf.value;
      if (!choice) { shelf.value=activeDigest || ''; return; }
      if (books.has(choice)) return choose(books.get(choice),choice);
      return choose(folderBooks.get(choice),null,choice);
    };
  }
};

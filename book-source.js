'use strict';

const BookSource = {
  digest: '17f6dfc8a2a433addd511f17d9654a5a5e4948fe76cc2297d65bd3713b575f94',

  async connect(input, status, activate) {
    let database, activeURL;
    const report = message => { status.textContent = message; };
    const read = key => new Promise((resolve,reject) => {
      if (!database) { resolve(null); return; }
      const request=database.transaction('pdfs').objectStore('pdfs').get(key);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    async function open(file, digest, restoring) {
      let bytes;
      if (!digest) {
        bytes=new Uint8Array(await file.arrayBuffer());
        const hash=await crypto.subtle.digest('SHA-256',bytes);
        digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      }
      const key='book-index/'+BookIndex.version+'/'+digest;
      let index=await read(key);
      const alreadyIndexed=Boolean(index);
      if (!index) {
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
      const previous=activeURL;
      activeURL=URL.createObjectURL(file);
      activate({url:activeURL,digest,index,title:(file.name || 'Uploaded textbook').replace(/\.pdf$/i,''),showContents:!restoring || !alreadyIndexed});
      if (previous) URL.revokeObjectURL(previous);
      const scanned=index.pages.length-index.readable;
      report(index.pages.length+' pages indexed · '+index.groups.length+' contents entries.'+
        (scanned ? ' '+scanned+' pages have no extractable text.' : '')+
        (saved ? ' Saved in this browser.' : ' Available for this session.'));
    }
    function showError(error) {
      if (error?.name==='PasswordException') report('This PDF requires a password. Choose an unlocked copy.');
      else if (error?.name==='InvalidPDFException') report('This file could not be read as a PDF. Choose a valid PDF.');
      else report(error?.message || 'Could not index this PDF. Choose the file again.');
    }
    input.disabled=true;
    try {
      database=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('study-assistant-books',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('pdfs');
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
      const digest=await read('active-book') || this.digest;
      const file=await read(digest);
      if (file instanceof Blob) await open(file,digest,true);
    } catch (error) { showError(error); }
    finally { input.disabled=false; }
    input.onchange=async()=>{
      const file=input.files[0];
      if (!file) return;
      input.disabled=true;
      try { await open(file,null,false); }
      catch (error) { showError(error); }
      finally { input.value=''; input.disabled=false; }
    };
  }
};

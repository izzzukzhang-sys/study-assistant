'use strict';

// The sample page numbers identify this particular PDF edition.
const BookSource = {
  digest: '17f6dfc8a2a433addd511f17d9654a5a5e4948fe76cc2297d65bd3713b575f94',
  local: new URL('../../../Desktop/Study Assistant/CFA level 1/CFA 2027 Level I Schweser Notes Book 1.pdf', location.href).href,

  async connect(input, status, useSource) {
    let database;
    let url;
    function useFile(file) {
      const previous = url;
      url = URL.createObjectURL(file);
      useSource(url);
      if (previous) URL.revokeObjectURL(previous);
    }
    // Disabling the picker during restoration preserves the learner's latest selection.
    input.disabled = true;
    try {
      database = await new Promise((resolve, reject) => {
        const open = indexedDB.open('study-assistant-books', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('pdfs');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const file = await new Promise((resolve, reject) => {
        const request = database.transaction('pdfs').objectStore('pdfs').get(this.digest);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (file instanceof Blob) {
        useFile(file);
        status.textContent = 'Using your saved copy.';
      }
    } catch { /* The local PDF link also works without a browser database. */ }
    input.disabled = false;
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      input.disabled = true;
      status.textContent = 'Checking the edition…';
      try {
        if (file.size !== 13150874) throw new RangeError();
        const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('');
        if (hex !== this.digest) throw new RangeError();
        useFile(file);
        status.textContent = 'Using your copy for this session.';
        if (database) {
          await new Promise((resolve, reject) => {
            const tx = database.transaction('pdfs','readwrite');
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
            tx.objectStore('pdfs').put(file,this.digest);
          });
          status.textContent = 'Using your saved copy.';
        }
      } catch (error) {
        if (error instanceof RangeError) status.textContent = 'Choose the original 2027 Level I SchweserNotes Book 1 PDF for these page references.';
        else if (input.files[0] && status.textContent !== 'Using your copy for this session.') status.textContent = 'Could not open this PDF. Choose the file again.';
      } finally {
        input.disabled = false;
        input.value = '';
      }
    };
  }
};

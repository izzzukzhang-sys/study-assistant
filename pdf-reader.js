'use strict';

const PDFReader = (() => {
  const moduleURL = source => URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  let library;
  function loadLibrary() {
    if (!library) {
      const api = moduleURL(PdfModules.api);
      library = import(api).then(lib=>{
        lib.GlobalWorkerOptions.workerSrc=moduleURL(PdfModules.worker);
        return lib;
      }).finally(() => URL.revokeObjectURL(api));
    }
    return library;
  }
  async function bookmarks(doc) {
    async function walk(entries) {
      const out=[];
      for (const item of entries) {
        const children=await walk(item.items || []);
        let page;
        try {
          const dest=typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
          if (dest) page=Number.isInteger(dest[0]) ? dest[0]+1 : 1+await doc.getPageIndex(dest[0]);
        } catch { /* Some PDF bookmarks have invalid or external destinations. */ }
        if (!page && children.length) page=children[0].page;
        if (page && page<=doc.numPages) out.push({page,title:item.title || 'Page '+page,children});
      }
      return out;
    }
    function flatten(items) {
      return items.flatMap(item=>[{title:item.title,page:item.page},...flatten(item.children)]);
    }
    const tree=await walk(await doc.getOutline() || []);
    const groups=tree.length===1 && tree[0].children.length ? tree[0].children : tree;
    return groups.map(group=>({...group,children:flatten(group.children)}));
  }

  async function indexPDF(bytes, progress) {
    const api=await loadLibrary();
    let task;
    try {
      task=api.getDocument({data:bytes,fontExtraProperties:true,isEvalSupported:false,
        disableFontFace:true,useSystemFonts:true,useWorkerFetch:false,useWasm:false,maxImageSize:1,verbosity:0});
      const doc=await task.promise;
      const outline=await bookmarks(doc);
      const fonts=new Map(), pages=[];
      for (let n=1; n<=doc.numPages; n++) {
        const page=await doc.getPage(n);
        const content=await page.getTextContent();
        const missing=Object.keys(content.styles).filter(id=>!fonts.has(id));
        if (missing.length) {
          // Text styles expose generic families. The font objects identify bold faces.
          await page.getOperatorList();
          for (const id of missing) {
            const font=page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
            fonts.set(id, Boolean(font && (font.bold || font.black || /bold|black|demi/i.test(font.name || ''))));
          }
        }
        const bold=new Set(Object.keys(content.styles).filter(id=>fonts.get(id)));
        const record=BookIndex.pageRecord(content.items,bold);
        record.formulas=FormulaExtraction.candidates(content,page.getViewport({scale:1}));
        pages.push(record);
        page.cleanup();
        if (n===1 || n%10===0 || n===doc.numPages) progress('Reading PDF page '+n+' of '+doc.numPages+'…');
      }
      const readable=pages.filter(p=>p.text.length>0).length;
      progress('Connecting sections across the book…');
      await new Promise(done=>setTimeout(done,0));
      const groups=BookIndex.makeSections(pages,outline);
      const links=BookIndex.mapConnections(pages,groups);
      return {version:BookIndex.version,pages,groups,links,readable};
    } finally {
      await task?.destroy();
    }
  }
  async function openPreview(url) {
    const api = await loadLibrary();
    return api.getDocument({url, isEvalSupported:false, useSystemFonts:true, useWorkerFetch:false,
      useWasm:false, verbosity:0}).promise;
  }
  return {indexPDF, openPreview};
})();

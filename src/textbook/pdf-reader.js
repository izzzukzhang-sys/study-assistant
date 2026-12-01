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
    const tree=await walk(await doc.getOutline() || []);
    const root=tree[0];
    return tree.length===1 && root.children.length && !/^(?:chapter|unit|reading|part)\s/i.test(root.title) &&
      root.children.some(child=>/^(?:chapter|unit|reading|part)\s/i.test(child.title)) ? root.children : tree;
  }

  async function indexPDF(bytes, progress, preview) {
    const api=await loadLibrary();
    const recovery=PDFTextRecovery.createSession();
    let task, imageTask;
    try {
      const options={isEvalSupported:false,useSystemFonts:true,useWorkerFetch:false,useWasm:false,verbosity:0};
      task=api.getDocument({...options,data:bytes,fontExtraProperties:true,disableFontFace:true,maxImageSize:1});
      const doc=await task.promise;
      const fonts=new Map(), pages=new Array(doc.numPages);
      let outline=[], pageLabels=null, lastPreview=0;
      async function publish(checked,force=false) {
        if (!preview || (!force && performance.now()-lastPreview<250)) return;
        const groups=checked || outline.length ? BookIndex.makeSections(pages,outline,pageLabels) : [];
        await preview({pages:pages.slice(),groups,checked,coverage:ImportCoverage.summarize(pages)});
        lastPreview=performance.now();
      }
      await publish(0,true);
      [outline,pageLabels]=await Promise.all([bookmarks(doc).catch(()=>[]),doc.getPageLabels().catch(()=>null)]);
      if (outline.length) await publish(0,true);

      async function selectableText(n) {
        const page=await doc.getPage(n);
        try {
          const content=await page.getTextContent();
          if (!content.items.some(item=>item.str?.trim())) return null;
          const missing=Object.keys(content.styles).filter(id=>!fonts.has(id));
          if (missing.length) {
            // Text styles expose generic families. The font objects identify bold faces.
            await page.getOperatorList().catch(()=>{});
            for (const id of missing) {
              const font=page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
              fonts.set(id, Boolean(font && (font.bold || font.black || /bold|black|demi/i.test(font.name || ''))));
            }
          }
          const bold=new Set(Object.keys(content.styles).filter(id=>fonts.get(id)));
          const record=BookIndex.pageRecord(content.items,bold);
          record.formulas=FormulaExtraction.candidates(content,page.getViewport({scale:1}));
          record.textSource='pdf';
          return record;
        } finally {
          page.cleanup();
        }
      }

      async function recoveredText(n) {
        // The text-only document skips raster objects. Load them only when recognition needs them.
        const items=await recovery.read(async()=>{
          imageTask ||= api.getDocument({...options,data:await doc.getData(),maxImageSize:32_000_000});
          return (await imageTask.promise).getPage(n);
        });
        if (!items.length) return {text:'',terms:[],headings:[],formulas:[],textSource:'unverified'};
        return {...BookIndex.pageRecord(items,new Set()),formulas:[],textSource:'ocr'};
      }

      for (let n=1; n<=doc.numPages; n++) {
        const text=await selectableText(n).catch(()=>null);
        if (text) pages[n-1]=text;
        else {
          progress('Recognizing text on PDF page '+n+' of '+doc.numPages+'…');
          pages[n-1]=await recoveredText(n).catch(()=>
            ({text:'',terms:[],headings:[],formulas:[],textSource:'unverified'}));
        }
        if (n===1 || n%10===0 || n===doc.numPages) progress('Reading PDF page '+n+' of '+doc.numPages+'…');
        await publish(n,n===1 || n===doc.numPages);
      }
      const readable=pages.filter(p=>p.text.length>0).length;
      progress('Connecting sections across the book…');
      await new Promise(done=>setTimeout(done,0));
      const groups=BookIndex.makeSections(pages,outline,pageLabels);
      const links=BookIndex.mapConnections(pages,groups);
      return {version:BookIndex.version,pages,groups,links,readable,coverage:ImportCoverage.summarize(pages)};
    } finally {
      await Promise.all([recovery.dispose(),imageTask?.destroy(),task?.destroy()]);
    }
  }
  async function openPreview(url) {
    const api = await loadLibrary();
    return api.getDocument({url, isEvalSupported:false, useSystemFonts:true, useWorkerFetch:false,
      useWasm:false, verbosity:0}).promise;
  }
  async function locateFormulas(url,pages) {
    const doc=await openPreview(url);
    const regions=[];
    try {
      for (const [i,record] of pages.entries()) {
        let page;
        try {
          if (record.text) {
            page=await doc.getPage(i+1);
            regions.push(FormulaExtraction.candidates(await page.getTextContent(),page.getViewport({scale:1})));
          } else regions.push([]);
        } catch { regions.push(record.formulas); }
        finally { page?.cleanup(); }
      }
    } finally { await doc.destroy(); }
    return regions;
  }
  return {indexPDF, openPreview, locateFormulas};
})();

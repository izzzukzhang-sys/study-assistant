'use strict';

const TextbookExercises = (() => {
  const version = 1;
  const quiz = /^(?:module quiz\s+(\d+)(?:\.\d+)+|(?:end[- ]of[- ](?:chapter|reading)\s+)?(?:exercises|review questions|questions for review|practice questions|practice problems|conceptual questions|review exercises|problem set|problems)(?:\s+\d+(?:\.\d+)*)?)\s*[:.]?$/i;
  const possibleQuiz = /\b(?:module quiz\s+\d+\.\d+|exercises|review questions|questions for review|practice questions|practice problems|conceptual questions|problem set|problems)\b/i;
  const possibleAnswerKey = /\b(?:answer\s*keys?|worked solutions)\b/i;
  const answers = /^(?:answer\s*keys?|answers|solutions|worked solutions)(?:\s+for\b.*)?\s*[:.]?$/i;
  const section = /^(?:module|chapter|reading|unit)\s+\d+(?:\.\d+)*\s*[:|–—-]?\s*\p{L}|^(?:key concepts|chapter summary|summary|references|further reading|topic quiz)(?:\b.*)?$/iu;
  const question = /^(?:(?:question|problem|exercise)\s+)?(\d{1,3}(?:\.\d{1,3})?)(?:[.)]\s+|:\s*|$)(?:[\s\S]*)$/i;
  const clean = text => text.replace(/\s+/g,' ').trim();

  function valid(groups,pages) {
    const title=value=>typeof value==='string' && value.length>0 && value.length<1000;
    function anchor(item) {
      if (!item || !Number.isInteger(item.page) || item.page<1 || item.page>pages) return false;
      const {box}=item;
      return box===undefined || Array.isArray(box) && box.length===4 && box.every(value=>Number.isFinite(value) && value>=0 && value<=1) &&
        box[0]<box[2] && box[1]<box[3];
    }
    return Array.isArray(groups) && groups.every(group=>anchor(group) && title(group.title) && Array.isArray(group.sets) &&
      group.sets.every(set=>anchor(set) && title(set.label) && Array.isArray(set.questions) &&
        set.questions.every(item=>anchor(item) && title(item.label))));
  }

  async function textLines(doc, number) {
    const page=await doc.getPage(number);
    try {
      const viewport=page.getViewport({scale:1});
      const content=await page.getTextContent();
      const lines=[];
      let text='', left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
      const clamp=value=>Math.min(1,Math.max(0,value));
      function endLine() {
        const line=clean(text);
        if (line) {
          const box=[left/viewport.width,top/viewport.height,right/viewport.width,bottom/viewport.height].map(clamp);
          lines.push({text:line, box:box[0]<box[2] && box[1]<box[3] ? box : undefined});
        }
        text=''; left=top=Infinity; right=bottom=-Infinity;
      }
      for (const item of content.items) {
        if (typeof item.str!=='string') continue;
        text+=item.str;
        if (item.str.trim()) {
          const [a,b,,,x,y]=item.transform;
          const length=Math.hypot(a,b) || 1;
          const [start,baseline]=viewport.convertToViewportPoint(x,y);
          const [end]=viewport.convertToViewportPoint(x+a/length*item.width,y+b/length*item.width);
          const height=Math.max(item.height,1);
          left=Math.min(left,start,end); right=Math.max(right,start,end);
          top=Math.min(top,baseline-height*1.14); bottom=Math.max(bottom,baseline+height*.29);
        }
        if (item.hasEOL) endLine();
      }
      endLine();
      return lines;
    } finally { page.cleanup(); }
  }

  async function locate(index,url) {
    let documentPromise, active, blockedChapter;
    let chapterIndex=0;
    const sets=new Map();
    const moduleQuizzes=new Set();
    const groupBySection=new Map(index.groups.flatMap(group=>group.sections.map(part=>[part.id,group])));
    const readings=new Map(index.groups.flatMap(group=>{
      const match=group.title.match(/^Reading\s+(\d+)\b/i);
      return match ? [[match[1],group]] : [];
    }));
    try {
      for (const [offset,record] of index.pages.entries()) {
        const page=offset+1;
        while (index.groups[chapterIndex+1]?.page<page) chapterIndex++;
        const startingChapter=index.groups[chapterIndex];
        if (active?.chapter.end<page) active=null;
        if (!active && !possibleQuiz.test(record.text) && !possibleAnswerKey.test(record.text)) continue;
        let lines;
        if (record.textSource!=='ocr') {
          documentPromise ||= PDFReader.openPreview(url);
          lines=await documentPromise.then(doc=>textLines(doc,page)).catch(()=>null);
        }
        if (!lines?.length) lines=record.headings.map(text=>({text}));
        for (const {text,box} of lines) {
          const heading=quiz.exec(text);
          if (heading || answers.test(text)) {
            const offset=record.text.indexOf(text);
            const owner=offset<0 ? null : BookIndex.sectionAt(index,page,offset);
            const chapter=readings.get(heading?.[1]) || groupBySection.get(owner?.id) || startingChapter;
            if (answers.test(text)) { blockedChapter=chapter; active=null; continue; }
            if (blockedChapter===chapter || !chapter || /^(?:(?:table of )?contents\b|opening pages$)/i.test(chapter.title)) continue;
            const label=text.replace(/^module quiz/i,'Module Quiz');
            if (heading[1] && moduleQuizzes.has(label)) continue;
            if (heading[1]) moduleQuizzes.add(label);
            active={chapter,label,page,box,questions:[]};
            if (!sets.has(chapter)) sets.set(chapter,[]);
            sets.get(chapter).push(active);
            continue;
          }
          if (!active) continue;
          if (section.test(text)) { active=null; continue; }
          const number=question.exec(text)?.[1];
          if (!number) continue;
          const prior=active.questions.at(-1)?.number;
          const next=value=>value.replace(/\d+$/,digits=>String(Number(digits)+1));
          if (prior && number!==next(prior)) continue;
          active.questions.push({number,label:'Question '+number,page,box});
        }
      }
    } finally {
      if (documentPromise) await documentPromise.then(doc=>doc.destroy()).catch(()=>{});
    }
    return [...index.groups].sort((a,b)=>(a.order??0)-(b.order??0)).flatMap(group=>sets.has(group) ? [{title:group.title,page:group.page,
      sets:sets.get(group).map(({label,page,box,questions})=>({label,page,box,questions}))}] : []);
  }

  return {version,locate,valid};
})();

'use strict';

const NotebookRefresh = (() => {
  const names = entry => new Set([entry.title,...(entry.aliases || [])].map(name=>name.normalize('NFKC').toLowerCase()));
  const anchorKey = source => JSON.stringify([source.page,source.quote]);

  function match(previous, edit, entries) {
    const previousNames=names(previous);
    const anchors=new Set((edit.anchors || previous.evidence).map(anchorKey));
    const matches=[];
    for (const entry of entries) {
      const same=previous.conceptKey && previous.conceptKey===entry.conceptKey;
      if (!same && ![...names(entry)].some(name=>previousNames.has(name))) continue;
      const shared=entry.evidence.filter(anchor=>anchors.has(anchorKey(anchor))).length;
      const score=shared*4+(same?2:0)+(entry.id===previous.id?1:0);
      if (score>=2) matches.push({entry,score});
    }
    matches.sort((a,b)=>b.score-a.score);
    if (matches[0]?.score> (matches[1]?.score || 0)) return matches[0].entry;
  }

  function replace(doc, generated, generation) {
    const entries=new Map(generated.map(entry=>[entry.id,entry]));
    const edits={};
    for (const entry of doc.entries) {
      const edit=doc.edits[entry.id];
      if (entry.origin!=='local' && !entries.has(entry.id)) {
        entries.set(entry.id,entry);
        if (edit) edits[entry.id]=edit;
        continue;
      }
      if (!edit) continue;
      const target=match(entry,edit,generated);
      if (target && !edits[target.id]) {
        edits[target.id]=edit;
        continue;
      }
      let id=entry.id;
      while (entries.has(id)) id='retained/'+id;
      entries.set(id,{...entry,id,retained:true});
      edits[id]=edit;
    }
    return {...doc,entries:[...entries.values()],edits,generation};
  }
  return {replace};
})();
if (typeof module!=='undefined') module.exports=NotebookRefresh;

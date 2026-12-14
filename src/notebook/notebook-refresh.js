'use strict';

const NotebookRefresh = (() => {
  const names = entry => new Set([entry.title,...(entry.aliases || [])].map(name=>name.normalize('NFKC').toLowerCase()));
  const anchorKey = source => JSON.stringify([source.page,source.quote]);

  function needed(doc,index) {
    if (!doc) return true;
    const generation=doc.generation || 0, current=index.generation || 0;
    return generation<current || (generation===current && (doc.indexVersion || 0)<index.version);
  }

  function match(previous, edit, entries) {
    const previousNames=names(previous);
    const anchors=new Set((edit.anchors || previous.evidence).map(anchorKey));
    const matches=[];
    for (const entry of entries) {
      const same=previous.conceptKey && previous.conceptKey===entry.conceptKey;
      if (previous.scope && previous.scope!==entry.scope) continue;
      if (!same && ![...names(entry)].some(name=>previousNames.has(name))) continue;
      const shared=entry.evidence.filter(anchor=>anchors.has(anchorKey(anchor))).length;
      const score=shared*4+(same?2:0)+(entry.id===previous.id?1:0);
      if (score>=2) matches.push({entry,score});
    }
    matches.sort((a,b)=>b.score-a.score);
    if (matches[0]?.score> (matches[1]?.score || 0)) return matches[0].entry;
  }

  function replace(doc, generated, generation, indexVersion=doc.indexVersion) {
    const preserved=new Map(doc.entries.filter(entry=>entry.origin!=='local').map(entry=>[entry.id,entry]));
    const local=generated.filter(entry=>!preserved.has(entry.id));
    const entries=new Map(local.map(entry=>[entry.id,entry]));
    for (const [id,entry] of preserved) entries.set(id,entry);
    const edits={};
    for (const entry of doc.entries) {
      const edit=doc.edits[entry.id];
      if (entry.origin!=='local') {
        if (edit) edits[entry.id]=edit;
        continue;
      }
      if (!edit) continue;
      const target=match(entry,edit,local);
      if (target && !edits[target.id]) {
        // Earlier notebooks only attached original citations to revised explanations.
        edits[target.id]=!edit.anchors && (edit.ideas?.length || edit.explanation) ? {...edit,anchors:entry.evidence} : edit;
        continue;
      }
      let id=entry.id;
      while (entries.has(id)) id='retained/'+id;
      entries.set(id,{...entry,id,retained:true});
      edits[id]=edit;
    }
    return {...doc,entries:[...entries.values()],edits,generation,indexVersion};
  }
  return {needed,replace};
})();
if (typeof module!=='undefined') module.exports=NotebookRefresh;

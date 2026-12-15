'use strict';

const {check,unique} = require('./study-markdown.js');
const target = value => value?.match(/^\[[^\]\n]+\]\(study:([a-z0-9_-]+)\)$/)?.[1];
const material = item => item && !['connection','step'].includes(item.type);

function navigation(items, book) {
  const byId = new Map(items.map(i=>[i.id,i]));
  const concepts = new Map(), topics = new Map(), links = [], steps = [];
  for (const item of items) {
    const conceptId = item.fields['Concept ID'];
    if (conceptId) {
      check(item.type==='concept' && !byId.has(conceptId),'Use a separate identity for a shared concept.');
      const uses = concepts.get(conceptId) || [];
      check(uses.every(i=>i.fields.Sense===item.fields.Sense),'Resolve conflicting senses before merging concepts.');
      uses.push(item);
      concepts.set(conceptId,uses);
      item.conceptId=conceptId;
    }
    const topic=item.fields.Topic;
    if (topic && material(item)) {
      if (!topics.has(topic)) topics.set(topic,[]);
      topics.get(topic).push(item.id);
    }
  }
  unique([...concepts.keys()],'shared concept');
  function resolve(id,from) {
    if (byId.has(id)) return id;
    const uses=concepts.get(id);
    check(uses,'Broken required reference. Supply an explicit pending connection for material outside scope.');
    const local=uses.filter(i=>i.readingId===from.readingId);
    const choices=local.length ? local : uses;
    const definitions=choices.filter(i=>i.kind==='definition');
    check(choices.length===1 || definitions.length===1,'Select a specific contextual item for this dependency.');
    return (definitions[0]||choices[0]).id;
  }
  const rels=['requires','uses','derived-from','contrasts-with','applies','illustrates','term link'];
  for (const item of items) {
    const {fields:f,id}=item;
    item.dependencies=[...new Set(item.dependencies.map(key=>resolve(key,item)))];
    if (item.type==='connection') {
      const from=target(f.From), pending=f.Status==='Pending', to=target(f.To);
      check(material(byId.get(from)) && f.To && rels.includes(f.Relation) && f.Explanation &&
        ['stated','inferred'].includes(f.Basis) && (pending ? !to && !f.To.includes('study:') :
          f.Status==='Resolved' && (material(byId.get(to)) || concepts.has(to))),
        'Check the relationship endpoints, evidence and basis.');
      links.push({id,from,to,relation:f.Relation,basis:f.Basis,explanation:f.Explanation,pending,
        label:pending ? f.To : byId.get(to)?.title || concepts.get(to)[0].title});
    } else if (item.type==='step') {
      const dest=target(f.Target), reading=byId.get(dest);
      check(material(reading) && reading.kind!=='exercise' && !['quiz','review'].includes(reading.fields.Passage?.toLowerCase())
        && f.Priority && f.Reason && f.Action && f.Outcome && (book.goal || f.Objective),
        'Choose a substantive reading step with its goal, action, reason and outcome.');
      const practice=new Set();
      for(const line of f.Practice?.split('\n')||[]) {
        const ex=byId.get(target(line));
        check(ex?.kind==='exercise' && ex.origin==='textbook','Cite printed practice items.');
        practice.add(JSON.stringify([ex.fields.Set,ex.fields.Number]));
      }
      const objective=f.Objective && f['Objective basis']==='Cited' && (item.ref.match||item.ref.box);
      check(!f.Objective || ['Cited','Inferred'].includes(f['Objective basis']),'Label the objective.');
      steps.push({id,target:dest,title:item.title,priority:f.Priority,reason:f.Reason,action:f.Action,
        outcome:f.Outcome,goal:book.goal,objective:f.Objective,objectiveBasis:f['Objective basis'],core:f['Core concepts'],notes:f['Supporting notes'],practiceCount:practice.size,
        flagged:f.Priority.toLowerCase()==='highest' && !objective && practice.size<2});
    }
    if (f.Relationships) {
      check(material(item),'Local relationships require a learning item.');
      for(const row of f.Relationships.split('\n')) {
        const pair=row.match(/^- ([a-z -]+): (.*)$/);
        const to=target(pair?.[2]);
        check(rels.includes(pair?.[1]) && (concepts.has(to) || material(byId.get(to))),
          'Check the local relationship.');
        const relation=pair[1], label=byId.get(to)?.title || concepts.get(to)[0].title;
        links.push({id:id+'-'+relation.replaceAll(' ','-')+'-'+to,from:id,to,relation,basis:'inferred',
          explanation:item.title+' '+relation+' '+label+'.',label,pending:false,evidenceId:id});
      }
    }
  }
  for(const link of links) {
    if(!link.pending && ['applies','uses','derived-from','requires'].includes(link.relation)) {
      const owner=byId.get(link.from);
      const dependency=resolve(link.to,owner);
      if(!owner.dependencies.includes(dependency)) owner.dependencies.push(dependency);
    }
  }
  check(new Set(links.map(l=>l.id)).size===links.length,'Duplicate relationship ID.');
  return {items:items.map(({id,title,kind,path,readingId,sectionId,conceptId,dependencies})=>
    ({id,title,kind,path,readingId,sectionId,conceptId,dependencies})),links,steps,
    topics:[...topics].map(([title,items])=>({title,items}))};
}

module.exports={navigation};

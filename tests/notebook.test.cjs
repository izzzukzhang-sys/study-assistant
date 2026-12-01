'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {desk} = require('./notebook-helpers.cjs');
const Engine = require('../src/notebook/notebook-engine.js');
const Data = require('../src/notebook/notebook-data.js');
const Index = require('../src/textbook/book-index.js');

const digest = 'a'.repeat(64);
const empty = () => Data.create({digest,title:'Test book'}, []);
const quote = 'Learning objectives describe how each concept works.';
const pages = [{text:quote, terms:[], headings:[]}];
const excerpts = [{page:1,text:quote}];
const index = {pages,groups:Index.makeSections(pages,[])};
const anchor = {page:1, quote};
function candidate(title, importance, depth, overrides = {}) {
  const grades = values => values.map(grade => ({grade,reason:'Fixture rationale', ...anchor}));
  return {title,aliases:[],kind:'concept',explicitGoal:false, explanation:'Fixture explanation.',question:'Explain it.',
    evidence:[anchor],importanceGrades:grades(importance),depthGrades:grades(depth),relations:[], ...overrides};
}
test('accepted finance and psychology score examples promote only eligible concepts and conditions', () => {
  const batch = {goalAvailable:true, concepts:[
    candidate('Portfolio variance',[3,2,3,2,2],[3,2,2,2]),
    candidate('Discrimination',[3,1,2,2,3],[1,3,1,1]),
    candidate('Unconditioned stimulus',[2,3,1,1,1],[0,1,1,1],{relations:[
      {type:'prerequisiteFor',target:'Discrimination',reason:'Required for the target.',...anchor}]}),
    candidate('Zero variance condition',[1,0,1,1,3],[2,3,2,2],{kind:'condition',relations:[
      {type:'conditionFor',target:'Portfolio variance',reason:'Changes the result.',...anchor}]}),
    candidate('Early life',[0,0,0,0,0],[0,0,0,0],{kind:'background'})
  ]};
  const results = Engine.fromModel(index,0,batch,[{page:1,text:quote}]);
  assert.deepEqual(results.map(e => [+e.importance.toFixed(1),+e.depth.toFixed(1),e.tier,e.depthLevel]),[
    [83.3,78.3,'core','worked'],[71.7,53.3,'core','explain'],[60,21.7,'core','brief'],
    [31.7,76.7,'support','worked'],[0,0,'index','brief']]);
  const unverified = Engine.fromModel(index,0,batch,[{page:1,text:'Different excerpt'}]);
  assert.ok(unverified.every(entry => entry.tier === 'pending' && !entry.evidence.length));
  const withoutGoal = Engine.fromModel(index,0,{goalAvailable:false,concepts:[candidate('Method',[0,3,3,3,3],[0,0,0,0])]},excerpts);
  assert.equal(withoutGoal[0].importance,100);
});

test('repeated generation and import retain explanations, original anchors, ideas, pins and personal concepts', () => {
  const [entry] = Engine.fromModel(index,0,{goalAvailable:true,concepts:[candidate('Recognition',[3,3,2,1,1],[1,1,1,1])]},excerpts);
  const rewrite = {...entry,explanation:'Re-extracted',evidence:[{page:2,quote:'Updated anchor'}]};
  let doc = Data.create({digest,title:'Test book'},[entry]);
  const act = action => { doc = Data.validate(Data.apply(doc,action),digest); };
  const id = entry.id;
  act({type:'explanation',id,text:'Own words'});
  act({type:'idea',id,text:'My thought'});
  act({type:'pin',id,value:true});
  act({type:'add',id:'personal-one',title:'My concept',text:'My note'});
  act({type:'goal',text:'First goal'});
  act({type:'boost',id,value:15});
  const backup = structuredClone(doc);
  act({type:'goal',text:'Second goal'});
  for (let i = 0; i < 2; i++) {
    act({type:'generated',entries:[rewrite]});
    act({type:'import',document:backup});
  }
  const [shown] = Data.display(doc);
  assert.equal(shown.explanation,'Own words');
  assert.equal(shown.generatedExplanation,'Re-extracted');
  assert.deepEqual(shown.evidence.map(item => item.page),[1,2]);
  assert.deepEqual(shown.ideas,['My thought']);
  assert.ok(shown.pinned);
  assert.equal(shown.boost,0);
  assert.equal(doc.entries.length,2);
  assert.throws(() => act({type:'import',document:{...backup,digest:'b'.repeat(64)}}));
});

test('disk API serializes competing creates and updates and refuses to replace damaged files', async t => {
  const {directory,url} = await desk(t);
  const endpoint = url + '/api/notebooks/' + digest;
  const put = doc => fetch(endpoint,{method:'PUT',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(doc)});
  assert.deepEqual(await (await fetch(endpoint)).json(),{notebook:null});
  for (const revision of [0,1]) {
    const documents = ['alpha','beta'].map(goal => ({...empty(),revision,goal}));
    const results = await Promise.all(documents.map(put));
    assert.deepEqual(results.map(r => r.status).sort(),[200,409]);
    const {notebook} = await (await fetch(endpoint)).json();
    assert.equal(notebook.goal,documents[results.findIndex(r => r.ok)].goal);
    assert.equal(notebook.revision,revision+1);
  }
  assert.equal((await put({...empty(),digest:'b'.repeat(64)})).status,400);
  const file = path.join(directory,digest+'.json');
  const saved = await fs.readFile(file,'utf8');
  const restarted = await desk(t,{notebookDirectory:directory});
  assert.deepEqual((await (await fetch(restarted.url+'/api/notebooks/'+digest)).json()).notebook,JSON.parse(saved));
  await fs.writeFile(file,'damaged data');
  assert.equal((await fetch(endpoint)).status,500);
  assert.equal((await put(empty())).status,500);
  assert.equal(await fs.readFile(file,'utf8'),'damaged data');

});

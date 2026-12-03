'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const NotebookRefresh=require('../src/notebook/notebook-refresh.js');

test('regrouped aliases keep a revision on the sense with its original evidence',()=>{
  const anchor={page:5,quote:'Bias is the difference between the expected estimate and the true value.'};
  const old={id:'old-bias',title:'Bias',origin:'local',evidence:[anchor]};
  const electrical={id:'new-voltage',title:'Bias',conceptKey:'bias@2:10',origin:'local',evidence:[{page:2,quote:'A bias voltage sets the operating point.'}]};
  const statistics={id:'new-statistics',title:'Estimation bias',aliases:['Bias'],conceptKey:'bias@5:30',origin:'local',evidence:[anchor]};
  const edit={explanation:'My explanation',ideas:['Compare two estimators'],anchors:[anchor]};
  const doc={entries:[old],edits:{[old.id]:edit},revision:3};
  const refreshed=NotebookRefresh.replace(doc,[electrical,statistics],1);
  assert.deepEqual(refreshed.edits,{[statistics.id]:edit});
  assert.deepEqual(refreshed.entries,[electrical,statistics]);
  assert.equal(refreshed.revision,3);
});

test('ambiguous or conflicting migrations retain the earlier notes with their own source',()=>{
  const anchor={page:5,quote:'An example that uses this term.'};
  const entry=(id,origin='local')=>({id,title:'Bias',origin,evidence:[anchor]});
  const edited={ideas:['Keep this observation']};
  const saved={entries:[entry('legacy'),entry('personal-entry','personal')],edits:{legacy:edited},revision:3};
  const refreshed=NotebookRefresh.replace(saved,[entry('new-a'),entry('new-b')],1);
  assert.deepEqual(refreshed.entries.find(item=>item.id==='legacy'),{...entry('legacy'),retained:true});
  assert.deepEqual(refreshed.edits.legacy,edited);
  assert.ok(refreshed.entries.some(item=>item.id==='personal-entry'));
});

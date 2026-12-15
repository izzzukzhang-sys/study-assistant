'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const run = async (...args) => (await execFile(process.execPath,
  [path.join(__dirname,'../study-package.cjs'),...args])).stdout;

// A wholly synthetic source with a section ending partway down the final page.
function sourcePDF() {
  const streams = ['Cover','Contents','Preface'].map(s=>'BT /F 16 Tf 50 700 Td ('+s+') Tj ET');
  streams.push(
    'BT /F 16 Tf 50 720 Td (Measuring materials) Tj 0 -36 Td (Density is mass per unit volume.) Tj '+
    '0 -38 Td (Density = mass / volume) Tj 0 -32 Td (Use the same sample and a positive volume.) Tj ET',
    'BT /F 16 Tf 50 720 Td (Mass versus volume) Tj ET '+
    '80 350 m 80 650 l 80 350 m 480 350 l S 2 w 80 350 m 480 650 l S '+
    'BT /F 12 Tf 50 665 Td (Mass in g) Tj 0 -19 Td (12) Tj 0 -146 Td (6) Tj 0 -150 Td (0) Tj '+
    '28 -20 Td (0) Tj 200 0 Td (2) Tj 200 0 Td (4) Tj -230 -25 Td (Volume in cm3) Tj ET',
    'BT /F 16 Tf 50 720 Td (Exercise 1. A sample has mass 12 g and volume 4 cm3.) Tj '+
    '0 -36 Td (What is its density?) Tj 0 -180 Td (Next section) Tj 0 -40 Td (A population density example.) Tj ET'
  );
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 6 /Kids [4 0 R 6 0 R 8 0 R 10 0 R 12 0 R 14 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (const stream of streams) objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] '+
    '/Resources << /Font << /F 3 0 R >> >> /Contents '+(objects.length+2)+' 0 R >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  let body='%PDF-1.4\n';
  const offsets=[];
  objects.forEach((obj,i)=>{offsets.push(body.length);body+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  const offset=body.length;
  body+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF';
  return Buffer.from(body);
}

const link=(title,id)=>'['+title+'](study:'+id+')';
const record=(title,id,type,fields,revision=1)=>'## '+title+' {#'+id+'}\n\n- Type: '+type+
  '\n- Revision: '+revision+'\n- Origin: '+(['step','connection'].includes(type)?'ai':'textbook')+'\n\n'+
  Object.entries(fields).map(([name,value])=>'### '+name+'\n\n'+value+'\n').join('\n');
const text=(title,page,phrase)=>'- ['+title+'](#page='+page+'&match='+encodeURIComponent(phrase)+')';
const overview=(title,id,type,description)=>'## '+title+' {#'+id+'}\n\n- Type: '+type+
  '\n- Provisional: '+(type==='chapter')+'\n\n### Overview\n\n'+description+'\n';

async function sign(draft,pdf) {
  // Only this synthetic fixture simulates reviewer judgments. Production has no automatic approval command.
  const pins=JSON.parse(await run('inspect',draft,pdf));
  const checks=pins.map(pin=>({...pin,reviewer:'synthetic-reviewer',method:'synthetic source comparison',
    reason:'Matches the controlled measurement case.',fidelity:true,context:true,
    reference:({'density-item':'def','equation-density':'eq'})[pin.id]}));
  await fs.writeFile(path.join(draft,'checks.json'),JSON.stringify(checks,null,2));
  return checks;
}

async function measurement(t,{prepare=true,second=false}={}) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'desk-measure-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const draft=path.join(root,'draft'), pdf=path.join(root,'measurement.pdf'), folder=path.join(root,'package');
  await fs.mkdir(path.join(draft,'assets'),{recursive:true});
  const data=sourcePDF();
  await fs.writeFile(pdf,data);
  const source=createHash('sha256').update(data).digest('hex');
  const put=(file,value)=>fs.writeFile(path.join(draft,file),value);
  const scope='Measuring materials through exercise 1';
  const inventory={source,scope,startAnchor:'Measuring materials',endAnchor:'What is its density?',startY:0.07,endY:0.18,independent:true,pages:[4,5,6],unchecked:[],gaps:[],
    items:[{id:'def',kind:'definition',page:4,label:'Density'},{id:'eq',kind:'formula',page:4,label:'Density equation'}]};
  await put('inventory.json',JSON.stringify(inventory));
  await run('freeze',path.join(draft,'inventory.json'),path.join(draft,'reference.json'));
  await put('decision.json','{}');
  const header=(type,id,extra,producer)=>'---\nschema: study-markdown/v1\ndocument: '+type+
    '\ndocument_id: doc-'+id+'\nbook_id: measurement-ed1\nsource_sha256: '+source+
    '\nrevision: 1\nlanguage: en\nproducer: study-'+producer+'\nproducer_version: "1.0.0"\n'+extra+'\n---\n\n';
  const other=overview('Applications','chapter-applications','chapter','Explore another context.')+'\n'+
    overview('Samples','reading-samples','reading','Compare a sample with the original.');
  await put('book.md',header('book','measurement','pages: 6\nscope: '+scope+
    '\nstart_page: 4\nstart_y: 0.07\nend_y: 0.18\nstart_anchor: Measuring materials\nend_page: 6\nend_anchor: What is its density?\ngoal: Calculate density','outline')+
    '# Measurement\n\n'+overview('Materials','chapter-materials','chapter','Study physical quantities.')+'\n'+
    overview('Measurement','reading-measurement','reading','Use mass and volume to calculate density.')+(second?'\n'+other:''));
  async function doc(name,type,producer,content,reading='measurement') {
    await put(name+'.md',header(type,name,'reading_id: reading-'+reading+'\nsection_id: section-'+reading+
      '\nsection_title: '+(reading==='measurement'?'Density':'Samples'),producer)+'# '+name+'\n\n'+content);
  }
  const concept={Source:text('Density definition',4,'Density is mass per unit volume.'),
    Term:'Density',Sense:'Mass per unit volume',Role:'core',Status:'Definition',Definition:'Density is mass per unit volume.',
    'Concept ID':'concept-density','AI explanation':'Compare equal volumes of two materials.',Topic:'Properties'};
  await doc('concepts','concept','concepts',record('Density','density-item','concept',concept));
  await doc('equations','equation','equations',record('Density equation','equation-density','equation',{
    Source:'- [Density formula](#page=4&box=0.07,0.17,0.5,0.21)',Equation:'ρ = m/V',Variables:'ρ in g/cm³, m in g, V in cm³',
    Conditions:'Same sample with positive volume.',Interpretation:'Mass per unit volume.',
    'Notation check':'Pass','Reasoning check':'Pass','Units check':'Pass','Numerical check':'12 / 4 = 3',
    Relationships:'- uses: '+link('Density','concept-density')}));
  await doc('exercises','exercise','exercises',record('Exercise 1','exercise-density-01','exercise',{
    Source:text('Question 1',6,'Exercise 1.'),Set:'Measurement',Number:'1',Question:'What is the density of 12 g in 4 cm³?',
    Method:'Divide mass by positive volume.',Reasoning:'12 ÷ 4 = 3',Answer:'3 g/cm³',Check:'3 g/cm³ × 4 cm³ = 12 g',
    'Key search':'PDF pages 4–6','Method check':'Pass','Precision check':'Pass','Key status':'Absent','Check type':'Calculation',
    'Reverse calculation':'3 * 4 = 12',Hint:'Use both measurements.',Relationships:'- applies: '+link('Density equation','equation-density')}));
  await put('assets/mass-volume.png',require('./measurement-chart.cjs').chart());
  await doc('visuals','visual','visuals',record('Mass versus volume','mass-volume','visual',{
    Source:'- [Mass versus volume](#page=5&box=0.05,0.07,0.85,0.65)',Caption:'Mass versus volume',
    Description:'A line from the origin to 4 cm³ and 12 g.',Interpretation:'Mass increases with volume.',
    Transformations:'Redrawn with the original scales.',Asset:'assets/mass-volume.png','Visual type':'Chart','Visual check':'Pass',
    Relationships:'- illustrates: '+link('Density equation','equation-density')}));
  await doc('connections','connection','connections',record('Apply density','link-application','connection',{
    Source:text('Question 1',6,'Exercise 1.'),From:link('Exercise 1','exercise-density-01'),
    To:second?link('Sample density','density-sample'):'Sample density',Relation:'uses',Basis:'inferred',
    Explanation:'Compare the meaning of density in the two samples.',Status:second?'Resolved':'Pending'}));
  if(second) await doc('samples','concept','concepts',record('Sample density','density-sample','concept',{
    ...Object.fromEntries(Object.entries(concept).filter(([key])=>key!=='Definition')),Source:text('Sample',6,'What is its density?'),Status:'Mention'}),'samples');
  await doc('route','step','reading-plan',record('Find density','step-density','step',{
    Source:concept.Source,Target:link('Density','density-item'),Priority:'highest',Reason:'The exercise uses the definition.',
    Action:'Read the definition.',Outcome:'Explain what the denominator measures.',
    Practice:link('Mass','exercise-density-01')+'\n'+link('Volume','exercise-density-01')}));
  if(prepare) {
    await sign(draft,pdf);
    await run('prepare',draft,pdf,folder);
  }
  return {root,draft,pdf,folder};
}


async function revise({root,draft,pdf,folder}) {
  const previous=JSON.parse(await fs.readFile(path.join(folder,'manifest.json')));
  await fs.writeFile(path.join(draft,'changes.json'),JSON.stringify({baseRevision:1,baseHash:previous.history.at(-1).hash}));
  const edit=async (file,fn)=>{
    const input=path.join(draft,file);
    await fs.writeFile(input,fn(await fs.readFile(input,'utf8')));
  };
  await edit('book.md',v=>v.replace('revision: 1','revision: 2'));
  await edit('equations.md',v=>v.replace('revision: 1','revision: 2').replace('Revision: 1','Revision: 2')
    .replace('Mass per unit volume.','Mass divided by the volume of this sample.'));
  await fs.mkdir(path.join(draft,'moved'));
  await fs.rename(path.join(draft,'equations.md'),path.join(draft,'moved/equations.md'));
  await sign(draft,pdf);
  const out=path.join(root,'revised');
  await run('prepare',draft,pdf,out,folder);
  return out;
}
module.exports={measurement,sign,run,revise};

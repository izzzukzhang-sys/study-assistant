'use strict';

const {chromium}=require('playwright');
const {appURL}=require('./helpers.cjs');

async function main() {
  const [pdf,profileId,start,end,sectionName='']=process.argv.slice(2);
  const first=Number(start),last=Number(end);
  if (!pdf || !profileId || !Number.isInteger(first) || !Number.isInteger(last) || first<1 || last<first) {
    throw new Error('Usage: node tests/field-benchmark.cjs PDF PROFILE_ID FIRST_PDF_PAGE LAST_PDF_PAGE [CHAPTER_SUBSTRING]');
  }
  const browser=await chromium.launch({executablePath:process.env.STUDY_CHROME,headless:true});
  try {
    const page=await browser.newPage({offline:true});
    await page.goto(appURL);
    await page.waitForFunction(()=>!document.querySelector('#attach').disabled);
    await page.locator('#attach').setInputFiles(pdf);
    await page.waitForFunction(()=>whole?.coverage && !document.querySelector('#attach').disabled,{}, {timeout:120000});
    const comparison=await page.evaluate(({profileId,first,last,sectionName})=>{
      const inScope=page=>first<=page && page<=last;
      const groups=whole.groups.flatMap((group,i)=>group.page<=last && group.end>=first && group.title.includes(sectionName) ? [i] : []);
      const profiles=FieldProfiles.builtIn.filter(profile=>['general',profileId].includes(profile.id));
      if (profiles.length!==2 || last>whole.pages.length || !groups.length) throw new Error('Choose a built-in subject profile and valid PDF pages.');
      const sourceCheck=anchor=>whole.pages[anchor.page-1]?.text.includes(anchor.quote);
      return {
        pages:[first,last], selectedProfile:whole.profile.id,
        chapters:groups.map(i=>whole.groups[i].title),
        formulas:whole.pages.slice(first-1,last).flatMap((page,offset)=>page.formulas.map(({layout,role,box})=>
          ({page:first+offset,layout,role,box}))),
        results:profiles.map(profile=>{
          const index={...whole,profile};
          const vocabulary=BookIndex.vocabulary(index);
          const entries=groups.flatMap(i=>NotebookEngine.seed(index,i)).filter(entry=>entry.evidence.some(a=>inScope(a.page)))
            .sort((a,b)=>b.importance-a.importance);
          const relationships=[...vocabulary.terms.values()].flatMap(concept=>concept.relations.filter(relation=>
            relation.from===concept.key && inScope(relation.page) && groups.includes(relation.groupIndex)).map(relation=>({
            from:concept.term,to:vocabulary.terms.get(relation.to).term,label:relation.label,
            page:relation.page,inferred:relation.inferred,sourceFound:sourceCheck(relation)
          })));
          return {profile:profile.id,relationships,
            citationMismatches:entries.flatMap(entry=>entry.evidence).filter(anchor=>!sourceCheck(anchor)).length,
            entries:entries.map(entry=>({name:entry.title,tier:entry.tier,importance:entry.importance.toFixed(1),depth:entry.depth.toFixed(1),
              anchorPages:[...new Set(entry.evidence.filter(anchor=>inScope(anchor.page)).map(anchor=>anchor.page))],
              equationPages:[...new Set(FormulaExtraction.forConcept(index,entry).filter(formula=>inScope(formula.page)).map(formula=>formula.page))]}))};
        })
      };
    },{profileId,first,last,sectionName});
    console.log(JSON.stringify(comparison,null,2));
  } finally { await browser.close(); }
}

main().catch(error=>{ console.error(error.message); process.exitCode=1; });

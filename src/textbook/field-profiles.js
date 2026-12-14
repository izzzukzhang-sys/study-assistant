'use strict';

const FieldProfiles = (() => {
  const importance = [30,25,20,15,10];
  const depth = [35,30,20,15];
  const signals = {
    calculation:/\b(?:calculat\w*|comput\w*|allocat\w*|substitut\w*|multiply|multiplying|squared)\b/i,
    assumptions:/\b(?:assum\w*|boundary condition|only if|provided that|in (?:a vacuum|free space))\b/i,
    notation:/\b(?:denotes?|is denoted|is the (?:angular |spatial )?frequency|(?:permittivity|permeability) of (?:free space|vacuum)|unit vector)\b/i,
    derivation:/\b(?:deriv\w*|differenti\w*|integrat\w*|from Maxwell|superposition)\b/i
  };
  const builtIn = [
    {id:'general',version:1,label:'General',matches:[],importance,depth,signals:[]},
    {id:'finance',version:1,label:'Finance',
      matches:['finance','financial','fixed income','schweser','cfa','portfolio','investment','covariance','asset pricing'],
      importance:[24,16,40,12,8],depth:[49,25,12,14],signals:['calculation'],
      concepts:['portfolio variance','portfolio standard deviation','portfolio weights','expected return','covariance','correlation coefficient']},
    {id:'electromagnetism',version:1,label:'Electromagnetism',
      matches:['electromagnetism','electromagnetic waves','electromagnetic fields','maxwell','gauss','electric field','magnetic field','faraday','permittivity','permeability'],
      importance:[27,24,26,9,14],depth:[36,36,9,19],signals:['assumptions','notation','derivation'],
      concepts:['plane electromagnetic wave','electromagnetic wave','transverse wave','electric field','magnetic field',
        'wave equation','speed of the electromagnetic wave','speed of light','permittivity','permeability','wavelength',
        'angular frequency','amplitude','dipole antenna']}
  ];
  const archiveKey='study-desk/field-profiles';
  const word = string=>string.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.join(' ') || '';
  const has = (text, term)=>(' '+text+' ').includes(' '+term+' ');

  function validate(profile) {
    const weights=(set,length)=>Array.isArray(set) && set.length===length &&
      set.every(n=>Number.isInteger(n) && n>0) && set.reduce((sum,n)=>sum+n,0)===100;
    const phrases=(values,limit)=>Array.isArray(values) && values.length<=limit &&
      values.every(term=>typeof term==='string' && term.length<=72 && word(term));
    if (!profile || !/^[a-z][a-z0-9-]{0,47}$/.test(profile.id) || ['constructor','prototype'].includes(profile.id) ||
        !Number.isSafeInteger(profile.version) || profile.version<1 || typeof profile.label!=='string' ||
        !profile.label.trim() || profile.label.length>72 || !phrases(profile.matches,40) ||
        (profile.id!=='general' && !profile.matches.length) || !phrases(profile.concepts ?? [],80) ||
        !weights(profile.importance,importance.length) || !weights(profile.depth,depth.length) ||
        !Array.isArray(profile.signals) || profile.signals.some(name=>!Object.hasOwn(signals,name))) {
      throw new Error('Choose a field profile JSON file with an ID, version, match terms and valid weights.');
    }
    const {id,version,label,matches,importance:priority,depth:explanation,signals:priorities,concepts=[]}=profile;
    return {id,version,label:label.trim(),matches,importance:priority,depth:explanation,
      signals:[...new Set(priorities)],concepts:[...new Set(concepts.map(phrase=>phrase.trim().toLowerCase()))]};
  }

  function archive() {
    let custom=[];
    try { custom=JSON.parse(localStorage.getItem(archiveKey) || '[]').map(validate); } catch {}
    return [...builtIn,...custom];
  }
  function latest(profiles=archive()) {
    const byId=new Map();
    for (const profile of profiles) {
      if (!byId.has(profile.id) || byId.get(profile.id).version<profile.version) byId.set(profile.id,profile);
    }
    return [...byId.values()];
  }
  function save(input) {
    const profile=validate(input);
    const profiles=archive();
    if (profiles.some(previous=>previous.id===profile.id && previous.version>=profile.version)) {
      throw new Error('Use a higher version to update an archived field profile.');
    }
    localStorage.setItem(archiveKey,JSON.stringify([...profiles.slice(builtIn.length),profile]));
    return profile;
  }
  function choose(title,index,profiles=archive()) {
    const available=latest(profiles);
    const titleWords=word(title);
    const content=word(index.groups.flatMap(group=>[group.title,...group.sections.map(section=>section.name)]).join(' ')+' '+
      index.pages.flatMap(page=>page?.contents || (page?.headline ? [page.headline] : [])).join(' '));
    const scores=available.filter(profile=>profile.id!=='general').map(profile=>{
      const score=[...new Set(profile.matches.map(word))].reduce((sum,term)=>
        sum+(has(titleWords,term)?3:0)+(has(content,term)?(term.includes(' ')?2:1):0),0);
      return {profile,score};
    }).sort((a,b)=>b.score-a.score);
    return scores[0]?.score>=3 && scores[0].score-(scores[1]?.score || 0)>=2 ? scores[0].profile : available.find(profile=>profile.id==='general');
  }
  function evidencePatterns(profile) {
    return Object.fromEntries((profile?.signals || []).map(name => [name,signals[name]]));
  }
  function conceptPattern(profile) {
    const phrases=(profile?.concepts || []).slice().sort((a,b)=>b.length-a.length);
    if (!phrases.length) return null;
    return new RegExp('(?<![\\p{L}\\p{N}])(?:'+phrases.map(phrase=>phrase.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&')).join('|')+
      ')(?![\\p{L}\\p{N}])','giu');
  }

  return {general:builtIn[0],builtIn,validate,latest,save,choose,evidencePatterns,conceptPattern};
})();
if (typeof module!=='undefined') module.exports=FieldProfiles;

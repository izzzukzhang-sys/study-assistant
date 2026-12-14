'use strict';

const FormulaExtraction = (() => {
  const leadIn = /formula|equation|express|written|calculat|variance|deviation|overall risk|correlation|given by/i;
  const equality = /[=≈≠≤≥]/u;
  const numerical = /^[\s\d.,%+×*÷/\-−–^()[\]{}=≈<>≤≥|:√]+$/u;
  const mathWord = /^(?:sin|cos|tan|sqrt|sinh|cosh|tanh|log|exp|ln|lim|frac|cov|corr|var|det|mod|arg|max|min|mean|rms|pi|inf)$/i;
  const proseBoundary = /(?:[.;](?=\s+\p{L})|,(?=\s+(?:the|a|an|and)\b)|\s+(?:where|when|while|if|unless|because|since|to|whenever|then|with|using|before|after|which|for|as|is|are|was|were|we|it|so|(?:in|over)\s+(?:the|a|this|free space|vacuum))\b)/iu;
  const clean = text => text.replace(/\s+/g,' ').trim();
  const equationNumber = /^\((\d+(?:[.-]\d+)*[a-z]?)\)$/i;
  // Keep glyphs and candidate gaps only during import, out of the saved index.
  const replacements = new WeakMap();
  const gaps = new WeakMap();

  function formulaSpan(text) {
    if (text.includes('[=]')) return null;
    const equal=text.search(equality);
    if (equal<0) {
      return /^[^\p{L}]*[∑∫√]/u.test(text) && text.length<140 ? [0,text.length] : null;
    }
    const left=text.slice(0,equal);
    const right=text.slice(equal+1);
    const leftOperand=left.match(/(?:^|[^\p{L}\p{N}_])([\p{L}\p{N}][\p{L}\p{N}_⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉′'\p{M}]{0,4}(?:\s*\([^()]{1,30}\))?)\s*$/u);
    const leftIsMath=left.length<90 && !/\b(?:is|are|was|where|when|and|so|by|if|as|the|we|in)\b/i.test(left) &&
      (!/\p{L}{4,}/u.test(left.replace(/\p{L}+/gu, word => mathWord.test(word)?'x':word)) ||
      /^\s*[\p{L}\p{N}_]{1,24}\s*$/u.test(left));
    if (!leftOperand && !leftIsMath) return null;
    const start=leftIsMath ? 0 : leftOperand.index+leftOperand[0].indexOf(leftOperand[1]);
    const body=right.trimStart();
    const prose=proseBoundary.exec(body);
    const cut=prose ? (right.length-body.length)+prose.index : right.length;
    const end=equal+1+cut;
    const trimmed=text.slice(start,end).trimEnd().replace(/[.,;:]$/,'');
    return trimmed.length<=200 && (trimmed.slice(equal+1-start).trim() || !right.trim()) ? [start,start+trimmed.length] : null;
  }

  function workedSubstitution(notation,context) {
    const worked=/\b(?:worked example|substitut\w*|entering (?:these|the values))\b/i.test(context);
    const rhs=notation.split(equality).slice(1).join('=');
    const amounts=rhs.replace(/\p{Sc}/gu,'');
    if (/\bevaluat(?:e|ing)\b/i.test(context) && /\d+\.\d+\s*×\s*10.*=\s*\d+\.\d+\s*×\s*10/.test(amounts)) return true;
    const values=worked ? amounts.replace(/(?<=\d)\s*(?:[Vm]\s*\/\s*[ms]|[VAmTsNJ]|Hz|Pa|kg)\b/gu,'') : amounts;
    const numbers=values.match(/\d+(?:[.,]\d+)?/g) || [];
    return numerical.test(values) && (numbers.length>1 || numbers.length===1 && worked);
  }

  function notationIssue(parts,y,h,text) {
    // A drawn rule or radical need not have a corresponding text glyph.
    const upper=parts.filter(part=>part.y<y-h*.25);
    const lower=parts.filter(part=>part.y>y+h*.25);
    const baseline=parts.filter(part=>Math.abs(part.y-y)<=h*.2);
    let paired=false;
    for (const a of upper) for (const b of lower) {
      const x=Math.max(a.left,b.left);
      if (x>=Math.min(a.right,b.right)) continue;
      // Two scripts sharing the right edge of a base aren't a fraction.
      const base=baseline.some(part=>Math.abs(part.right-x)<h*.35 && /[\p{L}\p{N})\]]$/u.test(part.item.str.trim()));
      if (!base) return 'stacked operands';
      paired=true;
    }
    if (paired) return 'paired scripts';
    if (/[√∛∜]/u.test(text)) return 'radical';
    if (parts.some(part=>Math.abs(part.y-y)>h*.15)) return 'positioned symbols';
    if (/[�\uE000-\uF8FF⎛-⎠]/u.test(text)) return 'incomplete expression';
    if (equality.test(text) && !text.split(equality).every(s=>s.trim())) return 'line fragment';
  }

  function sourcePointer({issue,row,parts,label,cut,end,marker}) {
    if (issue==='paired scripts') {
      // Keep the surrounding baseline searchable, including terms after
      // the base. A plain concatenation would turn both scripts into text.
      const scripts=parts.filter(part=>Math.abs(part.y-row.y)>row.height*.15);
      return scripts.map(({item},i)=>({item,start:0,end:item.str.length,
        replacement:i===0 ? ' [see equation in the original] ' : ''}));
    }
    const edits=[];
    for (const part of [...parts,...(label?.parts || [])]) {
      const {item,from,to}=part;
      const main=row.parts.includes(part);
      if (main && to<=cut) continue;
      const offset=item.str.length-item.str.trimStart().length;
      let begin=offset+(main ? Math.max(0,cut-from) : 0);
      if (!main && /\p{L}{4,}/u.test(item.str)) {
        // A detached script can put the preceding prose in a separate run.
        begin=item.str.search(equality);
        if (begin<0) begin=item.str.lastIndexOf(':')+1;
        if (!begin) continue;
      }
      edits.push({item,start:begin,end:offset+((main ? Math.min(end,to) : to)-from),
        replacement:main && from<=cut && cut<to ? ' '+marker+' ' : ''});
    }
    return edits;
  }

  // Replace only affected glyphs, so a quotation or definition drawn from the
  // same line cannot present a flattened expression as the author's formula.
  function indexItems(content,formulas) {
    const edits=new Map();
    for (const region of formulas) {
      for (const {item,start,end,replacement} of replacements.get(region) || []) {
        edits.set(item,item.str.slice(0,start)+replacement+item.str.slice(end));
      }
    }
    return edits.size ? content.items.map(item=>edits.has(item) ? {...item,str:edits.get(item),fontName:undefined} : item) : content.items;
  }

  // PDF-space geometry is converted once so the same region works at any zoom.
  function candidates(content, viewport) {
    const rows = [];
    for (const item of content.items) {
      if (!item.str?.trim()) continue;
      const [a,b,,,x,y] = item.transform;
      const [left, baseline] = viewport.convertToViewportPoint(x,y);
      const length = Math.hypot(a,b);
      if (!length) continue;
      const [right, endY] = viewport.convertToViewportPoint(x + a / length * item.width, y + b / length * item.width);
      if (right < left || Math.abs(endY - baseline) > 2) continue;
      const height = Math.max(1,item.height);
      const part={item,left,right,y:baseline};
      const last = rows.at(-1);
      if (last && Math.abs(last.y - baseline) < height * .35 && left >= last.left - 2 && left <= last.right + 2 * height) {
        const from=last.text.length+1;
        const text=item.str.trim();
        last.text += ' ' + text;
        last.parts.push({...part,from,to:from+text.length});
        last.right = Math.max(last.right,right);
        last.height = Math.max(last.height,height);
      } else {
        const text=item.str.trim();
        rows.push({left,right,y:baseline,height,text,parts:[{...part,from:0,to:text.length}]});
      }
    }
    rows.sort((a,b) => a.y - b.y || a.left - b.left);
    const {width,height} = viewport;
    const regions = [];
    const clamp = n => Math.max(0,Math.min(1,n));
    function horizontal(row,offset) {
      const part=row.parts.find(part=>offset>=part.from && offset<=part.to);
      if (!part) return offset===0 ? row.left : row.right;
      return part.left+(part.right-part.left)*(offset-part.from)/(part.to-part.from);
    }
    function precedingProse(i) {
      let start=i;
      while (start>0 && i-start<3) {
        const current=rows[start], previous=rows[start-1];
        if (current.y-previous.y>Math.max(current.height,previous.height)*1.55 ||
            previous.right<current.left || previous.left>current.right || !/\p{L}{4,}/u.test(previous.text)) break;
        start--;
      }
      const text=rows.slice(start,i+1).map(row=>row.safeText || row.text).join(' ');
      return text.length<=240 ? text : '…'+text.slice(-239).replace(/^\S*\s*/,'');
    }
    const included = new Set();
    for (const [i,row] of rows.entries()) {
      const {left,right,y,height:h,text} = row;
      const span=!included.has(row) && formulaSpan(text);
      if (span) {
        const [start,end]=span;
        const notation=text.slice(start,end);
        const inline=clean(text.slice(0,start)+text.slice(end)).replace(/^[.,;:]/,'').trim().length>2;
        const leftEdge=inline ? horizontal(row,start) : left;
        const rightEdge=inline ? horizontal(row,end) : right;
        // Separately positioned operands, superscripts and subscripts can be distinct text runs.
        const tall=!inline && rows.some(other=>Math.abs(other.y-y)<=h && /[⎛-⎠]/u.test(other.text));
        const nearby = rows.filter(other => !(equationNumber.test(other.text) && Math.abs(other.y-y)<h*.25) &&
          (Math.abs(other.y-y) <= Math.max(h,other.height)*.8 ||
          !inline && Math.abs(other.y-y)<=h*(tall ? 2.2 : 1.2) && other.text.length<24 && !equality.test(other.text) && !/\p{L}{4,}/u.test(other.text)) &&
          (!inline || other.right >= leftEdge-h*.4 && other.left <= rightEdge+h*(equality.test(notation.at(-1)) ? 2 : .4)))
          .sort((a,b) => a.left-b.left);
        const at = nearby.indexOf(row);
        let first=at, last=at;
        while (first>0 && nearby[first].left-nearby[first-1].right < h*2) first--;
        while (last+1<nearby.length && nearby[last+1].left-nearby[last].right < h*2) last++;
        const pieces=nearby.slice(first,last+1);
        const rhs=notation.split(equality).slice(1).join('=');
        if (equality.test(notation) && !rhs.trim() && pieces.length<2) continue;
        for (const piece of pieces) included.add(piece);
        let nearbyText='';
        for (let j=i-1; j>=0 && y-rows[j].y<h*4; j--) {
          if (!pieces.includes(rows[j]) && /\p{L}{4,}/u.test(rows[j].text)) { nearbyText=precedingProse(j); break; }
        }
        let following='';
        for (let j=i+1;j<rows.length && rows[j].y-y<h*7;j++) {
          const next=rows[j];
          if (!pieces.includes(next) && next.y>y+h*.5 && /^(?:this is the form|this equation|where|here)\b/i.test(next.text)) {
            following=next.text;
            break;
          }
        }
        const displayContext=following ? nearbyText.slice(-120)+' '+following.slice(0,119) : nearbyText;
        const others=pieces.filter(p=>p!==row);
        const rightmost=Math.max(rightEdge,...others.map(p=>p.right));
        const label=rows.find(other=>equationNumber.test(other.text) && Math.abs(other.y-y)<h &&
          other.left>=rightmost && (other.left-rightmost<=h*8 || !inline && other.right>width*.8 && other.text.includes('.')) &&
          !rows.some(r=>r.left>=rightmost && r.right<=other.left && Math.abs(r.y-y)<h));
        const box=[(Math.min(leftEdge,...others.map(p=>p.left))-h*.45)/width,
          (Math.min(...pieces.map(p=>p.y-p.height))-h*.35)/height,(rightmost+h*.45)/width,
          (Math.max(...pieces.map(p=>p.y+p.height*.35))+h*.2)/height].map(clamp);
        const parts=pieces.flatMap(p=>p===row ? p.parts.filter(part=>part.to>start && part.from<end) : p.parts);
        const raw=pieces.map(piece=>piece===row ? notation : piece.text).join(' ');
        const issue=notationIssue(parts,y,h,raw);
        const attached=notation.split(/\s+/).at(-1);
        const operand=equality.test(notation.slice(0,-attached.length).trim().at(-1)) && issue!=='stacked operands';
        const number=label?.text.match(equationNumber)[1] || (operand ? undefined : attached.match(equationNumber)?.[1]);
        const marker=number ? '[see Eq. ('+number+') in the original]' : '[see equation in the original]';
        const equal=text.search(equality);
        const keepLeft=equal>start && !others.some(p=>p.left<horizontal(row,equal)-h*.25);
        const cut=keepLeft ? equal : start;
        const safeText=issue ? clean(text.slice(start,cut)+' '+marker) : raw;
        if (issue) row.safeText=text.slice(0,start)+safeText+text.slice(end);
        const context=(inline ? text.slice(Math.max(0,start-105),start)+safeText+text.slice(end,end+105) : displayContext).trim().slice(0,240);
        const region={box:box[0]<box[2] && box[1]<box[3] ? box : null,source:'text',text:safeText,layout:inline ? 'inline' : 'display',context,
          role:workedSubstitution(raw,context) ? 'example' : 'reusable',notation:issue ? 'unverified' : 'legible',
          ...(issue ? {issue} : {}),...(number ? {number} : {})};
        if (issue && issue!=='line fragment') {
          replacements.set(region,sourcePointer({issue,row,parts,label,cut,end,marker}));
        }
        regions.push(region);
      } else if (/[:：]$/.test(text) && leadIn.test(text) && !/\b(?:table|chart|figure|data)\s*[:：]$/i.test(text)) {
        // A mathematical lead-in followed by a gap can introduce an image or vector equation.
        const next = rows.slice(i+1).find(r => r.y > y+h*.5 && r.right >= left && r.left <= right+h*2);
        const top = y+h*.28;
        const bottom = Math.min(next ? next.y-next.height : height, y+h*12);
        if (bottom-top >= h*.75 && (!next || !formulaSpan(next.text))) {
          const prior=regions.at(-1);
          const sameEquation=prior?.source==='visual' && y-gaps.get(prior).top<h*10 &&
            /\b(?:this|it)\s+can be (?:written|expressed)\b/i.test(text);
          const available=239-text.length;
          const previous=sameEquation && available>25 ? (prior.context.length<=available ? prior.context :
            prior.context.slice(0,available-1).replace(/\s+\S*$/,'')+'…') : '';
          const context=previous ? previous+' '+text : precedingProse(i);
          const region={box:null,source:'visual',text,layout:'display',role:'reusable',notation:'unverified',context:context.slice(-240)};
          gaps.set(region,{left:left-h,top,bottom,next});
          regions.push(region);
        }
      }
    }
    // A numerator can precede the equality sign in reading order. Do not
    // mistake its leading whitespace for a second equation.
    return regions.filter(region=>!included.has(gaps.get(region)?.next));
  }

  // The text-only PDF.js pass skips raster data but retains the placement
  // transform between save and restore. A lead-in alone gives no highlight.
  function locateVisuals(formulas,viewport,operators,api) {
    if (!operators) return;
    const {fnArray,argsArray}=operators;
    const {OPS,Util}=api;
    const {width,height}=viewport;
    let matrix=viewport.transform;
    const stack=[],images=[];
    for (const [i,op] of fnArray.entries()) {
      if (op===OPS.save) stack.push(matrix);
      if (op===OPS.restore) matrix=stack.pop() || viewport.transform;
      if (op!==OPS.transform) continue;
      matrix=Util.transform(matrix,argsArray[i]);
      if (fnArray[i-1]!==OPS.save || ![OPS.restore,OPS.paintImageXObject,OPS.dependency].includes(fnArray[i+1])) continue;
      const [dx,b,c,dy,x0,y0]=matrix;
      const w=Math.abs(dx), h=Math.abs(dy), x=Math.min(x0,x0+dx), y=Math.min(y0,y0+dy);
      if (b===0 && c===0 && w>10 && h>5 && x>=0 && y>=0 && x+w<=width && y+h<=height) images.push({x,y,w,h});
    }
    for (const region of formulas) {
      const gap=gaps.get(region);
      if (!gap) continue;
      const matches=images.filter(({x,y,h})=>x>=gap.left && y>=gap.top && y+h<=gap.bottom);
      if (matches.length===1) {
        const [{x,y,w,h}]=matches;
        region.box=[x/width,y/height,(x+w)/width,(y+h)/height];
      }
    }
  }

  function valid(region,legacy=false) {
    const box = region?.box;
    return (box===null || Array.isArray(box) && box.length === 4 && box.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
      box[0] < box[2] && box[1] < box[3]) && ['text','visual'].includes(region.source) && typeof region.text === 'string' &&
      (legacy || region.notation==='unverified' || region.notation==='legible' && region.source==='text') &&
      (region.number===undefined || typeof region.number==='string' && equationNumber.test('('+region.number+')')) &&
      ['inline','display'].includes(region.layout) && ['reusable','example','unverified'].includes(region.role) &&
      typeof region.context === 'string' && region.context.length<=240;
  }

  function forConcept(index,entry) {
    const bookIndex=typeof module!=='undefined' && module.exports ? require('./book-index.js') : BookIndex;
    const vocabulary=bookIndex.vocabulary(index);
    const title=entry.title.toLowerCase();
    const source=(entry.chapterEvidence || entry.evidence)?.[0];
    const concept=vocabulary.terms.get(entry.conceptKey) || vocabulary.resolve(title,entry.sectionId,source);
    const ambiguous=vocabulary.candidates(title).length>1;
    if (entry.scope && entry.scope!==concept?.scope || ambiguous && !concept) return [];
    const normalize = value => value.replace(/\bof\s+the\s+/gi,'of ').replace(/(\p{L})\s+\(/gu,'$1(');
    const names=[entry.title,concept?.term,...(entry.aliases || []),...(concept?.aliases || [])].filter(Boolean).map(name=>
      normalize(name).replace(/[\\^$.*+?()[\]{}|]/g,'\\$&').replace(/[ -]+/g,'[ -]+'));
    if (!names.length) return [];
    const term=new RegExp('(?<![\\p{L}\\p{N}])(?:'+names.join('|')+')(?![\\p{L}\\p{N}])','iu');
    const found=[];
    const anchors=[...(entry.evidence || []),...(concept?.uses || []),...(concept?.inferences || [])];
    for (const page of new Set(anchors.map(item=>item.page))) {
      for (const region of index.pages[page-1]?.formulas || []) {
        if (region.role==='example') continue;
        if (ambiguous && vocabulary.resolve(title,undefined,{page,quote:region.context})!==concept) continue;
        if (term.test(normalize(region.context+' '+region.text+(region.number ? ' Eq. '+region.number : '')))) found.push({page,...region});
      }
    }
    const preferred=found.filter(reference=>reference.page===entry.preferredPage);
    const unique=new Map();
    for (const reference of preferred.length ? preferred : found) {
      const key=reference.notation==='legible' ? clean(reference.text).toLowerCase() :
        JSON.stringify([reference.page,reference.number,reference.box,reference.context]);
      if (!unique.has(key)) unique.set(key,reference);
    }
    return [...unique.values()];
  }

  function forExport(index,entry) {
    return forConcept(index,entry).map(({page,box,role,layout,context,notation,number,issue})=>
      ({page,box,role,layout,context,notation,...(number ? {number} : {}),...(issue ? {issue} : {})}));
  }

  return {candidates,indexItems,locateVisuals,valid,forConcept,forExport};
})();

if (typeof module!=='undefined' && module.exports) module.exports=FormulaExtraction;

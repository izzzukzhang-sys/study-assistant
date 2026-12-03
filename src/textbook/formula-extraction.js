'use strict';

const FormulaExtraction = (() => {
  const leadIn = /formula|equation|express|written|calculat|variance|deviation|overall risk|correlation|given by/i;
  const equality = /[=≈≠≤≥]/u;
  const numerical = /^[\s\d.,%+×*÷/\-−–^()[\]{}=≈<>≤≥|:√]+$/u;
  const mathWord = /^(?:sin|cos|tan|sqrt|sinh|cosh|tanh|log|exp|ln|lim|frac|cov|corr|var|det|mod|arg|max|min|mean|rms|pi|inf)$/i;
  const proseBoundary = /(?:[.;](?=\s+\p{L})|\s+(?:where|when|while|if|unless|because|since|to|whenever|then|with|using|before|after|which|for|as|is|are|was|were|we|it|so|(?:in|over)\s+the)\b)/iu;
  const clean = text => text.replace(/\s+/g,' ').trim();

  function formulaSpan(text) {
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
    return trimmed.length<=200 && (trimmed.slice(equal+1-start).trim() || (!right.trim() && leftIsMath)) ? [start,start+trimmed.length] : null;
  }

  function workedSubstitution(notation,context) {
    const worked=/\b(?:worked example|substitut\w*|entering (?:these|the values))\b/i.test(context);
    const rhs=notation.split(equality).slice(1).join('=');
    const amounts=rhs.replace(/\p{Sc}/gu,'');
    const values=worked ? amounts.replace(/(?<=\d)\s*(?:[Vm]\s*\/\s*[ms]|[VAmTsNJ]|Hz|Pa|kg)\b/gu,'') : amounts;
    const numbers=values.match(/\d+(?:[.,]\d+)?/g) || [];
    return numerical.test(values) && (numbers.length>1 || numbers.length===1 && worked);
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
      const last = rows.at(-1);
      if (last && Math.abs(last.y - baseline) < height * .35 && left >= last.left - 2 && left <= last.right + 2 * height) {
        const from=last.text.length+1;
        const text=item.str.trim();
        last.text += ' ' + text;
        last.parts.push({left,right,from,to:from+text.length});
        last.right = Math.max(last.right,right);
        last.height = Math.max(last.height,height);
      } else {
        const text=item.str.trim();
        rows.push({left,right,y:baseline,height,text,parts:[{left,right,from:0,to:text.length}]});
      }
    }
    rows.sort((a,b) => a.y - b.y || a.left - b.left);
    const {width,height} = viewport;
    const regions = [];
    const clamp = n => Math.max(0,Math.min(1,n));
    function add(left,top,right,bottom,source,text,layout,role,context) {
      const box = [left/width,top/height,right/width,bottom/height].map(clamp);
      if (box[2] > box[0] && box[3] > box[1]) regions.push({box,source,text,layout,role,context});
    }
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
      const text=rows.slice(start,i+1).map(row=>row.text).join(' ');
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
        const nearby = rows.filter(other => (Math.abs(other.y-y) <= Math.max(h,other.height)*.8 ||
          !inline && Math.abs(other.y-y)<=h*1.2 && other.text.length<24 && !equality.test(other.text) && !/\p{L}{4,}/u.test(other.text)) &&
          (!inline || other.right >= leftEdge-h*.4 && other.left <= rightEdge+h*.4))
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
        const context=(inline ? text.slice(Math.max(0,start-105),Math.min(text.length,end+105)) : displayContext).trim().slice(0,240);
        const regionText=inline ? notation : pieces.map(piece=>piece===row ? notation : piece.text).join(' ');
        add(Math.min(leftEdge,...pieces.filter(p=>p!==row).map(p=>p.left))-h*.45,
          Math.min(...pieces.map(p=>p.y-p.height))-h*.35,
          Math.max(rightEdge,...pieces.filter(p=>p!==row).map(p=>p.right))+h*.45,
          Math.max(...pieces.map(p=>p.y+p.height*.35))+h*.2,
          'text',regionText,inline ? 'inline' : 'display',workedSubstitution(regionText,context) ? 'example' : 'reusable',context);
      } else if (/[:：]$/.test(text) && leadIn.test(text) && !/\b(?:table|chart|figure|data)\s*[:：]$/i.test(text)) {
        // A mathematical lead-in followed by a gap can introduce an image or vector equation.
        const next = rows.slice(i+1).find(r => r.y > y+h*.5 && r.right >= left && r.left <= right+h*2);
        const top = y+h*.28;
        const bottom = Math.min(next ? next.y-next.height : height, y+h*12);
        if (bottom-top >= h*.75 && (!next || !formulaSpan(next.text))) {
          const prior=regions.at(-1);
          const sameEquation=prior?.source==='visual' && y-prior.box[1]*height<h*10 &&
            /\b(?:this|it)\s+can be (?:written|expressed)\b/i.test(text);
          const available=239-text.length;
          const previous=sameEquation && available>25 ? (prior.context.length<=available ? prior.context :
            prior.context.slice(0,available-1).replace(/\s+\S*$/,'')+'…') : '';
          const context=previous ? previous+' '+text : precedingProse(i);
          add(left-h,top,Math.max(right,left+width*.62),bottom,'visual',text,'display','unverified',context.slice(-240));
        }
      }
    }
    return regions;
  }

  function valid(region) {
    const box = region?.box;
    return Array.isArray(box) && box.length === 4 && box.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
      box[0] < box[2] && box[1] < box[3] && ['text','visual'].includes(region.source) && typeof region.text === 'string' &&
      ['inline','display'].includes(region.layout) && ['reusable','example','unverified'].includes(region.role) &&
      typeof region.context === 'string' && region.context.length<=240;
  }

  function forConcept(index,entry) {
    const vocabulary=BookIndex.vocabulary(index);
    const concept=vocabulary.terms.get(entry.conceptKey) || vocabulary.resolve(entry.title.toLowerCase(),entry.sectionId);
    const normalize = value => value.replace(/\bof\s+the\s+/gi,'of ');
    const names=[entry.title,concept?.term,...(entry.aliases || []),...(concept?.aliases || [])].filter(Boolean).map(name=>
      normalize(name).replace(/[\\^$.*+?()[\]{}|]/g,'\\$&').replace(/[ -]+/g,'[ -]+'));
    if (!names.length) return [];
    const term=new RegExp('(?<![\\p{L}\\p{N}])(?:'+names.join('|')+')(?![\\p{L}\\p{N}])','iu');
    const found=[];
    const anchors=[...(entry.evidence || []),...(concept?.uses || []),...(concept?.inferences || [])];
    for (const page of new Set(anchors.map(item=>item.page))) {
      for (const region of index.pages[page-1]?.formulas || []) {
        if (region.role==='example' || workedSubstitution(region.text,region.context)) continue;
        if (term.test(normalize(region.context+' '+region.text))) found.push({page,...region});
      }
    }
    const preferred=found.filter(reference=>reference.page===entry.preferredPage);
    const unique=new Map();
    for (const reference of preferred.length ? preferred : found) {
      const key=clean(reference.source==='text' ? reference.text : reference.context+' '+reference.text).toLowerCase();
      if (!unique.has(key)) unique.set(key,reference);
    }
    return [...unique.values()];
  }

  return {candidates,valid,forConcept};
})();

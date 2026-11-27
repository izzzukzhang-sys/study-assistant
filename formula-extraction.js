'use strict';

const FormulaExtraction = (() => {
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
        last.text += ' ' + item.str.trim();
        last.right = Math.max(last.right,right);
        last.height = Math.max(last.height,height);
      } else rows.push({left,right,y:baseline,height,text:item.str.trim()});
    }
    rows.sort((a,b) => a.y - b.y || a.left - b.left);
    const {width,height} = viewport;
    const regions = [];
    const clamp = n => Math.max(0,Math.min(1,n));
    function add(left,top,right,bottom,source,text) {
      const box = [left/width,top/height,right/width,bottom/height].map(clamp);
      if (box[2] > box[0] && box[3] > box[1]) regions.push({box,source,text});
    }
    const included = new Set();
    for (const [i,row] of rows.entries()) {
      const {left,right,y,height:h,text} = row;
      if (/[=≈≠≤≥∑∫√]/u.test(text) && text.length <= 180 && !included.has(row)) {
        // Separately positioned operands, superscripts and subscripts can be distinct text runs.
        const nearby = rows.filter(other => Math.abs(other.y-y) <= Math.max(h,other.height)*.8)
          .sort((a,b) => a.left-b.left);
        const at = nearby.indexOf(row);
        let first=at, last=at;
        while (first>0 && nearby[first].left-nearby[first-1].right < h*2) first--;
        while (last+1<nearby.length && nearby[last+1].left-nearby[last].right < h*2) last++;
        const pieces=nearby.slice(first,last+1);
        for (const piece of pieces) included.add(piece);
        add(Math.min(...pieces.map(p=>p.left))-h*.35, Math.min(...pieces.map(p=>p.y-p.height))-h*.35,
          Math.max(...pieces.map(p=>p.right))+h*.35, Math.max(...pieces.map(p=>p.y+p.height*.35))+h*.2,
          'text',pieces.map(p=>p.text).join(' '));
      } else if (/[:：]$/.test(text) && /formula|equation|express|written|calculat|variance|deviation|overall risk|correlation|given by|as follows/i.test(text)) {
        // A mathematical lead-in followed by a gap can introduce an image or vector equation.
        const next = rows.slice(i+1).find(r => r.y > y+h*.5 && r.right >= left && r.left <= right+h*2);
        const top = y+h*.28;
        const bottom = Math.min(next ? next.y-next.height : height, y+h*12);
        if (bottom-top >= h*.75) add(left-h,top,Math.max(right,left+width*.62),bottom,'visual',text);
      }
    }
    return regions;
  }

  function valid(region) {
    const box = region?.box;
    return Array.isArray(box) && box.length === 4 && box.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
      box[0] < box[2] && box[1] < box[3] && ['text','visual'].includes(region.source) && typeof region.text === 'string';
  }

  function crop(page,box,tighten) {
    let x = Math.floor(box[0]*page.width), y = Math.floor(box[1]*page.height);
    let w = Math.ceil(box[2]*page.width)-x, h = Math.ceil(box[3]*page.height)-y;
    if (w < 2 || h < 2) return null;
    if (tighten) {
      const {data} = page.getContext('2d').getImageData(x,y,w,h);
      let left=w, right=-1, top=h, bottom=-1, ink=0;
      for (let row=0; row<h; row++) {
        for (let col=0; col<w; col++) {
          const p = (row*w+col)*4;
          if (Math.min(data[p],data[p+1],data[p+2]) > 150 || data[p+3] < 128) continue;
          left=Math.min(left,col); right=Math.max(right,col);
          top=Math.min(top,row); bottom=row; ink++;
        }
      }
      if (ink < 12 || right-left < 5 || bottom-top < 3) return null;
      left=Math.max(0,left-3); top=Math.max(0,top-3);
      w=Math.min(w,right+4)-left; h=Math.min(h,bottom+4)-top;
      x+=left; y+=top;
    }
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    canvas.getContext('2d').drawImage(page,x,y,w,h,0,0,w,h);
    return canvas;
  }

  function panel(root, pagePreview, report) {
    const list=root.querySelector('.formula-list'), instruction=root.querySelector('.formula-hint');
    const capture=root.querySelector('.formula-capture');
    const outline=pagePreview.querySelector('#formula-region');
    let sheet=null, regions=[], number=0, title='', corner=null, selecting=false;
    function resetCapture() {
      selecting=false; corner=null;
      outline.hidden=true;
      capture.textContent='Select formula region';
      capture.setAttribute('aria-pressed','false');
    }
    function append(canvas,caption) {
      const fig=document.createElement('figure'), label=document.createElement('figcaption');
      label.textContent=caption;
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label',caption);
      const download=document.createElement('button');
      download.className='text-action';
      download.textContent='Download PNG';
      const filename=title+' - page '+number+' - formula '+(list.children.length+1)+'.png';
      download.onclick=() => canvas.toBlob(blob => {
        if (!blob) { report('The formula image could not be exported.'); return; }
        const url=URL.createObjectURL(blob), link=document.createElement('a');
        link.href=url; link.download=filename; link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      },'image/png');
      fig.append(label,canvas,download); list.append(fig);
    }
    function draw() {
      if (!root.open || !sheet || list.dataset.ready) return;
      list.dataset.ready='true';
      for (const region of regions) {
        const image=crop(sheet,region.box,true);
        if (image) append(image,'PDF p. '+number+' · '+region.text);
      }
      instruction.textContent=list.children.length ? 'Check each suggested crop against the page.' :
        'No automatic matches on this page. Select a formula region to capture it.';
    }
    root.ontoggle=() => { if (root.open) draw(); else resetCapture(); };
    capture.onclick=() => {
      if (selecting) { resetCapture(); draw(); instruction.textContent='Selection canceled.'; return; }
      selecting=true; capture.textContent='Cancel selection'; capture.setAttribute('aria-pressed','true');
      instruction.textContent='Choose two opposite corners on the page. With a keyboard, move the marker with the arrow keys and press Enter at each corner.';
      pagePreview.focus();
    };
    function outlineTo(point) {
      if (!corner) return;
      const [x,y]=point;
      outline.hidden=false;
      outline.style.left=Math.min(corner[0],x)*100+'%';
      outline.style.top=Math.min(corner[1],y)*100+'%';
      outline.style.width=Math.abs(corner[0]-x)*100+'%';
      outline.style.height=Math.abs(corner[1]-y)*100+'%';
    }
    pagePreview.onpointermove=event => {
      if (!corner) return;
      const rect=pagePreview.getBoundingClientRect();
      outlineTo([(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height]);
    };
    function pick(point) {
      if (!selecting || !sheet || !root.open) return false;
      if (!corner) { corner=point; outlineTo(point); report('First corner set. Choose the opposite corner.'); return true; }
      const box=[Math.min(corner[0],point[0]),Math.min(corner[1],point[1]),Math.max(corner[0],point[0]),Math.max(corner[1],point[1])];
      const image=crop(sheet,box,false);
      if (!image) { report('Choose a larger formula region.'); return true; }
      append(image,'Selected formula · PDF p. '+number); resetCapture();
      instruction.textContent='Selected formula captured. Download the PNG to keep it.';
      report('Formula captured.'); return true;
    }
    function setPage(canvas,record,pageNumber,bookTitle) {
      sheet=canvas; regions=record?.formulas || []; number=pageNumber; title=bookTitle;
      resetCapture(); capture.disabled=!sheet;
      list.replaceChildren(); delete list.dataset.ready;
      instruction.textContent=sheet ? '' : 'Waiting for the page preview…';
      draw();
    }
    return {setPage,pick,outlineTo};
  }
  return {candidates,valid,panel};
})();

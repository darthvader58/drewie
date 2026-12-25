(() => {
  if (globalThis.DrewieDrawing) return;
  const NS = 'http://www.w3.org/2000/svg';
  const colors = {
    ink: ['#5d5b69', '#f0eef2'], purple: ['#7656b3', '#ece4fb'],
    mint: ['#367b66', '#def2e8'], peach: ['#ae6844', '#fbe6d6'], blue: ['#487ba0', '#e0eff9']
  };
  function node(name, attributes = {}, text) {
    const el = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
    if (text !== undefined) el.textContent = text;
    return el;
  }
  const measure = document.createElement('canvas').getContext('2d');
  let labels = [];
  function wrap(value, width, size) {
    measure.font = `${size}px Arial, sans-serif`;
    const result = [];
    for (const paragraph of String(value).split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (line && measure.measureText(line + ' ' + word).width > width) { result.push(line); line = ''; }
        if (measure.measureText(word).width > width) {
          for (const ch of word) { if (line && measure.measureText(line + ch).width > width) { result.push(line); line = ''; } line += ch; }
        } else line += (line ? ' ' : '') + word;
      }
      if (line) result.push(line);
    }
    return result;
  }
  function textLines(parent, value, x, y, width, center = false, height = 100, fixed = false) {
    if (!String(value).trim()) return;
    width = Math.max(24, width); height = Math.max(20, height);
    let size = 24, lines = wrap(value, width, size);
    while (size > 16 && lines.length * size * 1.25 > height) { size -= 1; lines = wrap(value, width, size); }
    // If the model's container cannot hold readable text, use a connected callout.
    const callout = lines.length * size * 1.25 > height;
    if (callout) { size = 20; width = Math.max(width, 180); lines = wrap(value, width, size); fixed = false; }
    measure.font = `${size}px Arial, sans-serif`;
    const w = Math.max(...lines.map(l => measure.measureText(l).width)), h = lines.length * size * 1.25;
    const left = center ? x - w / 2 : x, top = center ? y - h / 2 : y - size;
    const text = node('text', { class: 'sketch-label', 'text-anchor': 'start', 'data-callout': String(callout) });
    text.style.font = `${size}px Arial, sans-serif`;
    text.append(node('title', {}, value));
    labels.push({ parent, text, lines, size, x: left, y: top, w, h, anchor: { x, y }, fixed, callout });
  }
  const overlaps = (a,b) => a.x < b.x+b.w+8 && a.x+a.w+8 > b.x && a.y < b.y+b.h+8 && a.y+a.h+8 > b.y;
  function placeLabels(svg, height) {
    const floor = height - 165;
    const occupied = [];
    // Keep fitted labels inside their shapes; place free labels around them.
    for (const label of [...labels].sort((a,b) => Number(b.fixed)-Number(a.fixed))) {
      const original = { x: label.x, y: label.y };
      const clamp = (x,y) => ({ x: Math.max(10, Math.min(990-label.w,x)), y: Math.max(10,Math.min(floor-label.h,y)), w: label.w,h:label.h });
      let box = clamp(label.x,label.y);
      if (!label.fixed && occupied.some(b=>overlaps(box,b))) {
        const candidates = [];
        for (let y=10;y+label.h<=floor;y+=20) for(let x=10;x+label.w<=990;x+=20) {
          const candidate={x,y,w:label.w,h:label.h};
          if(!occupied.some(b=>overlaps(candidate,b))) candidates.push(candidate);
        }
        candidates.sort((a,b)=>Math.hypot(a.x-original.x,a.y-original.y)-Math.hypot(b.x-original.x,b.y-original.y));
        if(candidates.length)box=candidates[0];
      }
      // A displaced label retains an explicit link to its intended source location.
      if(Math.hypot(box.x-original.x,box.y-original.y)>14 || label.callout) {
        label.text.dataset.callout='true';
        label.parent.append(node('path',{d:`M ${label.anchor.x} ${label.anchor.y} L ${box.x+box.w/2} ${box.y+box.h/2}`,fill:'none',stroke:'currentColor','stroke-width':1.4,'stroke-dasharray':'4 4',class:'label-leader'}));
      }
      label.text.setAttribute('x',box.x);label.text.setAttribute('y',box.y+label.size);
      label.lines.forEach((line,i)=>label.text.append(node('tspan',{x:box.x,dy:i?label.size*1.25:0},line)));
      label.parent.append(label.text);occupied.push(box);
    }
    svg.dataset.labelCollisions=String(occupied.filter((b,i)=>occupied.slice(0,i).some(a=>overlaps(a,b))).length);
  }
  // `height` is set only by the desktop app, whose canvas matches the display.
  function render(svg, step, animate = true, speed = 1, height) {
    svg.replaceChildren(); labels = [];
    svg.style.setProperty('--appear-duration', `${450 / speed}ms`);
    svg.style.setProperty('--stroke-duration', `${600 / speed}ms`);
    svg.setAttribute('viewBox', `0 0 1000 ${height || 600}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', step.title + '. ' + step.explanation);
    svg.append(node('title', {}, step.title));
    step.shapes.forEach((s, index) => {
      const [stroke, tint] = colors[s.color] || colors.purple;
      // Over a live screen, an unlabelled outline must not hide what it circles.
      const fill = height && !s.text.trim() ? 'none' : tint;
      const g = node('g', { class: animate ? 'sketch-shape animate' : 'sketch-shape', style: `--delay:${index * 130 / speed}ms`, color: stroke });
      if (s.kind === 'box' || s.kind === 'circle') {
        g.append(s.kind === 'box'
          ? node('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: 20, fill, stroke, 'stroke-width': 3 })
          : node('ellipse', { cx: s.x + s.w / 2, cy: s.y + s.h / 2, rx: s.w / 2, ry: s.h / 2, fill, stroke, 'stroke-width': 3 }));
        textLines(g, s.text, s.x + s.w / 2, s.y + s.h / 2, s.kind === 'circle' ? s.w * .68 : s.w - 24, true, s.kind === 'circle' ? s.h * .68 : s.h - 16, true);
      } else if (['triangle-equilateral', 'triangle-isosceles'].includes(s.kind)) {
        const height = s.kind === 'triangle-equilateral' ? s.w * Math.sqrt(3) / 2 : s.h;
        g.append(node('path', { d: `M ${s.x+s.w/2} ${s.y} L ${s.x} ${s.y+height} L ${s.x+s.w} ${s.y+height} Z`, fill:'none',stroke,'stroke-width':4,'stroke-linejoin':'round',pathLength:1,class:'sketch-stroke' }));
        if(s.text) textLines(g,s.text,s.x+s.w/2,s.y+height*.65,s.w*.4,true,height*.3);
      } else if (s.kind === 'curve') {
        g.append(node('path',{d:`M ${s.x} ${s.y+s.h} Q ${s.x+s.w/2} ${s.y-s.h} ${s.x+s.w} ${s.y+s.h}`,fill:'none',stroke,'stroke-width':3,pathLength:1,class:'sketch-stroke'}));
        if(s.text) textLines(g,s.text,s.x+s.w/2,s.y-12,s.w,true,60);
      } else if (s.kind === 'triangle') {
        const d = `M ${s.x} ${s.y} L ${s.x} ${s.y + s.h} L ${s.x + s.w} ${s.y + s.h} Z`;
        g.append(node('path', { d, fill: 'none', stroke, 'stroke-width': 5, 'stroke-linejoin': 'round', pathLength: 1, class: 'sketch-stroke' }));
        const corner = Math.min(24, s.w / 5, s.h / 5);
        g.append(node('path', { d: `M ${s.x} ${s.y + s.h - corner} h ${corner} v ${corner}`, fill: 'none', stroke, 'stroke-width': 3 }));
        if (s.text) textLines(g, s.text, s.x + s.w / 2, s.y + s.h / 2, Math.max(100, s.w / 2), true);
      } else if (s.kind === 'highlight') {
        g.append(node('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: 10, fill: 'none', stroke, 'stroke-width': 4 }));
        if (s.text) textLines(g, s.text, s.x, Math.max(28, s.y - 12), s.w);
      } else if (s.kind === 'arrow' || s.kind === 'line') {
        const ex = s.x + s.w, ey = s.y + s.h, a = Math.atan2(s.h, s.w);
        g.append(node('path', { d: `M ${s.x} ${s.y} L ${ex} ${ey}`, fill: 'none', stroke, 'stroke-width': 3, 'stroke-linecap': 'round', pathLength: 1, class: 'sketch-stroke' }));
        if (s.kind === 'arrow') g.append(node('path', { d: `M ${ex - 14 * Math.cos(a - 0.5)} ${ey - 14 * Math.sin(a - 0.5)} L ${ex} ${ey} L ${ex - 14 * Math.cos(a + 0.5)} ${ey - 14 * Math.sin(a + 0.5)}`, fill: 'none', stroke, 'stroke-width': 3, 'stroke-linecap': 'round' }));
        if (s.text) textLines(g, s.text, s.x + s.w / 2, s.y + s.h / 2 - 16, Math.max(130, Math.abs(s.w)), true);
      } else if (s.kind === 'text') textLines(g, s.text, s.x, s.y + 24, s.w, false, s.h);
      svg.append(g);
    });
    placeLabels(svg, height || 600);
  }
  const mascot = `<svg viewBox="0 0 80 80" aria-hidden="true"><path d="M20 22 Q40 9 60 22 L65 57 Q40 72 15 57Z" fill="#eee4fc" stroke="#7656b3" stroke-width="2.5"/><path d="M27 18 Q40 11 53 18" fill="none" stroke="#7656b3" stroke-width="2.5"/><ellipse cx="30" cy="38" rx="3" ry="5" fill="#493566"/><ellipse cx="50" cy="38" rx="3" ry="5" fill="#493566"/><path d="M34 49 Q40 55 46 49" fill="none" stroke="#493566" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="24" cy="46" rx="5" ry="3" fill="#efb7ad"/><ellipse cx="56" cy="46" rx="5" ry="3" fill="#efb7ad"/><path d="M63 44 L75 26 L79 29 L67 48Z" fill="#f3c36a" stroke="#9a7941" stroke-width="1.5"/><path d="M18 58 L14 64 M59 59 L64 65" stroke="#7656b3" stroke-width="3" stroke-linecap="round"/></svg>`;
  globalThis.DrewieDrawing = { render, mascot };
})();

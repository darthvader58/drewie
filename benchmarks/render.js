import { chromium } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { validateGeometry } from '../shared/scene.js';
const manifest=JSON.parse(await readFile('benchmarks/data/manifest.json','utf8'));
const dir=process.env.BENCH_RESULTS || 'benchmarks/results/v1';
const outputDir=process.env.BENCH_RENDER_OUTPUT || dir;
const rendererPath=process.env.BENCH_RENDERER || 'extension/renderer.js';
await mkdir(`${outputDir}/renders`,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.DREWIE_TEST_BROWSER?{executablePath:process.env.DREWIE_TEST_BROWSER}:{channel:'chromium'})});
const metrics=[];
try {
 const page=await browser.newPage({viewport:{width:1000,height:600},deviceScaleFactor:1});
 await page.setContent('<style>body{margin:0;background:#252931}.background{position:absolute;inset:0;width:1000px;height:600px;opacity:.65}.drewie{position:relative;width:1000px;height:600px}.sketch{width:1000px;height:600px}.caption{position:absolute;left:60px;right:60px;bottom:15px;padding:10px;background:#fff;color:#333;font:16px sans-serif}</style><img class="background"><div class="drewie"><svg class="sketch"></svg><div class="caption"></div></div>');
 await page.addStyleTag({content:await readFile('extension/overlay.css','utf8')});
 await page.addScriptTag({content:await readFile(rendererPath,'utf8')});
 for(const c of manifest.cases) {
  const output=JSON.parse(await readFile(`${dir}/${c.id}-drewie.json`,'utf8'));
  if(!output.scene)continue;
  // Apply the same geometry normalization production applies before rendering.
  if(!process.env.BENCH_RAW_GEOMETRY) validateGeometry(output.scene);
  const bytes=c.image?await readFile(c.image):null;
  const image=bytes?`data:image/${bytes[0]===137?'png':'jpeg'};base64,${bytes.toString('base64')}`:'';
  for(const [index,step] of output.scene.steps.entries()) {
   const result=await page.evaluate(({step,image})=>{
    document.querySelector('.background').src=image;
    DrewieDrawing.render(document.querySelector('.sketch'),step,false);
    document.querySelector('.caption').textContent=step.title+'. '+step.explanation;
    const boxes=[...document.querySelectorAll('.sketch-label')].filter(el=>el.textContent.trim()).map(el=>{const b=el.getBBox();const label=[...el.querySelectorAll('tspan')].map(t=>t.textContent).join(' ')||el.textContent;const g=el.parentNode;const index=[...g.parentNode.children].filter(n=>n.classList.contains('sketch-shape')).indexOf(g);const shape=['box','circle'].includes(step.shapes[index]?.kind)?g.querySelector('rect,ellipse'):null;const s=shape?.getBBox();return{text:label,x:b.x,y:b.y,w:b.width,h:b.height,container:s?{x:s.x,y:s.y,w:s.width,h:s.height}:null};});
    const overlap=[];
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
      const a=boxes[i],b=boxes[j];const area=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
      if(area>0.15*Math.min(a.w*a.h,b.w*b.h))overlap.push([i,j]);
    }
    return{boxes,overlap,outside:boxes.filter(b=>b.x<0||b.y<0||b.x+b.w>1000||b.y+b.h>600),overflow:boxes.filter(b=>b.container&&(b.x<b.container.x-8||b.y<b.container.y-8||b.x+b.w>b.container.x+b.container.w+8||b.y+b.h>b.container.y+b.container.h+8)),noteRegion:boxes.filter(b=>b.y+b.h>440)};
   },{step,image});
   metrics.push({id:c.id,step:index+1,...result});
   await page.screenshot({path:`${outputDir}/renders/${c.id}-step-${index+1}.png`});
  }
 }
}finally{await browser.close();}
const summary={steps:metrics.length,stepsWithLabelOverlap:metrics.filter(m=>m.overlap.length).length,stepsWithContainerOverflow:metrics.filter(m=>m.overflow.length).length,stepsWithOffscreenText:metrics.filter(m=>m.outside.length).length,stepsWithNoteRegionIntrusion:metrics.filter(m=>m.noteRegion.length).length};
await writeFile(`${outputDir}/render-audit.json`,JSON.stringify({summary,metrics},null,2));console.log(JSON.stringify(summary));

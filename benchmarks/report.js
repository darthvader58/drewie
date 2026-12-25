import { readFile, writeFile } from 'node:fs/promises';
const manifest=JSON.parse(await readFile('benchmarks/data/manifest.json','utf8'));
const dir=process.env.BENCH_RESULTS || 'benchmarks/results/v1';
const norm=x=>String(x).trim().toLowerCase().replace(/^['"]|['"]$/g,'').replace(/\s+/g,'');
export function correct(answer,ref) {
 if(!answer.trim())return false;
 if(ref.choices?.length) return norm(answer)===norm(ref.answer);
 if(['integer','float'].includes(ref.answer_type)) {
  const value=Number(answer.replace(/,/g,'')),gold=Number(ref.answer);if(!Number.isFinite(value))return false;
  return ref.answer_type==='integer' ? value===gold : value.toFixed(ref.precision??2)===gold.toFixed(ref.precision??2);
 }
 return norm(answer)===norm(ref.answer);
}
const rows=[];
for(const c of manifest.cases) {
 const grade=JSON.parse(await readFile(`${dir}/${c.id}-grade.json`,'utf8'));
 const row={id:c.id,dataset:c.dataset,stratum:c.stratum};
 for(const arm of ['drewie','clicky-public-prompt']) {
  const output=JSON.parse(await readFile(`${dir}/${c.id}-${arm}.json`,'utf8'));
  const scored=grade.value[grade.order.indexOf(arm)===0?'A':'B'];
  const score=output.status!=='ok'?0:c.dataset==='MathVista'?Number(correct(scored.answer,c.reference)):scored.criteria.filter(x=>x.pass).length/scored.criteria.length;
  row[arm]={score,seconds:output.seconds,status:output.status,extracted:scored.answer,expected:c.reference.answer,failedCriteria:scored.criteria.filter(x=>!x.pass),errorSummary:scored.error_summary};
 }
 rows.push(row);
}
let seed=20261029;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const pct=x=>(100*x).toFixed(1)+'%';
const summary=[];
for(const dataset of [...new Set(rows.map(r=>r.dataset))]) {
 const group=rows.filter(r=>r.dataset===dataset),n=group.length;
 const diffs=group.map(r=>r.drewie.score-r['clicky-public-prompt'].score);
 const bootstrap=Array.from({length:10000},()=>mean(Array.from({length:n},()=>diffs[Math.floor(random()*n)]))).sort((a,b)=>a-b);
 summary.push({dataset,n,drewie:mean(group.map(r=>r.drewie.score)),baseline:mean(group.map(r=>r['clicky-public-prompt'].score)),difference:mean(diffs),pairedBootstrap95:[bootstrap[250],bootstrap[9749]],wins:diffs.filter(x=>x>0).length,ties:diffs.filter(x=>x===0).length,losses:diffs.filter(x=>x<0).length});
}
const latency={};for(const arm of ['drewie','clicky-public-prompt']) {const values=rows.map(r=>r[arm].seconds).sort((a,b)=>a-b);latency[arm]={median:values[Math.floor(values.length/2)],p90:values[Math.ceil(.9*values.length)-1],errors:rows.filter(r=>r[arm].status!=='ok').length};}
await writeFile(`${dir}/scores.json`,JSON.stringify({summary,latency,rows},null,2));
let md=`# Drewie comparative pilot — measured results\n\n36 fixed public-benchmark cases, GPT-5.4 mini through Codex for both arms; GPT-5.4 blind rubric judging/extraction. Baseline is Clicky's public prompt, not its current private application. No learner memory. See [protocol](../../PROTOCOL.md). Small stratified sample, adapted scoring; these are not official leaderboard results.\n\n| Benchmark | n | Drewie | Public-prompt baseline | Paired difference, 95% bootstrap interval | W/T/L |\n|---|---:|---:|---:|---|---|\n`;
for(const s of summary)md+=`| ${s.dataset} | ${s.n} | ${pct(s.drewie)} | ${pct(s.baseline)} | ${(100*s.difference).toFixed(1)} pp [${s.pairedBootstrap95.map(v=>(100*v).toFixed(1)).join(', ')}] | ${s.wins}/${s.ties}/${s.losses} |\n`;
md+='\nMathVista: deterministic final-answer accuracy after answer extraction without gold labels. Tutoring: macro-average fraction of original criteria passed per item, unweighted; this differs from official grading configurations. Confidence intervals resample items within this small sample and do not account for model/judge variability.\n\n';
for(const [arm,s] of Object.entries(latency))md+=`- ${arm}: median ${s.median.toFixed(1)} s, p90 ${s.p90.toFixed(1)} s; ${s.errors} generation failures.\n`;
md+='\n## Case-level audit\n\n';
for(const r of rows) {
 md+=`### ${r.id}\n\nScores: Drewie ${pct(r.drewie.score)}; baseline ${pct(r['clicky-public-prompt'].score)}.\n\n`;
 if(r.dataset==='MathVista')md+=`Reference: ${JSON.stringify(r.drewie.expected)}; Drewie extracted: ${JSON.stringify(r.drewie.extracted)}; baseline: ${JSON.stringify(r['clicky-public-prompt'].extracted)}.\n\n`;
 else for(const arm of ['drewie','clicky-public-prompt']) {md+=`${arm}: ${r[arm].errorSummary || 'No separate factual error reported.'}\n\n`;for(const x of r[arm].failedCriteria)md+=`- ${x.id}: ${x.reason.replace(/\n/g,' ')}\n`;md+='\n';}
}
await writeFile(`${dir}/REPORT.md`,md);console.log(JSON.stringify({summary,latency},null,2));

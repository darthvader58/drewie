import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const seed = 'drewie-eval-2026-10-29-v1';
const hash = x => createHash('sha256').update(x).digest('hex');
async function get(url) { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error(`${r.status}: ${url.split('?')[0]}`); return r; }
async function pool(items, fn, n = 4) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); })); }
const select = (rows, key, count, id) => [...new Set(rows.map(key))].sort().flatMap(group => rows.filter(r => key(r) === group).sort((a,b) => hash(seed + id(a)).localeCompare(hash(seed + id(b)))).slice(0,count));
await mkdir('benchmarks/data/images', { recursive: true });
const math = JSON.parse(await readFile('benchmarks/data/mathvista-testmini.json', 'utf8'));
const mathSelected = select(Object.values(math), r => r.metadata.task, 3, r => r.pid);
const tutorRows = [];
await pool(Array.from({ length: 15 }, (_, i) => i * 100), async offset => {
 const filename = `benchmarks/data/tutor-${offset}.json`; let data;
 try { data = JSON.parse(await readFile(filename, 'utf8')); }
 catch { data = await (await get(`https://datasets-server.huggingface.co/rows?dataset=ScaleAI%2FTutorBench&config=default&split=train&offset=${offset}&length=100`)).json(); await writeFile(filename, JSON.stringify(data)); }
 tutorRows.push(...data.rows.map(r => r.row));
});
const tutorSelected = select(tutorRows, r => r.BATCH.match(/USE_CASE_\d/)[0], 3, r => r.TASK_ID);
const mm = (await readFile('benchmarks/data/mmtutorbench.jsonl', 'utf8')).trim().split('\n').map(JSON.parse);
const domains = ['algebra','analysis_and_calculus','geometry','statistics'];
const mmSelected = select(mm.filter(r => domains.includes(r.domain)), r => r.domain, 3, r => r.instance_id);
const cases = [];
await pool(mathSelected, async r => {
 // The Hugging Face rows use the same ordered testmini PIDs. Validate identity before using pixels.
 const offset = Number(r.pid) - 1;
 const data = await (await get(`https://datasets-server.huggingface.co/rows?dataset=AI4Math%2FMathVista&config=default&split=testmini&offset=${offset}&length=1`)).json();
 const row = data.rows[0].row; if (row.pid !== r.pid) throw Error('MathVista PID mismatch');
 cases.push({ id:`mathvista-${r.pid}`, dataset:'MathVista', stratum:r.metadata.task, question:row.query, context:{title:'MathVista problem', visibleText:r.question}, imageURL:row.decoded_image.src, reference:{answer:r.answer, choices:r.choices, answer_type:r.answer_type, precision:r.precision}, sourceId:r.pid });
});
for (const r of mmSelected) cases.push({ id:`mmtutor-${r.instance_id}`, dataset:'MMTutorBench', stratum:r.domain, question:r.question, context:{title:r.video_title || 'Math lecture frame'}, imageURL:`https://huggingface.co/datasets/Tangchiu/mmtutorbench/resolve/main/${r.img}`, reference:{answer:r.answer, rubrics:r.rubric.evaluation_criteria}, sourceId:r.instance_id });
for (const r of tutorSelected) cases.push({ id:`tutor-${r.TASK_ID}`, dataset:'TutorBench', stratum:r.BATCH, question:r.FOLLOW_UP_PROMPT || r.PROMPT, context:{title:`${r.SUBJECT} tutoring`, originalQuestion:r.PROMPT, previousExplanation:r.UC1_INITIAL_EXPLANATION || ''}, imageURL:r.Image?.src || r.IMAGE_URL || null, reference:{rubrics:JSON.parse(r.RUBRICS).map((item,i) => ({id:String(i),criterion:item.criteria,attributes:item.attributes}))}, sourceId:r.TASK_ID });
await pool(cases, async c => {
 if(c.imageURL) { const bytes=Buffer.from(await (await get(c.imageURL)).arrayBuffer()); c.image=`benchmarks/data/images/${c.id}.jpg`; c.imageSHA256=hash(bytes); await writeFile(c.image,bytes); }
 delete c.imageURL;
});
cases.sort((a,b)=>a.id.localeCompare(b.id));
for(const c of cases) if(typeof c.question !== 'string' || !c.question.trim()) throw Error(`Missing question: ${c.id}`);
const swift=await readFile('benchmarks/data/ClickyCompanionManager.swift','utf8');
const match=swift.match(/private static let companionVoiceResponseSystemPrompt = """\n([\s\S]*?)\n    """/); if(!match) throw Error('Clicky prompt extraction failed');
await writeFile('benchmarks/data/clicky-system.txt', match[1].split('\n').map(l=>l.startsWith('    ')?l.slice(4):l).join('\n'));
const revision=JSON.parse(await readFile('benchmarks/data/clicky-revision.json','utf8')).sha;
const manifest={seed,created:new Date().toISOString(),model:'gpt-5.4-mini',judge:'gpt-5.4',effort:'low',clickyRevision:revision,clickyPromptSHA256:hash(match[1]),drewiePromptSHA256:hash(await readFile('server/prompt.js')),population:{mathvista:1000,mmtutor:770,tutorbench:tutorRows.length},sampling:'15 MathVista (3 per task); 12 MMTutorBench (3 per selected domain); 9 TutorBench (3 per use case). Lowest SHA256(seed + source ID), selected before generation. No outcome-based exclusions.',cases};
await writeFile('benchmarks/data/manifest.json',JSON.stringify(manifest,null,2));
console.log(JSON.stringify({cases:cases.length,images:cases.filter(c=>c.image).length,tutorPopulation:tutorRows.length,manifestSHA256:hash(JSON.stringify(manifest))}));

// Offline long-conversation retrieval check. No model calls: it measures whether
// the turns holding the answer reach the model at all, which bounds every
// downstream score. Data: LongMemEval-S (benchmarks/data/longmemeval-s.json).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { selectConversation, MAX_TURNS } from '../shared/conversation.js';

const seed = 'drewie-longctx-2026-11-02';
const sizes = [25, 50, 100, MAX_TURNS];
const out = process.env.BENCH_RESULTS || 'benchmarks/results/v2/long-context';
const rows = JSON.parse(await readFile('benchmarks/data/longmemeval-s.json', 'utf8'))
  .filter(r => !r.question_id.endsWith('_abs'));
const rank = id => createHash('sha256').update(seed + id).digest('hex');

// Pair each user message with the assistant reply that follows, as overlay.js stores turns.
function toTurns(session) {
  const turns = [];
  for (let i = 0; i < session.length; i++) {
    if (session[i].role !== 'user') continue;
    const reply = session[i + 1]?.role === 'assistant' ? session[i + 1] : null;
    turns.push({ question: session[i].content.slice(0, 2000), answer: (reply?.content || '').slice(0, 4000), evidence: Boolean(session[i].has_answer || reply?.has_answer) });
  }
  return turns;
}

function transcript(row, size) {
  const sessions = row.haystack_sessions.map((s, i) => ({ id: row.haystack_session_ids[i], index: i, turns: toTurns(s) }));
  const answer = new Set(row.answer_session_ids);
  const picked = sessions.filter(s => answer.has(s.id));
  let count = picked.reduce((n, s) => n + s.turns.length, 0);
  if (count > size) return null;
  for (const s of sessions.filter(s => !answer.has(s.id)).sort((a, b) => rank(row.question_id + a.id).localeCompare(rank(row.question_id + b.id)))) {
    if (count + s.turns.length > size) continue;
    picked.push(s); count += s.turns.length;
  }
  // Chronological order, as the haystack was lived.
  return picked.sort((a, b) => a.index - b.index).flatMap(s => s.turns);
}

const retrieve = (turns, question, options) => selectConversation({ title: 't', drawing: {}, turns: turns.map(({ question, answer }) => ({ question, answer })) }, question, options).turns.map(t => ({ index: t.turnNumber - 1, chars: t.question.length + t.answer.length }));
const strategies = {
  'last-6 (v1)': (turns) => turns.map((t, index) => ({ index, chars: t.question.length + t.answer.length })).slice(-6),
  'retrieval, full text (v2)': (turns, question) => retrieve(turns, question, { budget: 24000, limit: 18, excerpt: 0 }),
  'retrieval + excerpts (v2.1)': (turns, question) => retrieve(turns, question)
};

const results = {};
for (const size of sizes) {
  for (const [name, select] of Object.entries(strategies)) {
    const byType = {}; let any = 0, all = 0, n = 0, chars = 0;
    for (const row of rows) {
      const turns = transcript(row, size);
      if (!turns || !turns.some(t => t.evidence)) continue;
      const selected = select(turns, row.question), chosen = new Set(selected.map(s => s.index));
      const evidence = turns.map((t, i) => t.evidence ? i : -1).filter(i => i >= 0);
      const hitAny = evidence.some(i => chosen.has(i)), hitAll = evidence.every(i => chosen.has(i));
      chars += selected.reduce((sum, s) => sum + s.chars, 0);
      n++; any += hitAny; all += hitAll;
      const t = byType[row.question_type] ||= { n: 0, all: 0 };
      t.n++; t.all += hitAll;
    }
    results[`${size}/${name}`] = { size, strategy: name, questions: n, anyEvidenceRecall: any / n, allEvidenceRecall: all / n, meanContextChars: Math.round(chars / n),
      byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, Number((v.all / v.n).toFixed(3))])) };
  }
}
await mkdir(out, { recursive: true });
await writeFile(`${out}/results.json`, JSON.stringify({ seed, source: 'LongMemEval-S (non-abstention)', results }, null, 2));
console.table(Object.values(results).map(r => ({ turns: r.size, strategy: r.strategy, n: r.questions, 'any-evidence': (r.anyEvidenceRecall * 100).toFixed(1) + '%', 'all-evidence': (r.allEvidenceRecall * 100).toFixed(1) + '%', chars: r.meanContextChars })));

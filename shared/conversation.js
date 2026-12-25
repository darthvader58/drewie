// Keep the local transcript intact, but bound what each model sees. No reference
// answers, benchmark identifiers, remote services or generated summaries here.
export const MAX_TURNS = 200;
const words = text => String(text).toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
const stop = new Set('the and that this with from have what does how about would could please explain your into then'.split(' '));
// Older retrieved turns are sent as a window around the query terms: a long reply
// usually matters for one passage, and full text would crowd out other evidence.
function excerpt(text, query, max) {
  text = String(text);
  if (text.length <= max) return text;
  const lower = text.toLowerCase(), hits = [];
  for (const w of query) for (let i = lower.indexOf(w); i >= 0; i = lower.indexOf(w, i + 1)) hits.push(i);
  hits.sort((a, b) => a - b);
  let start = 0, best = -1;
  for (const h of hits) {
    const from = Math.max(0, Math.min(h - Math.floor(max / 4), text.length - max));
    const count = hits.filter(x => x >= from && x < from + max).length;
    if (count > best) { best = count; start = from; }
  }
  return `${start ? '…' : ''}${text.slice(start, start + max)}${start + max < text.length ? '…' : ''}`;
}
export function selectConversation(conversation, question, { budget = 32000, limit = 30, excerpt: older = 1200 } = {}) {
  if (!conversation) return null;
  const turns = conversation.turns || [];
  if (!turns.length) return { ...conversation, totalTurns: 0, omittedTurns: 0 };
  const query = [...new Set(words(question).filter(w => !stop.has(w)))];
  const documents = turns.map(t => words(`${t.question}\n${t.answer}`));
  const average = documents.reduce((n, d) => n + d.length, 0) / documents.length || 1;
  const frequencies = new Map(query.map(w => [w, documents.filter(d => d.includes(w)).length]));
  const ranked = turns.map((t, index) => {
    const doc = documents[index];
    let score = query.reduce((sum, w) => {
      const tf = doc.filter(x => x === w).length;
      const idf = Math.log(1 + (turns.length - frequencies.get(w) + .5) / (frequencies.get(w) + .5));
      return sum + idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * doc.length / average));
    }, 0);
    if (/\b(remember|from now|always|instead|correction|actually|prefer|do not|don't)\b/i.test(t.question)) score += 2;
    return { index, score };
  }).sort((a,b) => b.score - a.score || b.index - a.index);
  const recent = turns.map((_,i)=>i).slice(-6).reverse();
  const priority = [...new Set([...recent, 0, ...ranked.filter(r=>r.score>0).map(r=>r.index)])];
  const shown = index => {
    const turn = turns[index];
    if (!older || recent.includes(index)) return turn;
    const q = excerpt(turn.question, query, Math.floor(older * .4));
    return { ...turn, question: q, answer: excerpt(turn.answer, query, older - q.length) };
  };
  const chosen = new Map(); let used = 0;
  for (const index of priority) {
    const turn = shown(index), size = turn.question.length + turn.answer.length;
    if (chosen.size >= limit || used + size > budget) continue;
    chosen.set(index, turn); used += size;
  }
  const order = [...chosen.keys()].sort((a,b)=>a-b);
  return { ...conversation, turns: order.map(index => ({ ...chosen.get(index), turnNumber: index + 1 })), totalTurns: turns.length, omittedTurns: turns.length - chosen.size };
}

const shape = (kind, x, y, w, h, text, color = 'purple') => ({ kind, x, y, w, h, text, color });
const box = (x, y, text, color = 'purple') => shape('box', x, y, 220, 95, text, color);
const arrow = (x, y, w, h, text = '') => shape('arrow', x, y, w, h, text, 'ink');
const label = (x, y, text) => shape('text', x, y, Math.min(850, 960 - x), 60, text, 'ink');
export const demos = {
  pythagoras: {
    title: 'Pythagoras, drawn on your screen',
    intro: 'Let’s draw a right triangle right here.',
    check: 'If the two shorter sides are 6 and 8, how long is the hypotenuse?',
    steps: [
      { title: '1. Start with a right angle', explanation: 'This theorem applies to right triangles. The little square marks the 90° angle.', shapes: [shape('triangle', 230, 80, 390, 270, '', 'purple'), shape('text', 170, 190, 100, 50, 'a', 'mint'), shape('text', 400, 360, 100, 50, 'b', 'mint'), shape('text', 460, 140, 160, 60, 'c', 'peach')] },
      { title: '2. The longest side is opposite the right angle', explanation: 'The two legs are a and b. The slanted side c is the hypotenuse. Their squared lengths satisfy a² + b² = c².', shapes: [shape('triangle', 190, 80, 340, 270, '', 'purple'), shape('text', 130, 180, 80, 50, 'a', 'mint'), shape('text', 350, 360, 80, 50, 'b', 'mint'), shape('text', 390, 145, 80, 50, 'c', 'peach'), shape('text', 610, 180, 310, 60, 'a² + b² = c²', 'purple')] },
      { title: '3. Try a 3–4–5 triangle', explanation: '3² + 4² = 9 + 16 = 25. So c² = 25, and the positive side length is c = 5.', shapes: [shape('triangle', 190, 80, 340, 270, '', 'purple'), shape('text', 130, 180, 80, 50, '3', 'mint'), shape('text', 350, 360, 80, 50, '4', 'mint'), shape('text', 390, 145, 80, 50, '5', 'peach'), shape('text', 610, 130, 300, 150, '3² + 4² = 5²\n9 + 16 = 25', 'purple')] }
    ]
  },
  attention: {
    title: 'Attention, one connection at a time',
    intro: "Let's draw this out. Attention lets a token gather the context it needs.",
    check: 'If we change the query, why might the attention weights change?',
    steps: [
      { title: '1. Each token starts with a representation', explanation: 'In “the cat sat”, each token has a vector containing information about that token and its position. We’ll focus on how “sat” collects context.', shapes: [box(80, 170, 'the', 'mint'), box(390, 170, 'cat', 'peach'), box(700, 170, 'sat'), label(80, 360, 'A token is represented by numbers, not just a word.')] },
      { title: '2. Queries ask; keys describe', explanation: 'Learned projections turn token representations into queries, keys, and values. A query is compared with keys to score relevance. This is a useful analogy, not a literal question stored in the vector.', shapes: [box(80, 80, 'Query from “sat”'), box(640, 80, 'Keys from tokens', 'mint'), arrow(320, 125, 290, 0, 'compare'), box(360, 340, 'Similarity scores', 'peach'), arrow(750, 200, -180, 110), label(80, 495, 'scores = QKᵀ / √dₖ  (plus a mask, when needed)')] },
      { title: '3. Turn scores into a weighted mixture', explanation: 'Softmax converts scores to nonnegative weights that sum to 1 for each query. Attention takes a weighted sum of value vectors. In a causal language model, future tokens are masked out.', shapes: [box(70, 100, 'Scores', 'peach'), arrow(310, 145, 70, 0), box(400, 100, 'Softmax weights', 'mint'), arrow(640, 145, 70, 0), box(730, 100, 'Mix values'), label(80, 340, 'Attention(Q, K, V) = softmax(QKᵀ / √dₖ + mask)V'), label(80, 430, 'New representation = useful context gathered from tokens.')] },
      { title: '4. Multiple heads learn different relationships', explanation: 'Each head has its own learned projections. Their outputs are concatenated and projected again. Heads can learn different relationships, but do not have fixed human-assigned roles.', shapes: [box(80, 220, 'Token vectors', 'mint'), box(420, 60, 'Head 1'), box(420, 220, 'Head 2', 'peach'), box(420, 380, 'Head 3', 'blue'), arrow(320, 260, 70, -150), arrow(320, 265, 70, 0), arrow(320, 270, 70, 150), box(730, 220, 'Combine outputs'), arrow(660, 270, 50, 0)] }
    ]
  },
  moe: {
    title: 'Mixture of experts: choose a few helpers',
    intro: 'One token, a little routing decision, a few expert networks. Let’s trace it.',
    check: 'Why can an MoE model have many parameters but activate only a fraction for each token?',
    steps: [
      { title: '1. A router scores the experts', explanation: 'In a typical sparse MoE feed-forward layer, a learned router uses a token’s hidden state to score available expert networks. Attention may still be shared.', shapes: [box(80, 220, 'Token hidden state', 'mint'), arrow(320, 265, 110, 0), box(460, 220, 'Learned router'), arrow(700, 265, 80, 0), shape('circle', 800, 210, 120, 120, 'scores', 'peach')] },
      { title: '2. Only a few experts process this token', explanation: 'The router selects a small subset, often top-k experts. This illustration uses k = 2; architectures vary. Experts are learned neural networks, not predefined subject specialists.', shapes: [box(60, 220, 'Router'), box(410, 60, 'Expert A ✓', 'mint'), box(410, 220, 'Expert B', 'ink'), box(410, 380, 'Expert C ✓', 'peach'), arrow(300, 250, 80, -140), arrow(300, 280, 80, 140), label(690, 230, 'k = 2')] },
      { title: '3. Combine the selected outputs', explanation: 'The chosen experts’ outputs are combined using routing weights. Load balancing and capacity handling help prevent too many tokens crowding the same expert.', shapes: [box(80, 100, 'Expert A output', 'mint'), box(80, 350, 'Expert C output', 'peach'), arrow(320, 145, 190, 100, 'weight A'), arrow(320, 395, 190, -100, 'weight C'), box(550, 220, 'Weighted sum'), label(80, 500, 'Many stored parameters. A smaller active subset per token.')] }
    ]
  },
  memory: {
    title: 'Virtual memory: two addresses, one byte',
    intro: 'Your program sees its own address space. Let’s follow an address to RAM.',
    check: 'When a virtual page maps to a physical frame, which part of the address stays unchanged?',
    steps: [
      { title: '1. Split the virtual address', explanation: 'For fixed-size pages, a virtual address consists of a virtual page number and an offset within that page. With 4 KiB pages, the offset uses 12 bits.', shapes: [box(380, 60, 'Virtual address'), arrow(430, 175, -150, 110), arrow(550, 175, 150, 110), box(100, 340, 'Page number', 'mint'), box(650, 340, 'Offset', 'peach')] },
      { title: '2. Look up the mapping', explanation: 'The MMU checks a translation cache called the TLB. On a miss, page tables are consulted. A valid mapping identifies a physical frame and access permissions.', shapes: [box(60, 220, 'Virtual page', 'mint'), arrow(300, 265, 60, 0), box(390, 220, 'TLB / page tables'), arrow(630, 265, 60, 0), box(720, 220, 'Physical frame', 'blue'), label(80, 430, 'Translation also checks whether the access is permitted.')] },
      { title: '3. Keep the offset; change the frame', explanation: 'The physical frame number is combined with the unchanged offset to form the physical address. A missing or invalid mapping can cause a page fault; the OS decides how to handle it.', shapes: [box(100, 100, 'Physical frame', 'blue'), box(650, 100, 'Same offset', 'peach'), arrow(230, 220, 170, 100), arrow(760, 220, -170, 100), box(390, 370, 'Physical address'), label(80, 520, 'Page faults are not always disk reads; some are errors or first-use allocation.')] }
    ]
  }
};
export function demoFor(topic = '') {
  return demos[/expert|moe/i.test(topic) ? 'moe' : /memory|virtual|page table/i.test(topic) ? 'memory' : /attention|transformer/i.test(topic) ? 'attention' : 'pythagoras'];
}

// Real model request: how soon is the first step ready, and do its cues match its words?
import { generateLesson } from '../server/harness.js';
import { validateScene, stepPublisher } from '../server/index.js';
const harness = process.argv[2] || 'claude', canvas = { height: 650 }, started = Date.now();
const seconds = () => ((Date.now() - started) / 1000).toFixed(1) + 's';
const publisher = stepPublisher(canvas), times = [];
const scene = await generateLesson({ harness, canvas, question: process.argv[3] || 'Why does the hypotenuse squared equal the sum of the other two squares?', context: { title: 'Blank note', app: 'Notes' } }, {
  signal: AbortSignal.timeout(120000), onStatus: () => {}, validate: s => validateScene(s, canvas),
  onStep: (step, index) => { publisher.add(step, index); times.push(seconds()); }
});
const shapes = scene.steps.flatMap(s => s.shapes.map(shape => [s.explanation.toLowerCase(), shape.cue.toLowerCase()]));
console.log(JSON.stringify({ harness, stepsReadyAt: times, lessonReadyAt: seconds(), published: publisher.steps.length, steps: scene.steps.length,
  cuesFound: `${shapes.filter(([text, cue]) => cue && text.includes(cue)).length}/${shapes.length}`, firstExplanation: scene.steps[0].explanation }));
process.exit(0);

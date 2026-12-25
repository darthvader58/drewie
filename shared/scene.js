export const sceneSchema = {
  type: 'object', additionalProperties: false,
  required: ['title', 'intro', 'steps', 'check'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 90 },
    intro: { type: 'string', maxLength: 240 },
    check: { type: 'string', maxLength: 240 },
    steps: {
      type: 'array', minItems: 1, maxItems: 7,
      items: {
        type: 'object', additionalProperties: false,
        required: ['title', 'explanation', 'shapes'],
        properties: {
          title: { type: 'string', maxLength: 80 },
          explanation: { type: 'string', maxLength: 450 },
          shapes: {
            type: 'array', minItems: 1, maxItems: 24,
            items: {
              type: 'object', additionalProperties: false,
              required: ['kind', 'x', 'y', 'w', 'h', 'text', 'color'],
              properties: {
                kind: { type: 'string', enum: ['box', 'text', 'arrow', 'circle', 'triangle', 'triangle-equilateral', 'triangle-isosceles', 'curve', 'line', 'highlight'] },
                x: { type: 'number', minimum: 0, maximum: 960 },
                y: { type: 'number', minimum: 0, maximum: 560 },
                w: { type: 'number', minimum: -960, maximum: 960 },
                h: { type: 'number', minimum: -560, maximum: 560 },
                text: { type: 'string', maxLength: 100 },
                color: { type: 'string', enum: ['ink', 'purple', 'mint', 'peach', 'blue'] }
              }
            }
          }
        }
      }
    }
  }
};

export const CAPTION_TOP = 430;
export const BOARD_HEIGHT = 600;
// A desktop canvas is 1000 units wide with the display's own proportions, so
// circles stay round. `cue` ties each shape to the words that introduce it.
export function sceneSchemaFor(canvas) {
  if (!canvas) return sceneSchema;
  const schema = structuredClone(sceneSchema);
  const shape = schema.properties.steps.items.properties.shapes.items;
  shape.properties.y.maximum = canvas.height - 40;
  shape.properties.h = { type: 'number', minimum: 40 - canvas.height, maximum: canvas.height - 40 };
  shape.properties.cue = { type: 'string', maxLength: 80 };
  shape.required = [...shape.required, 'cue'];
  return schema;
}
const round = n => Math.round(n * 100) / 100;
// The bottom band belongs to the spoken caption. Lift (and only if necessary,
// uniformly shrink) the drawn diagram above it. Highlights mark real page
// content, so they stay exactly where the model put them.
function fitAboveCaption(shapes, captionTop) {
  const ink = shapes.filter(s => s.kind !== 'highlight');
  if (!ink.length) return;
  const ys = ink.flatMap(s => [s.y, s.y + s.h]), xs = ink.flatMap(s => [s.x, s.x + s.w]);
  const top = Math.min(...ys), bottom = Math.max(...ys), height = bottom - top;
  if (bottom <= captionTop) return;
  const target = Math.max(10, Math.min(top, captionTop - height));
  const scale = Math.min(1, (captionTop - target) / (height || 1));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const s of ink) {
    s.x = round(cx + (s.x - cx) * scale); s.y = round(target + (s.y - top) * scale);
    s.w = round(s.w * scale); s.h = round(s.h * scale);
  }
}

export function validateGeometry(scene, height = BOARD_HEIGHT) {
  for (const step of scene.steps) {
    for (const s of step.shapes) {
      if (s.kind === 'triangle-equilateral') s.h = round(s.w * Math.sqrt(3) / 2);
      if (!['arrow', 'line'].includes(s.kind) && (s.w < 0 || s.h < 0)) throw new Error('Shapes need positive dimensions.');
      if (s.x + s.w < 0 || s.x + s.w > 1000 || s.y + s.h < 0 || s.y + s.h > height) {
        throw new Error('Drawing extends beyond the board.');
      }
    }
    fitAboveCaption(step.shapes, height - (BOARD_HEIGHT - CAPTION_TOP));
  }
  return scene;
}

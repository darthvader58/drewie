// Pulls finished steps out of a scene while its JSON is still being written.
// Feed it text as it arrives; it calls onStep(step, index) once per complete step.
export function stepReader(onStep) {
  let depth = 0, inString = false, escaped = false, string = '', key = '', inSteps = false, object = null, index = 0;
  return function feed(text) {
    for (const ch of text) {
      if (object !== null) object += ch;
      if (inString) {
        if (escaped) { escaped = false; string += ch; }
        else if (ch === '\\') escaped = true;
        else if (ch === '"') { inString = false; if (depth === 1) key = string; }
        else string += ch;
        continue;
      }
      if (ch === '"') { inString = true; string = ''; }
      else if (ch === '{' || ch === '[') {
        depth++;
        if (ch === '[' && depth === 2 && key === 'steps') inSteps = true;
        if (ch === '{' && depth === 3 && inSteps) object = '{';
      } else if (ch === '}' || ch === ']') {
        if (ch === '}' && depth === 3 && object !== null) {
          const text = object; object = null;
          onStep(JSON.parse(text), index++);
        }
        if (ch === ']' && depth === 2) inSteps = false;
        depth--;
      }
    }
  };
}

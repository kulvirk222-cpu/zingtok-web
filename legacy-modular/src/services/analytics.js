// Placeholder analytics. Events are buffered in memory (capped) so UI code can call
// track() today. When an analytics connector is added, flush() sends them out.
const MAX_BUFFER = 200;
const buffer = [];

export function track(name, props = {}) {
  buffer.push({ name, props, at: Date.now() });
  if (buffer.length > MAX_BUFFER) buffer.shift();
}

export function pendingEvents() {
  return [...buffer];
}

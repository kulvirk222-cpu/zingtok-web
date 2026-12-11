import { isPermanent } from '../router.js';

// Writes that could not reach a remote engine. Replayed in order when an engine is back.
// A write the server refuses for good (bad input, not allowed) is dropped, so it cannot block the queue.
const KEY = 'zt.outbox.v1';

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
};
const write = (items) => localStorage.setItem(KEY, JSON.stringify(items));

export const outbox = {
  add(op, args) {
    write([...read(), { id: crypto.randomUUID(), op, args, at: Date.now() }]);
  },

  pending(op) {
    return read().filter((item) => !op || item.op === op);
  },

  // run(op, args) should throw on failure. Returns { sent, dropped }.
  async flush(run) {
    let sent = 0;
    let dropped = 0;
    for (const item of read()) {
      try {
        await run(item.op, item.args);
        sent += 1;
      } catch (err) {
        if (!isPermanent(err)) break; // temporary failure: keep this and everything after it, in order
        dropped += 1;
      }
      write(read().filter((other) => other.id !== item.id));
    }
    return { sent, dropped };
  },
};

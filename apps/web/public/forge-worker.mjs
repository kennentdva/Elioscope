import init, { forgeSet } from './engine/elioscope_core.js';

// SetForge takes up to a couple of seconds on the full catalog: run it off the page thread.
self.onmessage = async ({ data }) => {
  try {
    await init();
    self.postMessage({ result: JSON.parse(forgeSet(JSON.stringify(data))) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

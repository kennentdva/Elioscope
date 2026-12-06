import init, { solveInventoryBuild } from './engine/elioscope_core.js';

self.onmessage = async ({ data }) => {
  try {
    await init();
    self.postMessage({ result: JSON.parse(solveInventoryBuild(JSON.stringify(data))) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

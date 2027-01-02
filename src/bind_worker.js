// bind.js beside the page: a garment comes in, and where its points hold on goes out.
import { bindAll } from './bind.js';

self.onmessage = ({ data: { mesh, use, jobs } }) => {
  try {
    const made = bindAll(mesh, use, jobs);
    self.postMessage({ made }, made.flatMap(({ holds, ways }) => [holds.buffer, ...(ways ? [ways.buffer] : [])]));
  } catch (e) {
    self.postMessage({ wrong: e.message });
  }
};

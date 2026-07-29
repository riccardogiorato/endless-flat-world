import '../../style.css';
import { startChunkWorldApp } from '../../app/chunkWorldApp';

// /lab/chunks — V1/V2 chunk-streaming debug page: terrain, coordinates,
// borders, loaded count, radii, generation hashes, seed and version.
const app = startChunkWorldApp({
  hudTitle: 'lab/chunks',
  debugChunks: true,
  extraDiagnostics: ({ streamer, params, centerChunk }) => {
    const center = centerChunk();
    return {
      seed: String(params.seed),
      gen: String(params.generationVersion),
      radius: `load ${streamer.loadRadius} / keep ${streamer.retentionRadius}`,
      'center hash': String(streamer.getChunkHash(center.x, center.z) ?? '-'),
    };
  },
});
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());

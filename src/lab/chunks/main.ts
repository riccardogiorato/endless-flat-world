import '../../style.css';
import { startChunkWorldApp } from '../../app/chunkWorldApp';

// /lab/chunks — V1 chunk-streaming debug page: chunk coordinates, borders,
// loaded count, radii, generation hashes, seed and generation version.
startChunkWorldApp({
  hudTitle: 'lab/chunks',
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

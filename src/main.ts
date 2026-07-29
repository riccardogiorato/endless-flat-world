import './style.css';
import { startChunkWorldApp } from './app/chunkWorldApp';

// V1: the main page runs the endless deterministic chunk world.
// (The V0 flat-ground app still lives at /lab/player.)
startChunkWorldApp({ hudTitle: 'endless-flat-world' });

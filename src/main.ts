import './style.css';
import { startChunkWorldApp } from './app/chunkWorldApp';

// V2: the main page runs the endless deterministic height-field world.
// (The V0 flat-ground app still lives at /lab/player.)
const app = startChunkWorldApp({ hudTitle: 'endless-flat-world' });
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());

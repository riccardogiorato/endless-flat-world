import '../../style.css';
import { startFlatWorldApp } from '../../app/flatWorldApp';

// /lab/player — V0 movement, jumping, gravity and ground collision in isolation.
const app = startFlatWorldApp();
if (import.meta.hot) import.meta.hot.dispose(() => app.dispose());

import './style.css';

// /lab/ — index of the isolated engine labs. One typed data list is the
// single source of truth; cards are rendered from it (no duplicated markup).
// No framework, no dependencies — plain DOM with textContent throughout.

/** One engine lab listed on the /lab/ index. */
interface LabEntry {
  /** Display name of the lab, e.g. "Player". */
  readonly name: string;
  /** Route of the lab page, e.g. "/lab/player". */
  readonly href: string;
  /** Exactly which subsystem the lab isolates. */
  readonly isolates: string;
  /** Exactly what a reviewer should verify inside the lab. */
  readonly verify: string;
}

const LABS: readonly LabEntry[] = [
  {
    name: 'Player',
    href: '/lab/player',
    isolates:
      'Isolates first-person movement: walking, running, jumping, gravity, ground collision and camera feel on a flat ground plane.',
    verify:
      'Verify: WASD walks and runs at the expected speeds, Space jumps and lands back on the ground, the capsule never sinks below the plane, and mouse look tracks without inversion.',
  },
  {
    name: 'Chunks',
    href: '/lab/chunks',
    isolates:
      'Isolates deterministic chunk streaming: coordinate rebasing and seamless loading/unloading of the chunk neighborhood around the player.',
    verify:
      'Verify: exactly 81 chunks stay loaded, chunk hashes are identical across reloads and streaming orders, and no holes or seams appear while walking.',
  },
  {
    name: 'Sky',
    href: '/lab/sky',
    isolates:
      'Isolates the sky: the day/night clock, sun, lighting, fog and deterministic stars.',
    verify:
      'Verify: the clock drives sun position, lighting and fog smoothly through the day/night cycle, and the star field is identical for the same seed and time.',
  },
];

function createLabCard(lab: LabEntry): HTMLLIElement {
  const item = document.createElement('li');

  // The whole card is one link: a large click target whose accessible name
  // is the lab name plus its explanatory copy.
  const link = document.createElement('a');
  link.className = 'card';
  link.href = lab.href;

  const name = document.createElement('h2');
  name.textContent = lab.name;

  const route = document.createElement('p');
  route.className = 'card-route';
  route.textContent = lab.href;

  const isolates = document.createElement('p');
  isolates.className = 'card-isolates';
  isolates.textContent = lab.isolates;

  const verify = document.createElement('p');
  verify.className = 'card-verify';
  verify.textContent = lab.verify;

  link.append(name, route, isolates, verify);
  item.append(link);
  return item;
}

function renderLabIndex(root: HTMLElement): void {
  const header = document.createElement('header');

  const nav = document.createElement('nav');
  const gameLink = document.createElement('a');
  gameLink.className = 'game-link';
  gameLink.href = '/';
  gameLink.textContent = '← Back to the game';
  nav.append(gameLink);

  const kicker = document.createElement('p');
  kicker.className = 'kicker';
  kicker.textContent = 'endless-flat-world';

  const heading = document.createElement('h1');
  heading.textContent = 'Engine labs';

  const intro = document.createElement('p');
  intro.className = 'intro';
  intro.textContent =
    'Each lab runs one engine subsystem in isolation at its own URL, so it can be reviewed and verified without booting the full game.';

  header.append(nav, kicker, heading, intro);

  const list = document.createElement('ul');
  list.className = 'cards';
  for (const lab of LABS) {
    list.append(createLabCard(lab));
  }

  // replaceChildren keeps re-renders (e.g. HMR) idempotent.
  root.replaceChildren(header, list);
}

const root = document.getElementById('app');
if (!root) throw new Error('lab index: #app root element is missing');
renderLabIndex(root);
if (import.meta.hot) import.meta.hot.dispose(() => root.replaceChildren());

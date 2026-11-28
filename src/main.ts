import Phaser from 'phaser';
import { GameScene } from './game/GameScene';
import { loadBareRiver, loadLevel, loadLevelList, type LevelInfo, type LoadedLevel } from './game/levels';
import { attachGamepad, attachKeyboard, attachOnScreenControls } from './input/devices';
import { InputHub } from './input/InputHub';

// URL parameters:
//   (none)                             show the level menu
//   ?level=<id>                        play a level from public/levels/levels.json
//   ?river=<url of a river manifest>   play a bare river asset on its own course
//   &debug=1                           start with the physics overlay on
const query = new URLSearchParams(location.search);
const status = document.getElementById('loading')!;

function showMenu(levels: LevelInfo[]): void {
  const menu = document.getElementById('menu')!;
  const title = document.createElement('h1');
  title.textContent = 'Kayak Simulator';
  menu.append(title);
  for (const level of levels) {
    const link = document.createElement('a');
    const params = new URLSearchParams(query);
    params.set('level', level.id);
    link.href = `?${params}`;
    const name = document.createElement('strong');
    name.textContent = level.name;
    const text = document.createElement('span');
    text.textContent = level.description;
    link.append(name, text);
    menu.append(link);
  }
  status.remove();
  menu.hidden = false;
  menu.querySelector('a')?.focus();
}

function play(level: LoadedLevel): void {
  const hub = new InputHub();
  attachKeyboard(hub);
  attachGamepad(hub);
  attachOnScreenControls(hub, document.getElementById('ui')!);

  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#3d5230',
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: new GameScene(level.river, level.course, hub, query.has('debug')),
  });
  document.title = `${level.name} · Kayak Simulator`;
  status.remove();
  document.getElementById('ui')!.hidden = false;
}

async function start(): Promise<void> {
  const riverUrl = query.get('river');
  if (riverUrl) return play(await loadBareRiver(riverUrl));

  const levels = await loadLevelList();
  const id = query.get('level');
  if (!id) return showMenu(levels);
  const level = levels.find((l) => l.id === id);
  if (!level) throw new Error(`there is no level "${id}"`);
  play(await loadLevel(level));
}

start().catch((error: unknown) => {
  console.error(error);
  status.classList.add('error');
  status.textContent = `Could not start: ${error instanceof Error ? error.message : String(error)}`;
});

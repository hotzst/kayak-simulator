import Phaser from 'phaser';
import { GameScene } from './game/GameScene';
import { attachGamepad, attachKeyboard, attachOnScreenControls } from './input/devices';
import { InputHub } from './input/InputHub';
import { loadRiverFromUrl } from './river/loadRiver';

// URL parameters:
//   ?river=<url of a river manifest>   load another river asset
//   ?debug=1                           start with the physics overlay on
const query = new URLSearchParams(location.search);
const riverUrl = query.get('river') ?? 'rivers/synthetic-test/river.json';
const status = document.getElementById('loading')!;

async function start(): Promise<void> {
  const river = await loadRiverFromUrl(riverUrl);

  const hub = new InputHub();
  attachKeyboard(hub);
  attachGamepad(hub);
  attachOnScreenControls(hub, document.getElementById('ui')!);

  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#3d5230',
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: new GameScene(river, hub, query.has('debug')),
  });
  status.remove();
  document.getElementById('ui')!.hidden = false;
}

start().catch((error: unknown) => {
  console.error(error);
  status.classList.add('error');
  status.textContent = `Could not load the river asset "${riverUrl}": ${error instanceof Error ? error.message : String(error)}`;
});

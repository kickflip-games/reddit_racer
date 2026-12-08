import type { Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import raceCar from './assets/kenney/car-kit/race-lite.glb?url&inline';

export { initializeGame } from './game-scene';

let bundledCar: Promise<Group | undefined> | undefined;

/** One immutable car template for the page. Player and ghost borrow its
 * geometry; only their poses/materials differ. No model or texture request. */
export function loadBundledRaceCar(): Promise<Group | undefined> {
  bundledCar ??= Promise.resolve()
    .then(async () => {
      const encoded = raceCar.slice(raceCar.indexOf(',') + 1);
      const bytes = Uint8Array.from(atob(encoded), (char) =>
        char.charCodeAt(0)
      );
      return (await new GLTFLoader().parseAsync(bytes.buffer, '')).scene;
    })
    .catch(() => undefined);
  return bundledCar;
}

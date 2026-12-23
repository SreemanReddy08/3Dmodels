import { AnimationMixer, type AnimationAction, type AnimationClip, type Object3D } from "three";

/** Baked glTF clips. Speed eases in and out so machines spin up instead of snapping. */
export class AnimationManager {
  private mixer: AnimationMixer;
  private actions = new Map<string, { action: AnimationAction; target: number; rate: number }>();

  constructor(root: Object3D, clips: AnimationClip[]) {
    this.mixer = new AnimationMixer(root);
    for (const c of clips) this.actions.set(c.name, { action: this.mixer.clipAction(c), target: 0, rate: 0 });
  }

  sync(state: Record<string, { playing: boolean; speed: number }>) {
    for (const [name, a] of this.actions) a.target = state[name]?.playing ? state[name].speed : 0;
  }

  update(dt: number): boolean {
    let busy = false;
    for (const a of this.actions.values()) {
      a.rate += (a.target - a.rate) * Math.min(1, dt * 2.6);
      if (Math.abs(a.rate - a.target) < 0.004) a.rate = a.target;
      if (a.rate !== 0) {
        if (!a.action.isRunning()) a.action.play();
        a.action.paused = false;
        a.action.timeScale = a.rate;
        busy = true;
      } else if (a.action.isRunning()) a.action.paused = true;
    }
    if (busy) this.mixer.update(dt);
    return busy;
  }

  reset() { for (const a of this.actions.values()) { a.action.stop(); a.rate = a.target = 0; } }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot() as Object3D); }
}

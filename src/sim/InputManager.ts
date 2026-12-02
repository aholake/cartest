import { useSimStore } from '../store/useSimStore';
import type { ControlInput } from '../types/sim';

/**
 * Aggregates keyboard, HUD virtual pedals, and Web Gamepad inputs into
 * smoothed normalized driving controls.
 */
export class InputManager {
  private keys = new Set<string>();
  private currentSteer = 0;
  private currentThrottle = 0;
  private currentBrake = 0;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    // Prevent page scrolling with arrow keys or spacebar
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keys.add(code);
      return;
    }

    this.keys.add(code);
    const store = useSimStore.getState();

    switch (code) {
      case 'KeyC':
        store.cycleCameraMode();
        break;
      case 'KeyQ':
        store.toggleTurnSignal('left');
        break;
      case 'KeyE':
        store.toggleTurnSignal('right');
        break;
      case 'KeyH':
        store.toggleTurnSignal('hazard');
        break;
      case 'Space':
        store.toggleHandbrake();
        break;
      case 'Digit1':
        store.setGear('P');
        break;
      case 'Digit2':
        store.setGear('R');
        break;
      case 'Digit3':
        store.setGear('N');
        break;
      case 'Digit4':
        store.setGear('D');
        break;
      case 'KeyR':
        store.triggerReset();
        break;
      case 'KeyF':
        store.shiftGear(1);
        break;
      case 'KeyV':
        store.shiftGear(-1);
        break;
      default:
        break;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
  };

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private readGamepad(): {
    steer: number;
    throttle: number;
    brake: number;
  } | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      // Standard mapping: axis 0 is left stick X / steering wheel (-1 left .. +1 right)
      const rawAxis = pad.axes[0] ?? 0;
      const deadzone = 0.08;
      const steer =
        Math.abs(rawAxis) < deadzone ? 0 : -Math.max(-1, Math.min(1, rawAxis));

      // RT (button 7) = throttle, LT (button 6) = brake
      const throttle = pad.buttons[7]?.value ?? 0;
      const brake = pad.buttons[6]?.value ?? 0;
      return { steer, throttle, brake };
    }
    return null;
  }

  sample(dt: number, speedKmh: number): ControlInput {
    const store = useSimStore.getState();
    const vp = store.virtualPedals;

    const up =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || vp.throttle;
    const down =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || vp.brake;
    const left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || vp.steerLeft;
    const right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || vp.steerRight;

    let targetThrottle = up ? 1 : 0;
    let targetBrake = down ? 1 : 0;
    let targetSteer = (left ? 1 : 0) - (right ? 1 : 0);

    const gamepad = this.readGamepad();
    if (gamepad) {
      if (Math.abs(gamepad.steer) > 0.01) targetSteer = gamepad.steer;
      if (gamepad.throttle > 0.02) targetThrottle = gamepad.throttle;
      if (gamepad.brake > 0.02) targetBrake = gamepad.brake;
    }

    // Smooth steering speed: crisp response at low speeds (sa hình parking),
    // gentler turn-in at higher speeds
    const steerRate = targetSteer === 0 ? 4.8 : Math.max(2.3, 3.6 - speedKmh * 0.025);
    this.currentSteer = moveToward(this.currentSteer, targetSteer, steerRate * dt);

    const pedalRate = 6.5;
    this.currentThrottle = moveToward(
      this.currentThrottle,
      targetThrottle,
      pedalRate * dt,
    );
    this.currentBrake = moveToward(
      this.currentBrake,
      targetBrake,
      pedalRate * 1.4 * dt,
    );

    return {
      throttle: this.currentThrottle,
      brake: this.currentBrake,
      steer: this.currentSteer,
      handbrake: store.handbrake,
    };
  }
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

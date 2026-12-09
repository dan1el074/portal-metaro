import * as T from 'three';
import { DockScene } from './mini-dock.scene';
import { batchDockScenery } from './mini-dock.rendering';

/** Real scene graph and transforms, with a deterministic clock and no GPU. */
function fixture() {
  const dock = Object.create(DockScene.prototype) as DockScene;
  const scene = new T.Scene(), ramp = new T.Group(), lip = new T.Group();
  const truck = new T.Group(), chock = new T.Group(), forklift = new T.Group(), cargo = new T.Group();
  const pallets = [new T.Group(), new T.Group(), new T.Group()];
  const trafficLights = new Map(['red', 'amber', 'green'].map(color => [color, new T.MeshStandardMaterial()]));
  const samples: { ramp: number; lip: number; chocked: boolean; red: number; truck: number }[] = [];
  const fields = {
    scene, ramp, lip, truck, chock, forklift, cargo, pallets, trafficLights,
    truckWheels: [], rearDoors: [], forkliftWheels: [], trailerSkin: [], textures: [], disposed: false,
    graphics: { quality: 'balanced', shadows: true },
    paused: false, contextLost: false, dirty: true, lastTime: 0, elapsed: 0,
    beacon: { material: { emissiveIntensity: .5 } },
    controls: { update: () => false }, renderer: { render: jasmine.createSpy('render') },
    colors: { yellow: 0xfbc400, metal: 0x59646a, wood: 0xb28a58, floor: 0xb1b1a7 },
    label: () => {}, checkerPlate: () => new T.Texture(), yardTexture: () => new T.Texture(), officeTexture: () => new T.Texture(), rampTexture: () => new T.Texture(),
    animate: async (_duration: number, update: (t: number) => void) => {
      if (Reflect.get(dock, 'disposed')) return;
      for (const t of [0, .5, 1]) {
        update(t);
        samples.push({ ramp: ramp.rotation.x, lip: lip.rotation.x, chocked: chock.visible,
          red: trafficLights.get('red')!.emissiveIntensity, truck: truck.position.z });
      }
    },
  };
  Object.assign(dock as object, fields);
  forklift.add(cargo); cargo.position.set(0, .15, 1.25);
  scene.add(forklift, truck, ramp, chock);
  Reflect.get(dock, 'buildLeveler').call(dock);
  Reflect.get(dock, 'buildWheelChock').call(dock);
  dock.reset();
  return { dock, scene, ramp, lip, truck, chock, pallets, trafficLights, samples };
}

describe('Mini Doca choreography', () => {
  it('avoids redrawing an idle scene and redraws after resetting its state', () => {
    const f = fixture();
    const render = Reflect.get(f.dock, 'renderer').render;
    const frame = (time: number) => Reflect.get(f.dock, 'renderFrame').call(f.dock, time);
    frame(100); frame(120); frame(140);
    expect(render).toHaveBeenCalledTimes(1);
    f.dock.prepareStage(0); frame(160);
    expect(render).toHaveBeenCalledTimes(2);
    // OrbitControls may consume a zoom change inside its DOM event handler.
    Reflect.get(f.dock, 'invalidate').call(f.dock); frame(180);
    expect(render).toHaveBeenCalledTimes(3);
  });

  it('switches quality and shadows during loading without resetting cargo or dock state', () => {
    const f = fixture(); f.dock.prepareStage(2);
    const material = new T.MeshStandardMaterial();
    Reflect.set(f.dock, 'trailerSkin', [material]);
    const sun = new T.DirectionalLight();
    const renderer = { setPixelRatio: jasmine.createSpy('setPixelRatio'), shadowMap: { enabled: true, needsUpdate: false } };
    Reflect.set(f.dock, 'sun', sun); Reflect.set(f.dock, 'renderer', renderer);
    f.dock.setGraphics({ quality: 'low', shadows: false });
    expect(renderer.setPixelRatio).toHaveBeenCalledWith(Math.min(window.devicePixelRatio || 1, 1));
    expect(renderer.shadowMap.enabled).toBeFalse();
    expect(material.visible).toBeFalse();
    expect(f.truck.position.z).toBe(0);
    expect(f.chock.visible).toBeTrue();
    expect(f.lip.rotation.x).toBe(0);
    f.dock.setGraphics({ quality: 'high', shadows: true });
    expect(renderer.shadowMap.enabled).toBeTrue();
    expect(sun.shadow.mapSize.x).toBe(2048);
    expect(material.visible).toBeTrue();
    expect(material.transparent).toBeTrue();
    expect(material.opacity).toBe(.12);
    f.dock.prepareStage(1);
    expect(material.visible).toBeTrue();
    expect(material.transparent).toBeFalse();
  });

  it('renders every browser frame in all quality modes while preserving animation timing', () => {
    for (const quality of ['low', 'balanced', 'high']) {
      const f = fixture();
      Reflect.set(f.dock, 'graphics', { quality, shadows: false });
      const update = jasmine.createSpy('update'), resolve = jasmine.createSpy('resolve');
      Reflect.set(f.dock, 'tween', { elapsed: 0, duration: 1, update, resolve });
      for (let time = 1000; time <= 1500; time += 5) Reflect.get(f.dock, 'renderFrame').call(f.dock, time);
      expect(Reflect.get(f.dock, 'renderer').render.calls.count()).toBe(101);
      expect(update.calls.mostRecent().args[0]).toBeCloseTo(.5);
      expect(resolve).not.toHaveBeenCalled();
    }
  });

  it('batches the actual scenery while preserving movable groups and traffic signals', () => {
    const f = fixture();
    Reflect.set(f.dock, 'logo', () => {});
    Reflect.set(f.dock, 'colors', { blue: 0x184584, navy: 0x243e57, metal: 0x59646a, floor: 0xb1b1a7, yellow: 0xfbc400, dark: 0x15191c, wood: 0xb28a58 });
    Reflect.get(f.dock, 'buildWarehouse').call(f.dock);
    const count = () => { let total = 0; f.scene.traverse(object => { if (object instanceof T.Mesh) total++; }); return total; };
    const before = count();
    const sceneBounds = new T.Box3().setFromObject(f.scene);
    const rampBounds = new T.Box3().setFromObject(f.ramp);
    batchDockScenery(f.scene, new Set([f.ramp, f.truck, f.chock, ...f.pallets]), new Set(Reflect.get(f.dock, 'trafficLights').values()));
    expect(count()).toBeLessThan(before / 3);
    const batchedBounds = new T.Box3().setFromObject(f.scene);
    expect(batchedBounds.min.distanceTo(sceneBounds.min)).toBeLessThan(.0001);
    expect(batchedBounds.max.distanceTo(sceneBounds.max)).toBeLessThan(.0001);
    expect(new T.Box3().setFromObject(f.ramp).equals(rampBounds)).toBeTrue();
    f.dock.prepareStage(1);
    expect(f.trafficLights.get('red')!.emissiveIntensity).toBe(2);
    expect(f.chock.visible).toBeTrue();
  });

  it('waits for the logo and shader compilation before the first render and animation loop', async () => {
    const f = fixture();
    let resolveLogo!: () => void, resolveShaders!: () => void;
    const logo = new Promise<void>(resolve => resolveLogo = resolve);
    const shaders = new Promise<void>(resolve => resolveShaders = resolve);
    const renderer = {
      compileAsync: jasmine.createSpy('compileAsync').and.returnValue(shaders),
      render: jasmine.createSpy('render'), setAnimationLoop: jasmine.createSpy('setAnimationLoop'),
    };
    Reflect.set(f.dock, 'logoReady', logo);
    Reflect.set(f.dock, 'renderer', renderer);
    Reflect.set(f.dock, 'resize', () => {});
    const ready = f.dock.prepare();
    expect(renderer.compileAsync).not.toHaveBeenCalled();
    resolveLogo(); await Promise.resolve();
    expect(renderer.compileAsync).toHaveBeenCalledTimes(1);
    expect(renderer.render).not.toHaveBeenCalled();
    expect(renderer.setAnimationLoop).not.toHaveBeenCalled();
    resolveShaders(); await ready;
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(renderer.setAnimationLoop).toHaveBeenCalledTimes(1);
  });

  it('does not render or start animation when closed during shader compilation', async () => {
    const f = fixture();
    let resolveShaders!: () => void;
    const renderer = {
      compileAsync: () => new Promise<void>(resolve => resolveShaders = resolve),
      render: jasmine.createSpy('render'), setAnimationLoop: jasmine.createSpy('setAnimationLoop'),
    };
    Reflect.set(f.dock, 'renderer', renderer);
    Reflect.set(f.dock, 'resize', () => {});
    const ready = f.dock.prepare();
    await Promise.resolve();
    Reflect.set(f.dock, 'disposed', true);
    resolveShaders(); await ready;
    expect(renderer.render).not.toHaveBeenCalled();
    expect(renderer.setAnimationLoop).not.toHaveBeenCalled();
  });

  it('docks in the middle and applies the chock before turning the light red', async () => {
    const f = fixture();
    expect(f.truck.position.z).toBe(5.5);
    expect(f.chock.visible).toBeFalse();
    expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(2);
    await f.dock.perform(0, () => {});
    expect(f.truck.position.x).toBe(0);
    expect(f.truck.position.z).toBe(0);
    expect(f.chock.visible).toBeTrue();
    expect(f.trafficLights.get('red')!.emissiveIntensity).toBe(2);
    expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(0);
    const bounds = new T.Box3().setFromObject(f.chock);
    expect(bounds.min.x).toBeLessThan(1.46);
    expect(bounds.max.x).toBeGreaterThan(1.46);
    expect(bounds.min.z).toBeCloseTo(3.36);
  });

  it('raises a square rigid deck and unfolds its lip during descent', async () => {
    const f = fixture(); f.dock.prepareStage(1);
    const deck = f.ramp.children.find(child => child instanceof T.Mesh) as T.Mesh<T.BoxGeometry>;
    expect(deck.geometry.parameters.width).toBe(deck.geometry.parameters.depth);
    await f.dock.perform(1, () => {});
    expect(f.samples.some(s => s.ramp < -.1 && s.lip === Math.PI / 2)).toBeTrue();
    expect(f.samples.some(s => s.ramp < 0 && s.lip > 0 && s.lip < Math.PI / 2)).toBeTrue();
    expect(f.ramp.rotation.x).toBe(0);
    expect(f.lip.rotation.x).toBe(0);
    const end = f.lip.localToWorld(new T.Vector3(0, 0, .62));
    expect(end.z).toBeCloseTo(.92);
    expect(end.y).toBeCloseTo(1.17);
    expect(f.chock.visible).toBeTrue();
  });

  it('slides the chock into the stationary tyre and withdraws it before departure', async () => {
    const f = fixture();
    const animate = Reflect.get(f.dock, 'animate');
    const positions: number[] = [];
    Reflect.set(f.dock, 'animate', async (duration: number, update: (t: number) => void, easing?: (t: number) => number) => {
      await animate(duration, (t: number) => {
        update(t);
        if (duration === .65) {
          positions.push(f.chock.position.x);
          expect(f.chock.visible).toBeTrue();
          expect(f.truck.position.z).toBe(0);
          expect(f.trafficLights.get(positions.length <= 3 ? 'amber' : 'red')!.emissiveIntensity).toBe(2);
        }
      }, easing);
    });
    await f.dock.perform(0, () => {});
    expect(positions).toEqual([2.56, 2.11, 1.66]);
    expect(f.chock.visible).toBeTrue();
    await f.dock.perform(3, () => {});
    expect(positions.slice(3)).toEqual([1.66, 2.11, 2.56]);
    expect(f.chock.visible).toBeFalse();
    f.dock.prepareStage(1);
    expect(f.chock.position.x).toBe(1.66);
    expect(f.chock.visible).toBeTrue();
  });

  it('keeps the middle pallet outside the moving leveler throughout its operation', async () => {
    const f = fixture();
    f.pallets[1] = Reflect.get(f.dock, 'buildPallet').call(f.dock, 1);
    f.dock.prepareStage(1);
    const palletBounds = new T.Box3().setFromObject(f.pallets[1]);
    Reflect.set(f.dock, 'animate', async (_duration: number, update: (t: number) => void) => {
      for (let step = 0; step <= 20; step++) {
        update(step / 20);
        expect(new T.Box3().setFromObject(f.ramp).intersectsBox(palletBounds)).toBeFalse();
      }
    });
    await f.dock.perform(1, () => {});
  });

  it('keeps the truck docked after loading and only folds the leveler when dispatched', async () => {
    const f = fixture(); f.dock.prepareStage(2);
    const counts: number[] = [];
    await f.dock.perform(2, count => {
      counts.push(count);
      if (count === 1) {
        expect(f.pallets[1].parent).toBe(f.truck);
        expect(f.pallets[0].parent).toBe(f.scene);
        expect(f.pallets[2].parent).toBe(f.scene);
      }
      expect(f.chock.visible).toBeTrue();
      expect(f.trafficLights.get('red')!.emissiveIntensity).toBe(2);
      expect(f.truck.position.z).toBe(0);
      expect(f.lip.rotation.x).toBe(0);
    });
    expect(counts).toEqual([1, 2, 3]);
    f.pallets.forEach(pallet => expect(pallet.parent).toBe(f.truck));
    expect(f.truck.position.z).toBe(0);
    expect(f.truck.visible).toBeTrue();
    expect(f.chock.visible).toBeTrue();
    expect(f.lip.rotation.x).toBe(0);
    expect(Reflect.get(f.dock, 'forklift').position.z).toBeLessThan(-3);
    await f.dock.perform(3, () => fail('dispatch must not reload cargo'));
    expect(f.truck.position.z).toBe(32);
    expect(f.truck.visible).toBeFalse();
    expect(f.chock.visible).toBeFalse();
    expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(2);
    expect(f.lip.rotation.x).toBe(Math.PI / 2);
    expect(f.samples.filter(s => s.truck > 0).every(s => !s.chocked && s.lip === Math.PI / 2)).toBeTrue();
    f.dock.prepareStage(1);
    expect(f.truck.visible).toBeTrue();
    f.pallets.forEach(pallet => expect(pallet.parent).toBe(f.scene));
    expect(f.chock.visible).toBeTrue();
    f.dock.prepareStage(0);
    expect(f.truck.position.z).toBe(5.5);
    expect(f.chock.visible).toBeFalse();
  });

  it('stops a loading operation cancelled during movement without transferring cargo', async () => {
    const f = fixture(); f.dock.prepareStage(2);
    Reflect.set(f.dock, 'animate', async () => { Reflect.set(f.dock, 'disposed', true); });
    const loaded = jasmine.createSpy('loaded');
    await f.dock.perform(2, loaded);
    expect(loaded).not.toHaveBeenCalled();
    f.pallets.forEach(pallet => expect(pallet.parent).toBe(f.scene));
  });

  it('restores the loaded truck and cleared forklift when returning to the dispatch step', async () => {
    const f = fixture(); f.dock.prepareStage(2);
    await f.dock.perform(2, () => {});
    const positions = f.pallets.map(pallet => pallet.position.clone());
    const forkliftPosition = Reflect.get(f.dock, 'forklift').position.clone() as T.Vector3;
    f.dock.prepareStage(0); f.dock.prepareStage(3);
    f.pallets.forEach((pallet, index) => {
      expect(pallet.parent).toBe(f.truck);
      expect(pallet.position.distanceTo(positions[index])).toBeLessThan(.0001);
    });
    expect(Reflect.get(f.dock, 'forklift').position.distanceTo(forkliftPosition)).toBeLessThan(.0001);
    expect(f.truck.position.z).toBe(0);
    expect(f.chock.visible).toBeTrue();
    expect(f.lip.rotation.x).toBe(0);
  });

  it('closes articulated doors only after clearing the dock, accelerates away and hides the truck', async () => {
    const f = fixture();
    Reflect.get(f.dock, 'buildTruck').call(f.dock);
    f.dock.prepareStage(2);
    const doors = Reflect.get(f.dock, 'rearDoors') as { hinge: T.Group; panels: T.Object3D[]; side: number }[];
    expect(doors.every(door => door.hinge.parent === null && door.panels.every(panel => panel.parent === f.truck))).toBeTrue();
    const closingPositions: number[] = [], departurePositions: number[] = [];
    Reflect.set(f.dock, 'animate', async (duration: number, update: (t: number) => void, easing?: (t: number) => number) => {
      for (const t of [0, .25, .5, .75, 1]) {
        update(easing ? easing(t) : t);
        if ([1.4, .4, 1.3].includes(duration)) {
          expect(f.trafficLights.get('amber')!.emissiveIntensity).toBe(2);
          expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(0);
        }
        if (duration === 3.5) {
          const clearedOffice = f.truck.position.z + .9 >= 7.705;
          expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(clearedOffice ? 2 : 0);
          expect(f.trafficLights.get('amber')!.emissiveIntensity).toBe(clearedOffice ? 0 : 2);
        }
        const angle = Math.abs(doors[0].hinge.rotation.y);
        if (angle > .001 && angle < Math.PI * 1.5 - .001) {
          closingPositions.push(f.truck.position.z);
          expect(doors.every(door => door.panels.every(panel => panel.parent === door.hinge))).toBeTrue();
          for (const door of doors) {
            const center = f.truck.worldToLocal(door.panels[0].getWorldPosition(new T.Vector3()));
            expect(Math.abs(center.x) >= 1.5 || center.z <= .9001).toBeTrue();
          }
        }
        if (duration === 3.5 && angle === 0) departurePositions.push(f.truck.position.z);
      }
    });
    await f.dock.perform(2, () => {});
    expect(closingPositions.length).toBe(0);
    expect(f.truck.position.z).toBe(0);
    await f.dock.perform(3, () => fail('dispatch must not reload cargo'));
    expect(closingPositions.length).toBeGreaterThan(0);
    expect(closingPositions.every(z => z === 2.5)).toBeTrue();
    expect(doors.every(door => door.hinge.rotation.y === 0)).toBeTrue();
    expect(doors.every(door => door.hinge.parent === null && door.panels.every(panel => panel.parent === f.truck))).toBeTrue();
    expect(departurePositions.length).toBe(5);
    for (let i = 2; i < departurePositions.length; i++) {
      expect(departurePositions[i] - departurePositions[i - 1]).toBeGreaterThan(departurePositions[i - 1] - departurePositions[i - 2]);
    }
    expect(f.truck.visible).toBeFalse();
    expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(2);
    expect(f.trafficLights.get('amber')!.emissiveIntensity).toBe(0);
    f.dock.reset();
    expect(f.truck.visible).toBeTrue();
    expect(doors.every(door => Math.abs(door.hinge.rotation.y) === Math.PI * 1.5)).toBeTrue();
    expect(doors.every(door => door.panels.every(panel => panel.parent === f.truck))).toBeTrue();
  });
});

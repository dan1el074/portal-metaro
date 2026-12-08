import * as T from 'three';
import { DockScene } from './mini-dock.scene';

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
    truckWheels: [], forkliftWheels: [], trailerSkin: [], textures: [], disposed: false,
    colors: { yellow: 0xfbc400, metal: 0x59646a },
    label: () => {}, checkerPlate: () => new T.Texture(),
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

  it('keeps the truck locked during all transfers and folds the lip before departure', async () => {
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
    expect(f.truck.position.z).toBe(32);
    expect(f.chock.visible).toBeFalse();
    expect(f.trafficLights.get('green')!.emissiveIntensity).toBe(2);
    expect(f.lip.rotation.x).toBe(Math.PI / 2);
    expect(f.samples.filter(s => s.truck > 0).every(s => !s.chocked && s.lip === Math.PI / 2)).toBeTrue();
    f.dock.prepareStage(1);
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
});

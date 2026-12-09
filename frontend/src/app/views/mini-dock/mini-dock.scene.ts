import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batchDockScenery, DOCK_QUALITY, DockGraphicsSettings } from './mini-dock.rendering';

type Tween = { elapsed: number; duration: number; update: (t: number) => void; resolve: () => void; easing?: (t: number) => number };
type SignalColor = 'red' | 'amber' | 'green';
type TruckDoor = { hinge: T.Group; panels: T.Object3D[]; side: number };
const PALLET_LOADING_ORDER = [1, 0, 2] as const;
// Outer wall faces and front pillars define the concrete perimeter.
const DOCK_FLOOR = { sideMargin: .09, backZ: -8.09, frontZ: .24, recessBackZ: -3, recessHalfWidth: 1.7 } as const;
const DOCK_PILLAR_WIDTH = .32;
const OFFICE = { backZ: .205, depth: 7.5 } as const;

/** Dimensions are in miniature metres; the middle loading bay is centred at x = 0. */
export class DockScene {
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(38, 1, .1, 160);
  private readonly renderer: T.WebGLRenderer;
  private readonly controls!: OrbitControls;
  private readonly observer!: ResizeObserver;
  private readonly sun!: T.DirectionalLight;
  private readonly ramp = new T.Group();
  private readonly lip = new T.Group();
  private readonly truck = new T.Group();
  private readonly chock = new T.Group();
  private readonly forklift = new T.Group();
  private readonly cargo = new T.Group();
  private readonly pallets: T.Group[] = [];
  private readonly truckWheels: T.Group[] = [];
  private readonly rearDoors: TruckDoor[] = [];
  private readonly forkliftWheels: T.Group[] = [];
  private readonly trafficLights = new Map<SignalColor, T.MeshStandardMaterial>();
  private readonly trailerSkin: T.MeshStandardMaterial[] = [];
  private readonly beacon!: T.Mesh<T.BoxGeometry, T.MeshStandardMaterial>;
  private readonly textures: T.Texture[] = [];
  private logoReady: Promise<void> = Promise.resolve();
  private readonly raycaster = new T.Raycaster();
  private tween?: Tween;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private dirty = true;
  private trailerCutaway = false;
  private contextLost = false;
  private paused = document.hidden;
  private pointerStart = new T.Vector2();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly colors = { blue: 0x184584, navy: 0x243e57, metal: 0x59646a, floor: 0xb1b1a7, yellow: 0xfbc400, dark: 0x15191c, wood: 0xb28a58 };

  constructor(private readonly host: HTMLElement, private readonly onPick: (target: string) => void, private readonly onError: () => void = () => {}, private graphics: DockGraphicsSettings = { quality: 'balanced', shadows: true }) {
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    try {
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.renderer.toneMapping = T.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      host.appendChild(this.renderer.domElement);
      this.scene.background = new T.Color(0xc5d4df);
      this.scene.fog = new T.Fog(0xc5d4df, 65, 145);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.enablePan = false;
      this.controls.minDistance = 14;
      this.controls.maxDistance = 65;
      this.controls.minPolarAngle = .2;
      this.controls.maxPolarAngle = Math.PI / 2.12;
      this.controls.addEventListener('change', this.onControlsChange);
      this.resetCamera();
      this.scene.add(new T.HemisphereLight(0xe6f1ff, 0x8f8872, 2.8));
      const sun = new T.DirectionalLight(0xfff2de, 3.5);
      this.sun = sun;
      sun.position.set(-14, 24, 18);
      sun.castShadow = true;
      Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 24, bottom: -24, far: 85 });
      sun.shadow.normalBias = .035;
      this.scene.add(sun);
      this.setGraphics(graphics);
      const fill = new T.DirectionalLight(0xb1d3f3, 1.1);
      fill.position.set(18, 10, -8);
      this.scene.add(fill);
      this.buildWarehouse();
      this.buildLeveler();
      this.buildTruck();
      this.buildWheelChock();
      this.buildForklift();
      this.beacon = this.box(this.forklift, .17, .19, .17, 0xffb632, 0, 2.43, -.15);
      this.beacon.material.emissive.setHex(0xff9900);
      this.forklift.add(this.cargo);
      this.cargo.position.set(0, .15, 1.25);
      this.scene.add(this.ramp, this.truck, this.forklift, this.chock);
      for (let i = 0; i < 3; i++) this.pallets.push(this.buildPallet(i));
      this.reset();
      batchDockScenery(this.scene, new Set([this.ramp, this.truck, this.forklift, this.chock, ...this.pallets]), new Set(this.trafficLights.values()));
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(host);
      host.addEventListener('pointerdown', this.pointerDown);
      host.addEventListener('pointerup', this.pointerUp);
      this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.resize();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  setGraphics(settings: DockGraphicsSettings): void {
    if (this.disposed) return;
    this.graphics = { ...settings };
    const profile = DOCK_QUALITY[settings.quality];
    const shadowsChanged = this.renderer.shadowMap.enabled !== settings.shadows;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));
    this.renderer.shadowMap.enabled = settings.shadows;
    this.renderer.shadowMap.needsUpdate = true;
    if (!settings.shadows || this.sun.shadow.mapSize.x !== profile.shadowSize) {
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
      this.sun.shadow.mapPass?.dispose(); this.sun.shadow.mapPass = null;
      this.sun.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    }
    if (shadowsChanged) this.scene.traverse(object => {
      if (object instanceof T.Mesh) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material: T.Material) => material.needsUpdate = true);
      }
    });
    this.setTrailerCutaway(this.trailerCutaway);
    this.dirty = true;
  }

  private box(parent: T.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number, radius = 0): T.Mesh<T.BoxGeometry, T.MeshStandardMaterial> {
    const geometry = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d);
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: .7, metalness: color === this.colors.metal ? .65 : .08 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private label(parent: T.Object3D, text: string, x: number, y: number, z: number, width: number, height: number, bg = '#233c56'): void {
    const canvas = document.createElement('canvas');
    canvas.width = 768; canvas.height = 192;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 768, 192);
    ctx.fillStyle = bg === '#ded7c7' || bg === '#fbc400' ? '#182432' : '#f0f6f8';
    ctx.font = 'bold 80px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 384, 100);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    this.textures.push(texture);
    const sign = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide }));
    sign.position.set(x, y, z); parent.add(sign);
  }

  private logo(parent: T.Object3D): void {
    let texture!: T.Texture;
    this.logoReady = new Promise<void>((resolve, reject) => {
      texture = new T.TextureLoader().load('./assets/images/brand/logo-metaro-s.png', loaded => {
        if (this.disposed) loaded.dispose();
        resolve();
      }, undefined, reject);
    });
    texture.colorSpace = T.SRGBColorSpace;
    this.textures.push(texture);
    // Original PNG proportions; centred inside the upper-right facade panel.
    const logo = new T.Mesh(new T.PlaneGeometry(2.9, 2.9 * 89 / 586), new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    logo.position.set(1.7, 7.9, 7.56);
    parent.add(logo);
  }

  /** Compile shaders and draw the shadow maps behind the loading screen. */
  async prepare(): Promise<void> {
    await this.logoReady;
    if (this.disposed) return;
    this.resize();
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    if (this.disposed) return;
    this.renderer.setAnimationLoop(this.frame);
  }

  private yardTexture(): T.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#bab8ab'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Match the yard's world-space extents: x [-18.9, 11.9], z [-11.9, 15.9].
    const paint = (x: number, z: number, width: number, length: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect((x - width / 2 + 18.9) / 30.8 * canvas.width,
        (z - length / 2 + 11.9) / 27.8 * canvas.height,
        width / 30.8 * canvas.width, length / 27.8 * canvas.height);
    };
    for (const x of [-2.04, 2.04]) paint(x, 6.4, .075, 12.5, '#f0cb50');
    for (let z = 2; z < 13; z += 1.3) paint(8.8, z, .075, .65, '#ece7d7');
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(texture);
    return texture;
  }

  private officeTexture(): T.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d5d3c8'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#b1b3ad';
    const verticalWidth = .022 / 6.8 * canvas.width;
    ctx.fillRect((canvas.width - verticalWidth) / 2, 0, verticalWidth, canvas.height);
    const horizontalHeight = .022 / 8.6 * canvas.height;
    for (const y of [1.2, 2.4, 3.6, 4.8, 6, 7.2]) {
      ctx.fillRect(0, (1 - y / 8.6) * canvas.height - horizontalHeight / 2, canvas.width, horizontalHeight);
    }
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(texture);
    return texture;
  }

  private buildWarehouse(): void {
    const c = this.colors;
    this.box(this.scene, 31, .45, 28, 0x8d979c, -3.5, -.32, 2);
    const yard = this.box(this.scene, 30.8, .12, 27.8, 0xffffff, -3.5, -.04, 2);
    yard.material.map = this.yardTexture();
    // Only the upper face uses the painted UVs; slab edges sample bare concrete.
    const yardUvs = yard.geometry.getAttribute('uv');
    const yardNormals = yard.geometry.getAttribute('normal');
    for (let index = 0; index < yardUvs.count; index++) {
      if (yardNormals.getY(index) < .5) yardUvs.setXY(index, .01, .01);
    }
    yardUvs.needsUpdate = true;
    // The office begins at the dock facade (z = 0) and projects into the yard.
    const office = new T.Group();
    office.position.x = -10.5;
    // Its rear face meets the corrugated facade's outer surface, without overlap.
    office.position.z = OFFICE.backZ;
    office.scale.set(1, .9, 1);
    this.scene.add(office);
    const officeBody = this.box(office, 6.8, 8.6, OFFICE.depth, 0xffffff, 0, 4.3, OFFICE.depth / 2);
    officeBody.material.map = this.officeTexture();
    // All four walls share painted panel joints; top and bottom stay unmarked.
    const officeUvs = officeBody.geometry.getAttribute('uv');
    const officeNormals = officeBody.geometry.getAttribute('normal');
    for (let index = 0; index < officeUvs.count; index++) {
      if (Math.abs(officeNormals.getY(index)) > .5) officeUvs.setXY(index, .01, .01);
    }
    officeUvs.needsUpdate = true;
    this.box(office, 7.1, .85, .8, c.blue, 0, 4.2, 7.85);
    for (let x = -3.5; x < 3.5; x += .13) this.box(office, .025, .82, .025, 0x102f64, x, 4.2, 8.27);
    this.box(office, 2, 2.6, .1, 0xf1f0e8, -1.1, 1.3, 7.58);
    this.box(office, 1.65, 2.3, .12, 0x566872, -1.1, 1.18, 7.65);
    this.box(office, .06, 2.3, .04, 0xd5dddf, -1.1, 1.18, 7.73);
    this.box(office, 2.3, .23, .52, 0xf2eee2, -1.1, 2.8, 7.7);
    this.box(office, 6.6, .18, 7.2, 0xa4a8a2, 0, 8.65, 3.75);
    this.logo(office);
    const rampLength = 11;
    const officeLeftX = office.position.x - 3.4 * office.scale.x;
    const officeRightX = office.position.x + 3.4 * office.scale.x;
    const officeFrontZ = office.position.z + OFFICE.depth * office.scale.z;
    const wallLeftX = officeLeftX;
    const wallRightX = officeRightX;
    const gateLeftX = wallRightX - 3.28;
    const frontWallWidth = gateLeftX - wallLeftX;
    // Both courtyard walls end against the office's front corners.
    const sideWallLength = rampLength - officeFrontZ;
    const sideWallCenterZ = (rampLength + officeFrontZ) / 2;
    for (const wallX of [wallLeftX, wallRightX]) {
      this.box(this.scene, .22, 1.05, sideWallLength, 0xb6b5a8, wallX, .525, sideWallCenterZ);
      this.box(this.scene, .3, .1, sideWallLength, 0xd3d0c0, wallX, 1.1, sideWallCenterZ);
      for (let z = officeFrontZ; z < rampLength; z += .2) this.box(this.scene, .025, .58, .025, 0x59666a, wallX, 1.45, z);
      this.box(this.scene, .035, .035, sideWallLength, 0x59666a, wallX, 1.72, sideWallCenterZ);
    }
    // Solid frontage on the left, with the vehicle gate on the right.
    this.box(this.scene, frontWallWidth, 1.05, .22, 0xb6b5a8, (wallLeftX + gateLeftX) / 2, .525, rampLength);
    this.box(this.scene, frontWallWidth, .1, .3, 0xd3d0c0, (wallLeftX + gateLeftX) / 2, 1.1, rampLength);
    for (const x of [wallLeftX, gateLeftX, wallRightX]) this.box(this.scene, .26, 1.7, .28, 0xcbc9bc, x, .85, rampLength);
    for (let x = wallLeftX + .15; x < gateLeftX - .15; x += .19) this.box(this.scene, .025, .58, .025, 0x59666a, x, 1.45, rampLength);
    this.box(this.scene, frontWallWidth, .035, .035, 0x59666a, (wallLeftX + gateLeftX) / 2, 1.72, rampLength);
    // Full-height bars share one origin and spacing, avoiding a staggered seam.
    const gate = new T.Group();
    gate.position.set((gateLeftX + wallRightX) / 2, 0, rampLength);
    this.scene.add(gate);
    const gateWidth = wallRightX - gateLeftX - .3;
    const gateIntervals = Math.ceil(gateWidth / .19);
    for (let index = 0; index <= gateIntervals; index++) {
      const x = -gateWidth / 2 + index * gateWidth / gateIntervals;
      this.box(gate, .025, 1.66, .025, 0x59666a, x, .89, 0);
    }
    for (const y of [.06, 1.72]) this.box(gate, gateWidth, .035, .035, 0x59666a, 0, y, 0);
    // Three bays, with the first two doors already open.
    const facadeLeftX = Math.min(-7, officeLeftX);
    const facadeRightX = 7;
    const firstBayX = -4.6;
    const firstPillarX = firstBayX - 2.2;
    const wallEndX = firstPillarX - .16;
    // Reach the outer wall faces, retaining the recess for the moving leveler.
    const floorLeftX = facadeLeftX - DOCK_FLOOR.sideMargin;
    const floorRightX = facadeRightX + DOCK_FLOOR.sideMargin;
    const floorDepth = DOCK_FLOOR.frontZ - DOCK_FLOOR.backZ;
    const floorCenterZ = (DOCK_FLOOR.frontZ + DOCK_FLOOR.backZ) / 2;
    const recessHalfWidth = DOCK_FLOOR.recessHalfWidth;
    this.box(this.scene, -recessHalfWidth - floorLeftX, 1.2, floorDepth, c.floor, (floorLeftX - recessHalfWidth) / 2, .6, floorCenterZ);
    this.box(this.scene, floorRightX - recessHalfWidth, 1.2, floorDepth, c.floor, (floorRightX + recessHalfWidth) / 2, .6, floorCenterZ);
    this.box(this.scene, recessHalfWidth * 2, 1.2, DOCK_FLOOR.recessBackZ - DOCK_FLOOR.backZ, c.floor, 0, .6, (DOCK_FLOOR.recessBackZ + DOCK_FLOOR.backZ) / 2);
    this.box(this.scene, 14, 6.7, .18, 0x9da8aa, 0, 4.55, -8);
    this.box(this.scene, -7 - facadeLeftX, .45, .18, 0xb4bdbe, (facadeLeftX - 7) / 2, 1.425, -8);
    // Roofless interior and shortened side wall expose the pallet animation.
    for (const sideX of [facadeLeftX, facadeRightX]) {
      const leftSide = sideX === facadeLeftX;
      this.box(this.scene, .18, 6.7, 2, 0xb4bdbe, sideX, 4.55, leftSide ? -1 : -7);
      this.box(this.scene, .18, .45, 6, 0xb4bdbe, sideX, 1.425, leftSide ? -5 : -3);
    }
    // Continue the front facade behind the office up to its outer edge.
    this.box(this.scene, wallEndX - facadeLeftX, 4, .3, 0xbcc5c5, (facadeLeftX + wallEndX) / 2, 3.2, 0);
    this.box(this.scene, facadeRightX - facadeLeftX, 2.55, .3, 0xbcc5c5, (facadeLeftX + facadeRightX) / 2, 6.475, 0);
    // Offset ridge: the apex sits directly above the first bay.
    const ridgeHeight = 9.1;
    const eaveHeight = 7.75;
    const roofSlope = (ridgeHeight - eaveHeight) / (facadeRightX - firstBayX);
    const roofHeight = (x: number): number => ridgeHeight - Math.abs(x - firstBayX) * roofSlope;
    const gableShape = new T.Shape();
    gableShape.moveTo(facadeLeftX, eaveHeight);
    gableShape.lineTo(facadeLeftX, roofHeight(facadeLeftX));
    gableShape.lineTo(firstBayX, ridgeHeight);
    gableShape.lineTo(facadeRightX, eaveHeight);
    gableShape.closePath();
    const gable = new T.Mesh(new T.ExtrudeGeometry(gableShape, { depth: .3, bevelEnabled: false }), new T.MeshStandardMaterial({ color: 0xbcc5c5, roughness: .8 }));
    gable.position.z = -.15; gable.castShadow = true; gable.receiveShadow = true;
    this.scene.add(gable);
    for (let x = facadeLeftX + .1; x <= facadeRightX - .1; x += .14) {
      const top = roofHeight(x);
      const bottom = x < wallEndX ? 1.2 : 5.2;
      this.box(this.scene, .025, top - bottom, .05, 0x9da9ae, x, (top + bottom) / 2, .18);
    }
    // Start on the slab instead of overlapping its front face below floor level.
    for (const x of [firstPillarX, -2.3, 2.3, 6.8]) this.box(this.scene, DOCK_PILLAR_WIDTH, 4.15, .48, 0xc3c6bd, x, 3.275, 0);
    this.buildDoor(firstBayX, false); this.buildDoor(0, false); this.buildDoor(4.6, true);
    // Drive-in slope at the first opening, raised docks at the other two.
    const slope = new T.Shape();
    slope.moveTo(DOCK_FLOOR.frontZ, 0); slope.lineTo(rampLength, 0); slope.lineTo(DOCK_FLOOR.frontZ, 1.2); slope.closePath();
    const rampWidth = -2.7 - officeRightX;
    const rampRun = rampLength - DOCK_FLOOR.frontZ;
    const driveIn = new T.Mesh(new T.ExtrudeGeometry(slope, { depth: rampWidth, bevelEnabled: false }), new T.MeshStandardMaterial({ color: 0xffffff, map: this.rampTexture(rampWidth, rampRun), roughness: .95 }));
    // Paint only the inclined surface; the left edge is the extrusion's far end.
    const rampPositions = driveIn.geometry.getAttribute('position');
    const rampNormals = driveIn.geometry.getAttribute('normal');
    const rampUvs = driveIn.geometry.getAttribute('uv');
    for (let i = 0; i < rampUvs.count; i++) {
      if (rampNormals.getY(i) > .5) {
        rampUvs.setXY(i, 1 - rampPositions.getZ(i) / rampWidth, (rampPositions.getX(i) - DOCK_FLOOR.frontZ) / rampRun);
      } else rampUvs.setXY(i, .99, .5);
    }
    driveIn.rotation.y = -Math.PI / 2; driveIn.position.set(-2.7, 0, 0); driveIn.receiveShadow = true;
    this.scene.add(driveIn);
    for (const x of [-1.9, 1.9]) this.box(this.scene, .35, .85, .3, c.dark, x, .8, .4, .04);
    for (let i = 0; i < 4; i++) this.box(this.scene, 1.1, .12, 1.2, c.wood, 3.9, 1.3 + i * .16, -7.1);
    for (const x of [-5.7, 5.7]) {
      for (const y of [1.7, 3, 4.3]) this.box(this.scene, 1.5, .1, 1.3, c.blue, x, y, -6.4);
      for (const dx of [-.7, .7]) this.box(this.scene, .07, 3.5, .07, c.metal, x + dx, 2.95, -6.4);
    }
  }

  private buildDoor(x: number, closed: boolean): void {
    for (const dx of [-1.95, 1.95]) this.box(this.scene, .22, 3.85, .46, 0x101214, x + dx, 3.1, .12);
    this.box(this.scene, 4.12, .28, .46, 0x101214, x, 5.03, .12);
    const gate = new T.Group();
    gate.position.set(x, closed ? 1.2 : 4.84, 0);
    for (let i = 0; i < 12; i++) this.box(gate, 3.65, .295, .13, i % 2 ? 0x626d74 : 0x727d82, 0, .15 + i * .3, .03);
    if (!closed) gate.scale.y = .045;
    this.scene.add(gate);
    if (x !== -4.6) this.buildTrafficLight(x + 2.13, x === 0);
  }

  private rampTexture(width: number, length: number): T.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#9fa39c'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const bandWidth = DOCK_PILLAR_WIDTH * 2 * 1.2;
    const bandPixels = bandWidth / width * canvas.width;
    const longitudinalScale = canvas.height / length;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, bandPixels, canvas.height); ctx.clip();
    ctx.fillStyle = '#f5f5f0';
    for (let offset = .6; offset < length; offset += .6) {
      ctx.fillRect(0, offset * longitudinalScale, bandPixels, .3 * longitudinalScale);
    }
    ctx.restore();
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(texture);
    return texture;
  }

  private buildTrafficLight(x: number, active: boolean): void {
    this.box(this.scene, .26, .86, .25, 0x15191b, x, 2.55, .43, .07);
    (['red', 'amber', 'green'] as const).forEach((color, index) => {
      const hex = [0xf2281c, 0xffad0c, 0x21d953][index];
      const material = new T.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0, roughness: .28 });
      const lens = new T.Mesh(new T.SphereGeometry(.076, 16, 10), material);
      lens.scale.z = .45; lens.position.set(x, 2.81 - index * .26, .58);
      this.scene.add(lens);
      this.box(this.scene, .19, .045, .18, 0x14191b, x, 2.91 - index * .26, .6);
      if (active) this.trafficLights.set(color, material);
      else { material.color.multiplyScalar(.2); if (color === 'red') material.emissiveIntensity = 1.5; }
    });
  }

  private setTrafficLight(selected: SignalColor): void {
    this.dirty = true;
    const colors = { red: 0xf2281c, amber: 0xffad0c, green: 0x21d953 };
    this.trafficLights.forEach((material, color) => {
      material.color.setHex(colors[color]).multiplyScalar(color === selected ? 1 : .15);
      material.emissiveIntensity = color === selected ? 2 : 0;
    });
  }

  private checkerPlate(): T.CanvasTexture {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#eebd00'; ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 16) for (let y = 0; y < 128; y += 16) {
      ctx.save(); ctx.translate(x + 8, y + 8); ctx.rotate((x + y) % 32 ? -Math.PI / 4 : Math.PI / 4);
      ctx.fillStyle = '#ffe059'; ctx.fillRect(-5, -1, 10, 2);
      ctx.fillStyle = '#b58b00'; ctx.fillRect(-5, 1, 10, 1); ctx.restore();
    }
    const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping; texture.repeat.set(3, 3);
    this.textures.push(texture); return texture;
  }

  private buildLeveler(): void {
    const c = this.colors;
    // Fit the support into the floor recess, flush with its sides and front.
    this.box(this.scene, DOCK_FLOOR.recessHalfWidth * 2, .61, DOCK_FLOOR.frontZ - DOCK_FLOOR.recessBackZ, c.floor, 0, .305, (DOCK_FLOOR.frontZ + DOCK_FLOOR.recessBackZ) / 2);
    this.box(this.scene, 3.55, .12, 3.45, 0x252b2d, 0, .67, -1.32);
    for (const x of [-1.68, 1.68]) this.box(this.scene, .12, .2, 3.4, c.yellow, x, .85, -1.3);
    this.box(this.scene, 3.48, .16, .16, c.yellow, 0, .66, .4);
    this.label(this.scene, 'METARO', 0, .66, .49, 1.05, .18, '#fbc400');
    this.ramp.position.set(0, 1.17, -2.9);
    this.ramp.userData['target'] = 'ramp';
    const deck = this.box(this.ramp, 3.2, .14, 3.2, c.yellow, 0, 0, 1.6);
    deck.material.map = this.checkerPlate(); deck.material.metalness = .45;
    for (const x of [-1.48, 1.48]) {
      this.box(this.ramp, .1, .28, 3.1, c.yellow, x, -.18, 1.6);
      const skirt = this.box(this.ramp, .06, .43, 2.5, 0x303639, x * 1.07, -.28, 1.8);
      skirt.rotation.x = -.1;
    }
    this.lip.position.set(0, 0, 3.2);
    const lip = this.box(this.lip, 3.2, .085, .62, c.yellow, 0, .0275, .31);
    lip.material.map = this.checkerPlate(); this.ramp.add(this.lip);
    const actuator = this.box(this.scene, .13, .6, .13, 0xaab3b7, 0, .85, -.7);
    actuator.rotation.x = -.45;
  }

  private wheel(parent: T.Object3D, x: number, y: number, z: number, r: number): void {
    const group = new T.Group(); group.position.set(x, y, z); parent.add(group);
    const tyre = new T.Mesh(new T.CylinderGeometry(r, r, .26, 24), new T.MeshStandardMaterial({ color: 0x202326, roughness: .96 }));
    tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; group.add(tyre);
    const hub = new T.Mesh(new T.CylinderGeometry(r * .55, r * .55, .28, 16), new T.MeshStandardMaterial({ color: 0xa6afb3, metalness: .8, roughness: .35 }));
    hub.rotation.z = Math.PI / 2; group.add(hub);
    for (let i = 0; i < 6; i++) {
      const bolt = new T.Mesh(new T.SphereGeometry(r * .045, 6, 4), new T.MeshStandardMaterial({ color: 0x41484b, metalness: .7 }));
      bolt.position.set(x > 0 ? .15 : -.15, Math.sin(i * Math.PI / 3) * r * .33, Math.cos(i * Math.PI / 3) * r * .33);
      group.add(bolt);
    }
    (parent === this.truck ? this.truckWheels : this.forkliftWheels).push(group);
  }

  private buildTruck(): void {
    const c = this.colors;
    this.box(this.truck, 2.75, .24, 9, 0x343a3d, 0, .83, 5.3);
    this.box(this.truck, 2.95, .2, 6.4, c.metal, 0, 1.05, 4.1);
    this.box(this.truck, 2.9, .07, 6.3, 0xb2a48c, 0, 1.2, 4.1);
    // Full trailer; camera-facing side and roof become translucent while loading.
    const left = this.box(this.truck, .1, 2.9, 6.4, 0xe0e2de, 1.49, 2.69, 4.1);
    const roof = this.box(this.truck, 3.05, .1, 6.4, 0xe8e9e5, 0, 4.17, 4.1);
    this.trailerSkin.push(left.material, roof.material);
    this.box(this.truck, .1, 2.9, 6.4, 0xd5d9d8, -1.49, 2.69, 4.1);
    this.box(this.truck, 3.05, 2.9, .1, 0xd9ddda, 0, 2.69, 7.3);
    for (const x of [-1.55, 1.55]) {
      this.box(this.truck, .06, .12, 6.4, 0xb7c0c3, x, 1.3, 4.1);
      this.box(this.truck, .06, .1, 6.4, 0xb7c0c3, x, 4.16, 4.1);
      for (let z = 1.1; z < 7.3; z += .48) {
        const rib = this.box(this.truck, .025, 2.74, .025, 0xc4ccce, x, 2.73, z);
        if (x > 0) this.trailerSkin.push(rib.material);
        this.box(this.truck, .04, .08, .12, 0xe6a22a, x, 1.38, z);
      }
    }
    for (const side of [-1, 1]) {
      const hinge = new T.Group();
      hinge.position.set(side * 1.62, 1.24, .9);
      this.truck.add(hinge);
      const panel = this.box(hinge, 1.62, 2.8, .08, 0xbcc4c4, -side * .81, 1.4, 0);
      const lock = this.box(hinge, .055, 2.4, .015, c.metal, -side * .95, 1.4, -.045);
      this.rearDoors.push({ hinge, panels: [panel, lock], side });
    }
    this.box(this.truck, 2.5, .15, .2, 0x40494e, 0, .6, .85);
    for (const x of [-1.1, 1.1]) this.box(this.truck, .2, .13, .06, 0xb52d26, x, .87, .85);
    // Rounded cab, bumper, grille, glass and mirrors, without branding.
    this.box(this.truck, 2.7, 2.8, 2.05, 0xe7e8e3, 0, 2.05, 8.85, .16);
    this.box(this.truck, 2.4, .85, .075, 0x29434f, 0, 2.77, 9.89, .05);
    this.box(this.truck, .07, .82, .08, 0xb8c2c5, 0, 2.77, 9.94);
    this.box(this.truck, 2.6, .2, .2, 0x666f74, 0, .87, 9.97, .04);
    for (let y = 1.14; y < 1.95; y += .12) this.box(this.truck, 1.42, .055, .08, 0x30393e, 0, y, 9.91);
    for (const x of [-1, 1]) {
      this.box(this.truck, .47, .24, .1, 0xfff4d1, x, 1.25, 9.94, .04);
      this.box(this.truck, .07, .8, 1.05, 0x314c58, x * 1.37, 2.75, 8.98, .04);
      this.box(this.truck, .27, .42, .18, 0x3c494e, x * 1.63, 2.55, 9.7, .05);
      this.box(this.truck, .3, .06, .06, c.metal, x * 1.46, 2.53, 9.65);
      this.box(this.truck, .4, .35, 1, 0x818b90, x * 1.22, .71, 7.3, .09);
    }
    for (const side of [-1, 1]) {
      for (const z of [2.1, 3.2]) this.wheel(this.truck, side * 1.46, .51, z, .51);
      this.wheel(this.truck, side * 1.36, .51, 9.15, .51);
    }
  }

  private buildWheelChock(): void {
    // Driver's left is +x with tractor facing +z; second tyre from the rear.
    const profile = new T.Shape();
    profile.moveTo(0, 0); profile.lineTo(.62, 0); profile.lineTo(.62, .32); profile.closePath();
    const mesh = new T.Mesh(new T.ExtrudeGeometry(profile, { depth: .34, bevelEnabled: false }), new T.MeshStandardMaterial({ color: this.colors.yellow, roughness: .65 }));
    mesh.rotation.y = -Math.PI / 2; this.chock.add(mesh);
    this.chock.position.set(1.66, .035, 3.36);
    this.chock.userData['target'] = 'chock';
    // Tall bent handle at the high end, on the outer side away from the tyre.
    const handlePath = new T.CurvePath<T.Vector3>();
    handlePath.add(new T.LineCurve3(new T.Vector3(.04, .27, .59), new T.Vector3(.04, 1, .59)));
    handlePath.add(new T.QuadraticBezierCurve3(new T.Vector3(.04, 1, .59), new T.Vector3(.04, 1.16, .59), new T.Vector3(.2, 1.16, .59)));
    handlePath.add(new T.LineCurve3(new T.Vector3(.2, 1.16, .59), new T.Vector3(.35, 1.16, .59)));
    const handle = new T.Mesh(new T.TubeGeometry(handlePath, 20, .018, 6, false), new T.MeshStandardMaterial({ color: this.colors.yellow, roughness: .65 }));
    handle.castShadow = true; this.chock.add(handle);
    this.box(this.chock, .09, .12, .08, this.colors.yellow, .005, .27, .59);
  }

  private setChocked(active: boolean): void {
    this.chock.position.set(1.66, .035, 3.36);
    this.chock.visible = active; this.setTrafficLight(active ? 'red' : 'green');
  }

  private async animateChock(active: boolean): Promise<void> {
    if (this.disposed) return;
    const seatedX = 1.66, withdrawnX = 2.56;
    this.chock.position.set(active ? withdrawnX : seatedX, .035, 3.36);
    this.chock.visible = true;
    await this.animate(.65, t => {
      this.chock.position.x = active
        ? T.MathUtils.lerp(withdrawnX, seatedX, t)
        : T.MathUtils.lerp(seatedX, withdrawnX, t);
    });
    if (!this.disposed) this.setChocked(active);
  }

  private setRearDoors(open: number): void {
    for (const { hinge, panels, side } of this.rearDoors) {
      if (hinge.parent !== this.truck) this.truck.add(hinge);
      for (const panel of panels) if (panel.parent !== hinge) hinge.attach(panel);
      // Fold along the outside of the trailer, then close through the rear yard.
      hinge.rotation.y = -side * Math.PI * 1.5 * open;
    }
    this.dirty = true;
  }

  private fixRearDoorsToTruck(): void {
    for (const { hinge, panels } of this.rearDoors) {
      for (const panel of panels) this.truck.attach(panel);
      hinge.removeFromParent();
    }
    this.dirty = true;
  }

  private buildForklift(): void {
    const c = this.colors;
    this.box(this.forklift, 1.2, .65, 1.6, c.yellow, 0, .55, -.2, .08);
    this.box(this.forklift, 1.18, .46, .35, c.navy, 0, .95, -.85, .06);
    this.box(this.forklift, .4, .1, .4, c.dark, 0, .925, -.2);
    this.box(this.forklift, .56, .16, .55, c.dark, 0, 1.05, -.2);
    this.box(this.forklift, .56, .5, .12, c.dark, 0, 1.35, -.45);
    for (const x of [-.5, .5]) {
      this.box(this.forklift, .07, 1.35, .07, c.dark, x, 1.6, -.65);
      this.box(this.forklift, .1, 2.1, .12, c.metal, x, 1.19, .65);
      this.box(this.forklift, .14, .1, 1.15, c.metal, x * .65, .12, 1.18);
      this.box(this.forklift, .14, .68, .12, c.metal, x * .65, .46, .665);
      this.wheel(this.forklift, x * 1.2, .3, -.65, .3);
      this.wheel(this.forklift, x * 1.2, .32, .48, .32);
    }
    this.box(this.forklift, 1.1, .22, .14, c.metal, 0, .75, .68);
    this.box(this.forklift, 1.24, .12, 1.65, c.navy, 0, 2.3, -.12);
  }

  private buildPallet(index: number): T.Group {
    const group = new T.Group();
    for (const x of [-.5, 0, .5]) this.box(group, .16, .16, 1, this.colors.wood, x, .08, 0);
    for (let i = 0; i < 5; i++) this.box(group, 1.3, .08, .17, 0xc4a172, 0, .2, -.44 + i * .22);
    this.box(group, 1.1, .85, .88, [0xc7a77a, 0xbaa68a, 0xd4b68a][index], 0, .65, 0);
    for (const x of [-.3, .3]) this.box(group, .045, .86, .9, 0x536775, x, .66, 0);
    this.scene.add(group); return group;
  }

  resetCamera(): void {
    this.camera.position.set(21, 16, 35);
    this.controls.target.set(-3.5, 2.1, -.5);
    this.controls.update();
    this.dirty = true;
  }

  private setTrailerCutaway(enabled: boolean): void {
    this.trailerCutaway = enabled;
    const transparent = enabled && this.graphics.quality !== 'low';
    this.trailerSkin.forEach(material => {
      material.visible = !enabled || transparent;
      if (material.transparent !== transparent) material.needsUpdate = true;
      material.transparent = transparent; material.opacity = transparent ? .12 : 1;
      material.depthWrite = !transparent;
    });
    this.dirty = true;
  }

  reset(): void {
    this.ramp.rotation.x = 0; this.lip.rotation.x = Math.PI / 2;
    this.truck.visible = true; this.setRearDoors(1); this.fixRearDoorsToTruck();
    this.truck.position.z = 5.5; this.setChocked(false); this.setTrailerCutaway(false);
    this.forklift.position.set(-3.3, 1.2, -4.6); this.forklift.rotation.y = 0;
    this.pallets.forEach((pallet, i) => {
      this.scene.add(pallet); pallet.position.set(-3.3 + i * 2.8, 1.2, i === 1 ? -4 : -2.5); pallet.rotation.set(0, 0, 0);
    });
  }

  /** Rebuild completed steps without replaying the long loading operation. */
  prepareStage(stage: number): void {
    if (this.disposed) return;
    this.reset();
    if (stage >= 1) { this.truck.position.z = 0; this.setChocked(true); }
    if (stage >= 2) { this.lip.rotation.x = 0; this.setTrailerCutaway(true); }
    if (stage >= 3) {
      const aisleZ = Math.min(...this.pallets.map(pallet => pallet.position.z)) - this.cargo.position.z - .45;
      PALLET_LOADING_ORDER.forEach((palletIndex, slot) => {
        const pallet = this.pallets[palletIndex];
        this.truck.add(pallet);
        pallet.position.set(0, 1.23, 4.8 - slot * 1.4 + this.cargo.position.z);
      });
      this.forklift.position.set(-3.3, 1.2, aisleZ);
    }
  }

  async perform(stage: number, onLoaded: (count: number) => void): Promise<void> {
    if (stage === 0) {
      this.setTrafficLight('amber');
      await this.animate(3.2, t => {
        this.truck.position.z = 5.5 * (1 - t); this.truckWheels.forEach(wheel => wheel.rotation.x = -t * 10);
      });
      await this.animateChock(true);
      return;
    }
    if (stage === 1) {
      // Raise the whole deck with folded lip, then unfold the lip while lowering.
      await this.animate(1.25, t => this.ramp.rotation.x = -.25 * t);
      await this.animate(1.6, t => {
        this.ramp.rotation.x = -.25 * (1 - t); this.lip.rotation.x = Math.PI / 2 * (1 - t);
      });
      if (!this.disposed) this.setTrailerCutaway(true);
      return;
    }
    if (this.disposed) return;
    if (stage === 2) {
      const pickupOffset = this.cargo.position.z;
      const aisleZ = Math.min(...this.pallets.map(pallet => pallet.position.z)) - pickupOffset - .45;
      for (let i = 0; i < PALLET_LOADING_ORDER.length; i++) {
        if (this.disposed) return;
        const pallet = this.pallets[PALLET_LOADING_ORDER[i]];
        await this.moveTo(this.forklift.position.x, aisleZ, true);
        await this.moveTo(pallet.position.x, aisleZ); await this.turnTo(0);
        await this.moveTo(pallet.position.x, pallet.position.z - pickupOffset);
        if (this.disposed) return;
        this.cargo.add(pallet); pallet.position.set(0, 0, 0); pallet.rotation.set(0, 0, 0);
        await this.moveTo(this.forklift.position.x, aisleZ, true); await this.moveTo(0, aisleZ); await this.turnTo(0);
        await this.moveTo(0, 4.8 - i * 1.4);
        if (this.disposed) return;
        const position = pallet.getWorldPosition(new T.Vector3());
        this.truck.add(pallet); pallet.position.copy(this.truck.worldToLocal(position)); pallet.position.y = 1.23;
        pallet.rotation.set(0, 0, 0); onLoaded(i + 1);
        await this.moveTo(0, aisleZ, true);
      }
      await this.moveTo(-3.3, aisleZ); await this.turnTo(0);
      return;
    }
    if (stage !== 3 || this.disposed) return;
    await this.animate(.8, t => this.ramp.rotation.x = -.12 * t);
    await this.animate(.8, t => this.lip.rotation.x = Math.PI / 2 * t);
    await this.animate(.8, t => this.ramp.rotation.x = -.12 * (1 - t));
    if (this.disposed) return;
    this.setTrailerCutaway(false);
    await this.animateChock(false);
    if (this.disposed) return;
    this.setTrafficLight('amber');
    // Clear the leveler, stop to close the doors, then accelerate out of sight.
    await this.animate(1.4, t => {
      this.truck.position.z = t * 2.5;
      this.truckWheels.forEach(wheel => wheel.rotation.x = t * 2.5 / .51);
    });
    if (this.disposed) return;
    await this.animate(.4, () => {});
    await this.animate(1.3, t => this.setRearDoors(1 - t));
    if (this.disposed) return;
    this.fixRearDoorsToTruck();
    let clearedOffice = false;
    await this.animate(3.5, t => {
      this.truck.position.z = 2.5 + t * 29.5;
      // Keep amber until the trailer's rear clears the office/wall junction.
      if (!clearedOffice && this.truck.position.z + .9 >= OFFICE.backZ + OFFICE.depth) {
        clearedOffice = true;
        this.setTrafficLight('green');
      }
      this.truckWheels.forEach(wheel => wheel.rotation.x = this.truck.position.z / .51);
    }, t => t * t);
    if (!this.disposed) { this.truck.visible = false; this.dirty = true; }
  }

  private async turnTo(angle: number): Promise<void> {
    const start = this.forklift.rotation.y;
    const delta = T.MathUtils.euclideanModulo(angle - start + Math.PI, Math.PI * 2) - Math.PI;
    await this.animate(.35, t => this.forklift.rotation.y = start + delta * t);
  }

  private async moveTo(x: number, z: number, reverse = false): Promise<void> {
    if (this.disposed) return;
    const start = this.forklift.position.clone(), end = new T.Vector3(x, 1.2, z);
    const distance = start.distanceTo(end);
    if (distance < .01) return;
    await this.turnTo(Math.atan2(x - start.x, z - start.z) + (reverse ? Math.PI : 0));
    await this.animate(distance / 3.5, t => {
      this.forklift.position.lerpVectors(start, end, t);
      this.forkliftWheels.forEach(wheel => wheel.rotation.x = t * distance * (reverse ? -3 : 3));
    });
  }

  private animate(duration: number, update: (t: number) => void, easing?: (t: number) => number): Promise<void> {
    if (this.disposed) return Promise.resolve();
    return new Promise(resolve => { this.tween = { elapsed: 0, duration: this.reducedMotion ? .001 : duration, update, resolve, easing }; });
  }

  private readonly frame = (time: number): void => this.renderFrame(time);

  private renderFrame(time: number): void {
    const dt = this.lastTime ? Math.min((time - this.lastTime) / 1000, .1) : 0;
    this.lastTime = time;
    if (this.paused || this.contextLost) return;
    this.elapsed += dt;
    const animating = !!this.tween;
    if (this.tween) {
      const tween = this.tween; tween.elapsed += dt;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.update(tween.easing ? tween.easing(t) : t * t * (3 - 2 * t));
      if (t >= 1) { this.tween = undefined; tween.resolve(); }
    }
    const cameraChanged = this.controls.update();
    if (!this.dirty && !animating && !cameraChanged) return;
    this.beacon.material.emissiveIntensity = this.reducedMotion || !animating ? .5 : .4 + Math.max(0, Math.sin(this.elapsed * 5)) * 1.2;
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  private resize(): void {
    const width = Math.max(1, this.host.clientWidth), height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height; this.camera.zoom = Math.min(1.12, Math.max(.45, width / height));
    this.camera.updateProjectionMatrix(); this.renderer.setSize(width, height);
    this.dirty = true;
  }

  private readonly pointerDown = (event: PointerEvent): void => { this.pointerStart.set(event.clientX, event.clientY); };
  private readonly pointerUp = (event: PointerEvent): void => {
    if (this.pointerStart.distanceTo(new T.Vector2(event.clientX, event.clientY)) > 7) return;
    const rect = this.host.getBoundingClientRect();
    this.raycaster.setFromCamera(new T.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObjects(this.scene.children, true)[0];
    let object: T.Object3D | null = hit?.object ?? null;
    while (object) {
      if (object.userData['target']) { this.onPick(object.userData['target']); break; }
      object = object.parent;
    }
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault(); this.contextLost = true; this.onError();
  };

  private readonly onVisibilityChange = (): void => {
    this.paused = document.hidden;
    this.lastTime = 0; this.dirty = true;
  };

  private readonly onControlsChange = (): void => this.invalidate();

  private invalidate(): void { this.dirty = true; }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.tween?.resolve(); this.tween = undefined;
    this.renderer.setAnimationLoop(null); this.observer?.disconnect();
    this.controls?.removeEventListener('change', this.onControlsChange); this.controls?.dispose();
    this.host.removeEventListener('pointerdown', this.pointerDown); this.host.removeEventListener('pointerup', this.pointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.scene.traverse((object: T.Object3D) => {
      if (object instanceof T.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material: T.Material) => material.dispose());
      }
    });
    this.textures.forEach(texture => texture.dispose()); this.sun?.shadow.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

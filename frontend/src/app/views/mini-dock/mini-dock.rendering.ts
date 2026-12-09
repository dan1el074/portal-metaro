import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type DockQuality = 'low' | 'balanced' | 'high';
export interface DockGraphicsSettings { quality: DockQuality; shadows: boolean; }

export const DOCK_QUALITY = {
  low: { label: 'Leve', pixelRatio: 1, shadowSize: 512, shadows: false },
  balanced: { label: 'Equilibrada', pixelRatio: 1.25, shadowSize: 1024, shadows: true },
  high: { label: 'Alta', pixelRatio: 1.75, shadowSize: 2048, shadows: true },
} as const;

/** Bake only immutable objects. Animated groups and signal materials stay separate. */
export function batchDockScenery(scene: T.Scene, excluded: Set<T.Object3D>, mutable: Set<T.Material>): void {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]>();
  const collect = (object: T.Object3D): void => {
    if (excluded.has(object)) return;
    if (object instanceof T.Mesh && object.material instanceof T.MeshStandardMaterial) {
      const material = object.material;
      if (!material.map && !mutable.has(material)) {
        const key = [material.color.getHex(), material.emissive.getHex(), material.emissiveIntensity,
          material.roughness, material.metalness, object.castShadow, object.receiveShadow].join('/');
        const group = groups.get(key) ?? [];
        group.push(object); groups.set(key, group);
      }
    }
    object.children.forEach(collect);
  };
  collect(scene);
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(mesh.matrixWorld);
    });
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    if (!geometry) continue;
    const combined = new T.Mesh(geometry, meshes[0].material.clone());
    combined.castShadow = meshes[0].castShadow;
    combined.receiveShadow = meshes[0].receiveShadow;
    scene.add(combined);
    meshes.forEach(mesh => { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); });
  }
}

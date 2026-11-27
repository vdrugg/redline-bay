import * as THREE from 'three';
import { BuildingFootprint, DoorEntity, MapProp, WallSegment } from '../../shared/types';

function segIntersects(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return false;
  const qpX = cx - ax;
  const qpZ = cz - az;
  const t = (qpX * sZ - qpZ * sX) / denom;
  const u = (qpX * rZ - qpZ * rX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class VisibilitySystem {
  public static isInsideBuilding(px: number, pz: number, b: BuildingFootprint, pad = 0.35): boolean {
    return (
      Math.abs(px - b.x) <= b.w / 2 + pad &&
      Math.abs(pz - b.z) <= b.d / 2 + pad
    );
  }

  public static canPlayerSeePoint(
    px: number,
    pz: number,
    tx: number,
    tz: number,
    walls: WallSegment[],
    doors: DoorEntity[],
    props: MapProp[]
  ): boolean {
    const dist = Math.hypot(tx - px, tz - pz);
    if (dist < 2.2) return true;
    if (dist > 46) return false;

    for (const w of walls) {
      if (!w.blocksSight) continue;
      if (segIntersects(px, pz, tx, tz, w.x1, w.z1, w.x2, w.z2)) return false;
    }
    for (const d of doors) {
      if (d.open) continue;
      const dx1 = d.horizontal ? d.x - d.width / 2 : d.x;
      const dz1 = d.horizontal ? d.z : d.z - d.width / 2;
      const dx2 = d.horizontal ? d.x + d.width / 2 : d.x;
      const dz2 = d.horizontal ? d.z : d.z + d.width / 2;
      if (segIntersects(px, pz, tx, tz, dx1, dz1, dx2, dz2)) return false;
    }
    for (const pr of props) {
      if (!pr.blocksSight) continue;
      // Approximate OBB center check
      const abx = tx - px;
      const abz = tz - pz;
      const lenSq = abx * abx + abz * abz;
      const t = Math.max(0, Math.min(1, ((pr.x - px) * abx + (pr.z - pz) * abz) / (lenSq || 1)));
      const cx = px + t * abx;
      const cz = pz + t * abz;
      if (Math.hypot(cx - pr.x, cz - pr.z) < Math.min(pr.w, pr.d) * 0.44) {
        return false;
      }
    }
    return true;
  }

  public static updateRoofCutaways(
    px: number,
    pz: number,
    buildings: BuildingFootprint[],
    roofMeshes: Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial; opacity: number }>,
    dt: number
  ) {
    for (const b of buildings) {
      const entry = roofMeshes.get(b.id);
      if (!entry) continue;
      const inside = VisibilitySystem.isInsideBuilding(px, pz, b, 0.6);
      const targetOpacity = inside ? 0.0 : 1.0;
      entry.opacity += (targetOpacity - entry.opacity) * Math.min(1, dt * 10);
      entry.mat.opacity = entry.opacity;
      entry.mat.transparent = entry.opacity < 0.98;
      entry.group.visible = entry.opacity > 0.04;
    }
  }
}

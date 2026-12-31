// Original High-only Sea-Arch Belvedere Watch-Turret & Road-Facing Parapet
// on the arch stretch (tile -5, zc = -864). Placed on the unoccluded seaward
// cliff shoulder (outside RAIL_HALF=7.43 and guardrail -8.38, inside cliffEdge)
// with an integrated arch-finder dial plinth and zero buried inland geometry.
// Appends into the existing High prop batch: zero new meshes, materials,
// textures, or Low-tier changes.
const PI = Math.PI;
const ARCH_TILE_ID = -5;
const ARCH_ZC = -864;

export function isArchLandmarkReserved(o, z, pad = 0) {
  if (z < -877 - pad || z > -847 + pad) return false;
  if (z >= -876 - pad && z <= -848 + pad && o >= -12.6 - pad && o <= -9.2 + pad) return true;
  return false;
}

function groundedBase(surface, samples, fallbackY) {
  let min = Infinity;
  for (const [x, z] of samples) {
    const y = surface?.(x, z);
    if (Number.isFinite(y)) min = Math.min(min, y);
  }
  return (Number.isFinite(min) ? min : fallbackY) - 0.30;
}

export function addArchLandmark(b, { id, roadX, roadY, roadSlope, surface, box, tint, mult }) {
  if (id !== ARCH_TILE_ID) return null;

  const stone = tint(0xc2b69e);
  const warmStone = tint(0xb8a88c);
  const trim = tint(0xd4cbb6);
  const recess = tint(0x525651);
  const roof = tint(0x8e6349);
  const slate = tint(0x5d645e);
  const iron = tint(0x4b534e);
  const brass = tint(0xb49b6c);

  // ---- 1. Seaward 3-Bay Framing Parapet (z = -874..-850, o = -10.65) ----
  const paraOff = -10.65;
  const paraSegs = [-870, -862, -854];
  for (let i = 0; i < paraSegs.length; i++) {
    const zMid = paraSegs[i];
    const rx = roadX(zMid);
    const ry = roadY(zMid);
    const turn = Math.atan(roadSlope(zMid));
    const co = Math.cos(turn);
    const si = Math.sin(turn);
    const p = (a, h, k) => [rx + paraOff + a * co + k * si, ry + h, zMid - a * si + k * co];
    const bx = (a, h, k, w, H, d, col, tag = true) => box(b, ...p(a, h, k), w, H, d, col, turn, tag);

    const base = groundedBase(
      surface,
      [
        [rx + paraOff - 0.35, zMid - 3.6],
        [rx + paraOff + 0.35, zMid - 3.6],
        [rx + paraOff - 0.35, zMid + 3.6],
        [rx + paraOff + 0.35, zMid + 3.6]
      ],
      ry - 0.2
    );
    const top = ry + 0.92;
    bx(0, (base + top) * 0.5 - ry, 0, 0.56, top - base, 7.85, warmStone, true);
    bx(0, 0.97, 0, 0.70, 0.14, 7.92, trim, true);
  }

  // Three rhythmic limestone parapet piers (south & bay dividers)
  for (const zp of [-866, -858, -850]) {
    const rx = roadX(zp);
    const ry = roadY(zp);
    const turn = Math.atan(roadSlope(zp));
    const base = groundedBase(
      surface,
      [
        [rx + paraOff - 0.42, zp - 0.42],
        [rx + paraOff + 0.42, zp + 0.42]
      ],
      ry - 0.2
    );
    const top = ry + 1.32;
    box(b, rx + paraOff, (base + top) * 0.5, zp, 0.82, top - base, 0.82, stone, turn, true);
    box(b, rx + paraOff, top + 0.08, zp, 0.94, 0.16, 0.94, trim, turn, true);
  }

  // ---- 2. Integrated Central Arch-Finder Dial Plinth (z = -862, o = -10.75) ----
  // Flush-bonded into the parapet wall with a chamfered limestone cap and inlaid
  // slate dial plate (no detached overhanging slab).
  {
    const zd = -862;
    const rx = roadX(zd);
    const ry = roadY(zd);
    const turn = Math.atan(roadSlope(zd));
    const dialOff = -10.75;
    const base = groundedBase(
      surface,
      [
        [rx + dialOff - 0.45, zd - 0.60],
        [rx + dialOff + 0.45, zd + 0.60]
      ],
      ry - 0.2
    );
    const top = ry + 1.04;
    box(b, rx + dialOff, (base + top) * 0.5, zd, 0.86, top - base, 1.18, stone, turn, true);
    box(b, rx + dialOff, top + 0.05, zd, 0.96, 0.10, 1.28, trim, turn, true);
    box(b, rx + dialOff, top + 0.11, zd, 0.68, 0.04, 0.96, slate, turn, false);
    box(b, rx + dialOff - 0.04, top + 0.15, zd, 0.50, 0.04, 0.07, brass, turn + 0.18, false);
  }

  // ---- 3. Seaward Belvedere Watch-Turret (z = -874, o = -10.85) ----
  // Anchors the north end of the parapet, rising above the 0.95m guardrail for
  // clear road-approach recognition without occluding the Sea Arch from overlook.
  {
    const zt = -874;
    const turretOff = -10.85;
    const rx = roadX(zt);
    const ry = roadY(zt);
    const turn = Math.atan(roadSlope(zt));
    const co = Math.cos(turn);
    const si = Math.sin(turn);
    const p = (a, h, k) => [rx + turretOff + a * co + k * si, ry + h, zt - a * si + k * co];
    const bx = (a, h, k, w, H, d, col, tag = true) => box(b, ...p(a, h, k), w, H, d, col, turn, tag);

    const base = groundedBase(
      surface,
      [
        [rx + turretOff - 0.85, zt - 0.85],
        [rx + turretOff + 0.85, zt - 0.85],
        [rx + turretOff - 0.85, zt + 0.85],
        [rx + turretOff + 0.85, zt + 0.85]
      ],
      ry - 0.2
    );
    const plinthTop = ry + 1.35;
    // Battered stone plinth + moulded plinth cap
    bx(0, (base + plinthTop) * 0.5 - ry, 0, 1.68, plinthTop - base, 1.68, warmStone, true);
    bx(0, 1.43, 0, 1.80, 0.16, 1.80, trim, true);
    // Watch-turret shaft (y+1.51 .. y+3.26) + road/approach embrasures
    bx(0, 2.385, 0, 1.38, 1.75, 1.38, stone, true);
    bx(0.70, 2.40, 0, 0.08, 0.72, 0.44, recess, false);
    bx(0, 2.40, 0.70, 0.44, 0.72, 0.08, recess, false);
    // Corbelled stone cornice
    bx(0, 3.35, 0, 1.68, 0.18, 1.68, trim, true);

    // Low pyramidal terracotta-tile cap (tag 4) + iron finial & brass vane
    const eave = 3.44;
    const peak = 4.10;
    const hw = 0.92;
    const hd = 0.92;
    const apex = p(0, peak, 0);
    const cNW = p(-hw, eave, -hd);
    const cNE = p(hw, eave, -hd);
    const cSE = p(hw, eave, hd);
    const cSW = p(-hw, eave, hd);
    const roofFace = (a, c, shade) =>
      b.tri(a, c, apex, mult(roof, shade), { plane: 'xz', scale: 1, tag: 4 });
    roofFace(cSW, cNW, 1.0);
    roofFace(cNW, cNE, 0.91);
    roofFace(cNE, cSE, 0.84);
    roofFace(cSE, cSW, 0.95);
    bx(0, 4.30, 0, 0.08, 0.44, 0.08, iron, false);
    bx(0, 4.44, 0, 0.24, 0.12, 0.04, brass, false);
  }

  return {
    id,
    zc: ARCH_ZC,
    seawardRange: [-874, -850],
    watchTurret: { z: -874, o: -10.85 },
    dial: { z: -862, o: -10.75 }
  };
}

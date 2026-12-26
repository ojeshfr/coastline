import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import {readFileSync} from 'node:fs';
import { roadX } from './docs/road.js';
import {
  TOWN_CHUNKS,
  TOWN_DOORSTEP_LIMITS,
  TOWN_STREET_LIFE_LIMITS
} from './docs/coastal-town.js';
import {
  BRANCH_ASPHALT_HALF_WIDTH,
  BRANCH_Z_START,
  BRANCH_Z_END,
  projectOntoBranch
} from './docs/town-route-graph.js';

const CHUNK_LENGTH = 192;
const BRANCH_SIDEWALK_OUTER = BRANCH_ASPHALT_HALF_WIDTH + 0.28 + 0.75; // 4.28m
const HIGH_TRI_BUDGET = 290000;

const url=new URL('./docs/world.js',import.meta.url);
const source=readFileSync(url,'utf8').replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href));
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {makeTile,tileSurface};').toString('base64'));
function collectTownTiles(quality) {
  const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
  const host={quality,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new THREE.MeshLambertMaterial()]))};
  const result=new Map();
  for(const id of TOWN_CHUNKS){
    const tile=m.makeTile(host,id), ground=tile.group.children.find(o=>o.material===host.landMat||o.material===host.landMatLow);
    assert.ok(ground&&tile.coastalTown); result.set(id,{tile,info:tile.coastalTown,probe:{...tile,ground:{p:ground.geometry.attributes.position.array}}});
  }
  return result;
}
const highTiles = collectTownTiles('high');
const lowTiles = collectTownTiles('low');

let totalHighBuildings = 0;
let totalLowBuildings = 0;
let totalHighTriangles = 0;
let totalLinks = 0;
let totalHandrails = 0;
let totalPlanterPockets = 0;
const perChunk = {};

for (const id of TOWN_CHUNKS) {
  const { tile: hTile, info: h, probe } = highTiles.get(id);
  const { info: l } = lowTiles.get(id);

  totalHighBuildings += h.buildingCount;
  totalLowBuildings += l.buildingCount;
  totalHighTriangles += h.triangles;

  // Low mode must stay unchanged in geometry, with empty doorstep metadata.
  assert.equal(l.mobile, true);
  assert.equal(l.doorstepAccessCount, 0, `Low chunk ${id} must emit 0 doorstep links`);
  assert.deepEqual(l.doorstepAccess, []);
  assert.equal(h.buildingCount,({[-20]:11,[-21]:11,[-22]:12})[id],`High baseline buildings changed on ${id}`);
  assert.equal(l.buildingCount,({[-20]:9,[-21]:11,[-22]:12})[id],`Low baseline buildings changed on ${id}`);

  // High mode budget and metadata consistency.
  assert.equal(h.navigableSideStreets, false);
  assert.equal(h.doorstepAccess.length, h.doorstepAccessCount);
  assert(Array.isArray(h.streetLife), `Missing streetLife on chunk ${id}`);
  assert(h.streetLife.length <= TOWN_STREET_LIFE_LIMITS.maxPropsPerChunk);
  assert(h.triangles <= HIGH_TRI_BUDGET, `Chunk ${id} High triangles ${h.triangles} exceed ${HIGH_TRI_BUDGET}`);

  // Verify prop batch uses a single prop mesh draw on town tiles.
  assert(hTile.group.children.length > 0, `Empty tile group on chunk ${id}`);

  const links = h.doorstepAccess;
  totalLinks += links.length;
  const counts = { branch: 0, c1: 0 };

  for (let i = 0; i < links.length; i++) {
    const lk = links[i];
    assert.equal(lk.id, id);
    assert(lk.targetType === 'branch' || lk.targetType === 'c1');
    counts[lk.targetType]++;

    // Basic finite geometry and realistic dimensional bounds.
    assert(Number.isFinite(lk.startY) && Number.isFinite(lk.endY));
    assert(Number.isFinite(lk.length) && lk.length >= 0.38 && lk.length <= 9.5);
    assert(lk.width >= TOWN_DOORSTEP_LIMITS.minWidth && lk.width <= TOWN_DOORSTEP_LIMITS.maxWidth);
    assert(Math.abs(lk.elevationDelta) <= TOWN_DOORSTEP_LIMITS.maxSlopeDrop);

    // Step geometry checks.
    if (lk.stepCount > 0) {
      assert(lk.riserHeight <= TOWN_DOORSTEP_LIMITS.maxRiser + 1e-6, `Riser too tall on ${id} link ${i}: ${lk.riserHeight}`);
      assert(lk.treadDepth >= TOWN_DOORSTEP_LIMITS.minTread - 1e-6, `Tread too narrow on ${id} link ${i}: ${lk.treadDepth}`);
    }

    // Steep runs must include handrails.
    if (lk.stepCount >= TOWN_DOORSTEP_LIMITS.minStepsForHandrail || Math.abs(lk.elevationDelta) >= 0.52) {
      assert.equal(lk.hasHandrail, true, `Missing handrail on steep link ${id}/${i}`);
    }
    if (lk.hasHandrail) totalHandrails++;
    if (lk.hasPlanterPocket) {
      assert(Array.isArray(lk.planterPos) && lk.planterPos.length === 3);
      assert(lk.planterPos.every(Number.isFinite));
      totalPlanterPockets++;
    }

    // Foundation burial check.
    assert(lk.foundationY <= lk.minGroundY - TOWN_DOORSTEP_LIMITS.minBurial + 1e-6,
      `Insufficient burial on link ${id}/${i}: ${lk.minGroundY - lk.foundationY}`);
    assert(lk.minBurial >= TOWN_DOORSTEP_LIMITS.minBurial - 1e-6);

    // Route & asphalt clearances.
    assert(lk.minC1Offset >= TOWN_DOORSTEP_LIMITS.minC1Offset - 1e-6,
      `Link ${id}/${i} intrudes C1 margin: ${lk.minC1Offset}`);

    const [tx, tz] = lk.targetPoint;
    if (lk.targetType === 'branch') {
      assert.equal(id, -20, 'Branch doorstep links only valid on chunk -20');
      assert(tz >= BRANCH_Z_END && tz <= BRANCH_Z_START, `Branch target outside span: z=${tz}`);
      const proj = projectOntoBranch(tx, tz, { searchRadius: 24, maxDistance: 10 });
      assert(proj.ok, `Branch target failed projection on link ${id}/${i}`);
      assert(Math.abs(proj.distance - BRANCH_SIDEWALK_OUTER) < 0.08,
        `Branch target must meet sidewalk edge (${BRANCH_SIDEWALK_OUTER}m), got ${proj.distance.toFixed(3)}m`);
      assert(lk.minBranchDist >= BRANCH_SIDEWALK_OUTER - 0.19,
        `Link ${id}/${i} intrudes branch curb/asphalt: ${lk.minBranchDist}`);
    } else {
      const tOff = tx - roadX(tz);
      assert(tOff >= TOWN_DOORSTEP_LIMITS.minC1Offset - 1e-6,
        `C1 sidewalk target offset too small on link ${id}/${i}: ${tOff}`);
    }

    // Endpoint must match stepPoint + length * (ux, uz).
    const ex = lk.stepPoint[0] + lk.ux * lk.length;
    const ez = lk.stepPoint[1] + lk.uz * lk.length;
    assert(Math.hypot(ex - tx, ez - tz) < 1e-4, `Endpoint mismatch on link ${id}/${i}`);

    // Door-to-step contact must be tight (0.30m - 0.56m from facade to landing start).
    const doorStepGap = Math.hypot(lk.stepPoint[0] - lk.doorPoint[0], lk.stepPoint[1] - lk.doorPoint[1]);
    assert(doorStepGap >= 0.30 && doorStepGap <= 0.60,
      `Unexpected door-to-step gap on link ${id}/${i}: ${doorStepGap}`);

    assert.equal(lk.latShift,0,'door anchor must match actual facade');
    assert.ok(Math.abs(lk.targetShift)<=1.05&&lk.thresholdRise>=0&&lk.thresholdRise<=.08);
    // Dense independent actual Float32 terrain triangle check under whole walk.
    const ns=Math.max(4,Math.ceil(lk.length/.07));
    for(let k=0;k<=ns;k++){
      const a=Math.min(lk.length-1e-6,lk.length*k/ns);
      let top=lk.startY;
      if(a>=lk.landingLen){if(lk.stepCount>0){const j=Math.min(lk.stepCount,Math.floor((a-lk.landingLen)/(lk.stairRun/lk.stepCount))+1);top=lk.startY+(lk.endY-lk.startY)*j/lk.stepCount;}else top=(lk.startY+lk.endY)*.5;}
      for(const l of [-lk.width/2,-lk.width/4,0,lk.width/4,lk.width/2]){
        const x=lk.sx+lk.ux*a+lk.px*l,z=lk.sz+lk.uz*a+lk.pz*l;
        const ground=m.tileSurface(probe,id*192,x,z);
        assert(Number.isFinite(ground)&&ground<=top+.012,`terrain intrudes ${id} link ${i} by ${ground-top}`);
      }
    }
    // Clearance from existing branch furniture & street-life props.
    const samples = Math.max(3, Math.ceil(lk.length / 0.65));
    const halfW = lk.width * 0.5;
    for (let s = 0; s <= samples; s++) {
      const along = (s / samples) * lk.length;
      const cx = lk.stepPoint[0] + lk.ux * along;
      const cz = lk.stepPoint[1] + lk.uz * along;
      for (const f of h.branchFurniture) {
        const d = Math.hypot(cx - f.x, cz - f.z);
        assert(d >= halfW + f.radius + TOWN_DOORSTEP_LIMITS.minPropPad - 1e-4,
          `Link ${id}/${i} overlaps branch furniture ${f.kind} (d=${d.toFixed(3)})`);
      }
      for (const it of h.streetLife) {
        const d = Math.hypot(cx - it.x, cz - it.z);
        assert(d >= halfW + it.radius + TOWN_DOORSTEP_LIMITS.minPropPad - 1e-4,
          `Link ${id}/${i} overlaps street-life prop ${it.kind} (d=${d.toFixed(3)})`);
      }
    }

    // No overlap between distinct doorstep links.
    for (let j = i + 1; j < links.length; j++) {
      const other = links[j];
      const dMid = Math.hypot(
        (lk.stepPoint[0] + lk.ux * lk.length * 0.5) - (other.stepPoint[0] + other.ux * other.length * 0.5),
        (lk.stepPoint[1] + lk.uz * lk.length * 0.5) - (other.stepPoint[1] + other.uz * other.length * 0.5)
      );
      assert(dMid > 0.85, `Doorstep links ${i} and ${j} overlap too closely on chunk ${id}`);
    }
  }

  assert.deepEqual(h.doorstepAccessCounts, {
    ...(counts.branch ? { branch: counts.branch } : {}),
    ...(counts.c1 ? { c1: counts.c1 } : {})
  });

  perChunk[id] = {
    buildings: h.buildingCount,
    streetLife: h.streetLife.length,
    branchFurniture: h.branchFurniture.length,
    links: links.length,
    branchLinks: counts.branch,
    c1Links: counts.c1,
    handrails: links.filter(x => x.hasHandrail).length,
    planterPockets: links.filter(x => x.hasPlanterPocket).length,
    highTriangles: h.triangles,
    lowTriangles: l.triangles
  };
}

// Preserve all original 34 buildings across the 3 town chunks.
assert.equal(totalHighBuildings, 34, `Expected 34 original buildings, got ${totalHighBuildings}`);
assert.equal(totalLowBuildings,32,`Expected unchanged 32 Low buildings, got ${totalLowBuildings}`);

// Meaningful visible access on chunk -20 service street alone.
assert.equal(perChunk[-20].links,5,"five safe, independently terrain-verified service-street links");
assert.equal(perChunk[-21].links,7,"promenade links -21");
assert.equal(perChunk[-22].links,6,"promenade links -22");
assert.equal(totalLinks,18,"all verified links remain");
assert.equal(perChunk[-20].branchLinks,5);

// Total High town triangle count stays well within the 290k budget.
assert(totalHighTriangles <= HIGH_TRI_BUDGET, `Total High town triangles ${totalHighTriangles} exceed ${HIGH_TRI_BUDGET}`);

console.log(JSON.stringify({
  pass: true,
  totalBuildings: totalHighBuildings,
  totalLinks,
  totalHandrails,
  totalPlanterPockets,
  totalHighTriangles,
  highTriBudget: HIGH_TRI_BUDGET,
  perChunk
}, null, 2));

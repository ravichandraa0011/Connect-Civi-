import * as THREE from 'three';
import { STRUCTURE_SPECS, type StructureId } from '../lib/studio3d.ts';
import type { MaterialBundle } from './materials.ts';

export interface BuildModelOptions {
  detailLevel?: 'high' | 'mobile';
}

export interface BuiltStructure {
  root: THREE.Group;
  partGroups: Record<string, THREE.Group>;
  baseOffsets: Record<string, THREE.Vector3>;
  interactables: THREE.Object3D[];
  setHighlight: (hoveredKey: string | null, selectedKey: string | null) => void;
  invalidateHighlights: () => void;
  dispose: () => void;
}

function tagPart(obj: THREE.Object3D, partKey: string, label: string, role: string) {
  obj.traverse((child) => {
    child.userData.partKey = partKey;
    child.userData.partLabel = label;
    child.userData.partRole = role;
  });
}

function createBeveledBoxGeo(
  w: number,
  h: number,
  d: number,
  bevel = 0.045,
  bevelSegments = 2
): THREE.BufferGeometry {
  const bw = Math.max(0.05, w - bevel * 2);
  const bh = Math.max(0.05, h - bevel * 2);
  const bd = Math.max(0.05, d - bevel * 2);
  const shape = new THREE.Shape();
  shape.moveTo(-bw / 2, -bh / 2);
  shape.lineTo(bw / 2, -bh / 2);
  shape.lineTo(bw / 2, bh / 2);
  shape.lineTo(-bw / 2, bh / 2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: bd,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
  });
  geo.center();
  return geo;
}

function addEdgeHighlight(
  mesh: THREE.Mesh,
  lineMat: THREE.LineBasicMaterial,
  geometries: THREE.BufferGeometry[],
  thresholdAngle = 28
) {
  const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  geometries.push(edgesGeo);
  const lines = new THREE.LineSegments(edgesGeo, lineMat);
  lines.raycast = () => {};
  mesh.add(lines);
}

function addBoltCluster(
  parent: THREE.Group,
  mat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  positions: Array<[number, number, number]>,
  radius = 0.045,
  height = 0.06,
  segments = 6
) {
  if (positions.length === 0) return;
  const boltGeo = new THREE.CylinderGeometry(radius, radius, height, segments);
  geometries.push(boltGeo);
  const inst = new THREE.InstancedMesh(boltGeo, mat, positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

function addContactShadow(
  parent: THREE.Group,
  mats: MaterialBundle,
  x: number,
  y: number,
  z: number,
  rx: number,
  rz: number,
  geometries: THREE.BufferGeometry[]
) {
  const geo = new THREE.PlaneGeometry(rx, rz);
  geo.rotateX(-Math.PI / 2);
  geometries.push(geo);
  const shadow = new THREE.Mesh(geo, mats.contactShadow);
  shadow.position.set(x, y, z);
  shadow.renderOrder = 1;
  shadow.raycast = () => {};
  parent.add(shadow);
}

function buildOutdoorPerimeterTrees(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  positions: Array<[number, number, number]>,
  isMobile = false
): THREE.Group {
  const group = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.4, isMobile ? 6 : 8);
  trunkGeo.translate(0, 0.7, 0);
  const crownGeo = new THREE.ConeGeometry(0.95, 2.5, isMobile ? 6 : 9);
  crownGeo.translate(0, 2.35, 0);
  geometries.push(trunkGeo, crownGeo);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.timber, positions.length);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, positions.length);
  crownInst.castShadow = !isMobile;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  positions.forEach(([x, y, z], idx) => {
    const scale = 0.85 + ((idx * 37) % 30) / 100;
    dummy.position.set(x, y, z);
    dummy.rotation.y = (idx * 1.1) % (Math.PI * 2);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    crownInst.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.35 + ((idx % 5) - 2) * 0.015, 0.28, 0.28 + (idx % 3) * 0.03);
    crownInst.setColorAt(idx, tint);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();

  group.userData.extraMaterial = crownMat;
  group.add(trunkInst, crownInst);
  return group;
}

function buildCableBridge(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.cable_bridge;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 16;
  const bevelSeg = isMobile ? 1 : 2;

  // Terrain & River channel (static environmental context)
  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(76, 76);
  groundGeo.rotateX(-Math.PI / 2);
  geometries.push(groundGeo);
  const groundMesh = new THREE.Mesh(groundGeo, mats.terrain);
  groundMesh.receiveShadow = true;
  terrainGroup.add(groundMesh);

  const riverGeo = new THREE.BoxGeometry(15, 0.08, 76);
  geometries.push(riverGeo);
  const riverMesh = new THREE.Mesh(riverGeo, mats.water);
  riverMesh.position.set(0, 0.04, 0);
  riverMesh.receiveShadow = true;
  terrainGroup.add(riverMesh);

  const bankGeo = new THREE.BoxGeometry(30.5, 0.35, 76);
  geometries.push(bankGeo);
  const leftBank = new THREE.Mesh(bankGeo, mats.gravel);
  leftBank.position.set(-22.75, 0.175, 0);
  leftBank.receiveShadow = true;
  const rightBank = new THREE.Mesh(bankGeo, mats.gravel);
  rightBank.position.set(22.75, 0.175, 0);
  rightBank.receiveShadow = true;
  terrainGroup.add(leftBank, rightBank);

  const trees = buildOutdoorPerimeterTrees(
    mats,
    geometries,
    [
      [-16, 0.35, -10],
      [-19, 0.35, 8],
      [-23, 0.35, -14],
      [-15, 0.35, 13],
      [16, 0.35, -9],
      [20, 0.35, 11],
      [22, 0.35, -13],
      [15, 0.35, 14],
    ],
    isMobile
  );
  terrainGroup.add(trees);
  root.add(terrainGroup);

  // 1. Piers & Caissons (beveled footings, cutwater collars, bearings)
  const piersGroup = new THREE.Group();
  const footingGeo = createBeveledBoxGeo(2.8, 0.72, 5.6, 0.06, bevelSeg);
  const pierColGeo = new THREE.CylinderGeometry(0.42, 0.56, 2.7, seg);
  const pierCapGeo = createBeveledBoxGeo(1.6, 0.58, 4.7, 0.05, bevelSeg);
  const bearingGeo = new THREE.BoxGeometry(0.55, 0.18, 0.55);
  const abutmentGeo = createBeveledBoxGeo(2.3, 3.25, 4.9, 0.06, bevelSeg);
  geometries.push(footingGeo, pierColGeo, pierCapGeo, bearingGeo, abutmentGeo);

  [-6.2, 6.2].forEach((px) => {
    const footing = new THREE.Mesh(footingGeo, mats.concrete);
    footing.position.set(px, 0.36, 0);
    footing.castShadow = true;
    footing.receiveShadow = true;
    addEdgeHighlight(footing, mats.edgeDark, geometries);
    piersGroup.add(footing);

    [-1.4, 1.4].forEach((pz) => {
      const col = new THREE.Mesh(pierColGeo, mats.concrete);
      col.position.set(px, 2.05, pz);
      col.castShadow = true;
      piersGroup.add(col);
    });

    const cap = new THREE.Mesh(pierCapGeo, mats.concrete);
    cap.position.set(px, 3.45, 0);
    cap.castShadow = true;
    addEdgeHighlight(cap, mats.edgeDark, geometries);
    piersGroup.add(cap);

    [-1.6, 1.6].forEach((bz) => {
      const brg = new THREE.Mesh(bearingGeo, mats.steel);
      brg.position.set(px, 3.75, bz);
      piersGroup.add(brg);
    });

    addContactShadow(piersGroup, mats, px, 0.09, 0, 4.4, 7.0, geometries);
  });

  [-14.5, 14.5].forEach((ax) => {
    const abut = new THREE.Mesh(abutmentGeo, mats.concrete);
    abut.position.set(ax, 1.95, 0);
    abut.castShadow = true;
    abut.receiveShadow = true;
    addEdgeHighlight(abut, mats.edgeDark, geometries);
    piersGroup.add(abut);
    addContactShadow(piersGroup, mats, ax, 0.36, 0, 3.6, 6.0, geometries);
  });

  tagPart(piersGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.piers = piersGroup;
  baseOffsets.piers = piersGroup.position.clone();
  interactables.push(piersGroup);
  root.add(piersGroup);

  // 2. Composite Box Deck + edge fairings + median barrier + stay anchor blisters
  const deckGroup = new THREE.Group();
  const deckSlabGeo = createBeveledBoxGeo(31.2, 0.48, 4.24, 0.04, bevelSeg);
  const wearingGeo = new THREE.BoxGeometry(31.1, 0.06, 3.5);
  const medianGeo = new THREE.BoxGeometry(31.0, 0.22, 0.16);
  const girderGeo = new THREE.BoxGeometry(31.0, 0.35, 0.24);
  const crossRibGeo = new THREE.BoxGeometry(0.18, 0.32, 3.6);
  const railingPostGeo = new THREE.BoxGeometry(0.08, 0.55, 0.08);
  const blisterGeo = new THREE.BoxGeometry(0.32, 0.24, 0.24);
  geometries.push(
    deckSlabGeo,
    wearingGeo,
    medianGeo,
    girderGeo,
    crossRibGeo,
    railingPostGeo,
    blisterGeo
  );

  const deckSlab = new THREE.Mesh(deckSlabGeo, mats.concrete);
  deckSlab.position.set(0, 3.95, 0);
  deckSlab.castShadow = true;
  deckSlab.receiveShadow = true;
  addEdgeHighlight(deckSlab, mats.edgeDark, geometries);

  const roadSurface = new THREE.Mesh(wearingGeo, mats.asphalt);
  roadSurface.position.set(0, 4.22, 0);
  roadSurface.receiveShadow = true;

  const median = new THREE.Mesh(medianGeo, mats.concrete);
  median.position.set(0, 4.34, 0);

  const girderFront = new THREE.Mesh(girderGeo, mats.steel);
  girderFront.position.set(0, 3.65, 1.75);
  const girderBack = new THREE.Mesh(girderGeo, mats.steel);
  girderBack.position.set(0, 3.65, -1.75);

  for (let x = -12; x <= 12; x += 3) {
    const rib = new THREE.Mesh(crossRibGeo, mats.steel);
    rib.position.set(x, 3.64, 0);
    deckGroup.add(rib);
  }

  const postCount = 44;
  const postsInst = new THREE.InstancedMesh(railingPostGeo, mats.accentSteel, postCount);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < 22; i++) {
    const x = -14.7 + i * 1.4;
    for (const z of [-1.95, 1.95]) {
      dummy.position.set(x, 4.48, z);
      dummy.updateMatrix();
      postsInst.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  postsInst.instanceMatrix.needsUpdate = true;
  postsInst.computeBoundingSphere();

  const railBarGeo = new THREE.BoxGeometry(31.0, 0.07, 0.07);
  geometries.push(railBarGeo);
  const railFront = new THREE.Mesh(railBarGeo, mats.accentSteel);
  railFront.position.set(0, 4.72, 1.95);
  const railBack = new THREE.Mesh(railBarGeo, mats.accentSteel);
  railBack.position.set(0, 4.72, -1.95);

  // Stay cable deck anchor blisters
  [-6.2, 6.2].forEach((px) => {
    [-4.8, -3.2, -1.6, 1.6, 3.2, 4.8].forEach((dx) => {
      [-1.88, 1.88].forEach((sz) => {
        const blister = new THREE.Mesh(blisterGeo, mats.steel);
        blister.position.set(px + dx, 4.22, sz);
        deckGroup.add(blister);
      });
    });
  });

  deckGroup.add(
    deckSlab,
    roadSurface,
    median,
    girderFront,
    girderBack,
    postsInst,
    railFront,
    railBack
  );
  tagPart(deckGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.deck = deckGroup;
  baseOffsets.deck = deckGroup.position.clone();
  interactables.push(deckGroup);
  root.add(deckGroup);

  // 3. Twin A-Frame Pylons (beveled extrusions + anchor saddle head + damper struts)
  const pylonsGroup = new THREE.Group();
  const pylonShape = new THREE.Shape();
  pylonShape.moveTo(-0.42, 0);
  pylonShape.lineTo(0.42, 0);
  pylonShape.lineTo(0.24, 6.4);
  pylonShape.lineTo(-0.24, 6.4);
  pylonShape.closePath();

  const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: bevelSeg,
  });
  pylonGeo.center();
  const crossBeamGeo = createBeveledBoxGeo(0.64, 0.44, 4.2, 0.04, bevelSeg);
  const anchorHeadGeo = createBeveledBoxGeo(0.95, 1.35, 0.78, 0.05, bevelSeg);
  const spireGeo = new THREE.CylinderGeometry(0.06, 0.14, 0.85, 8);
  geometries.push(pylonGeo, crossBeamGeo, anchorHeadGeo, spireGeo);

  [-6.2, 6.2].forEach((px) => {
    const legF = new THREE.Mesh(pylonGeo, mats.concrete);
    legF.position.set(px, 6.9, 1.85);
    legF.rotation.x = -0.11;
    legF.castShadow = true;
    addEdgeHighlight(legF, mats.edgeDark, geometries);

    const legB = new THREE.Mesh(pylonGeo, mats.concrete);
    legB.position.set(px, 6.9, -1.85);
    legB.rotation.x = 0.11;
    legB.castShadow = true;
    addEdgeHighlight(legB, mats.edgeDark, geometries);

    const crossLow = new THREE.Mesh(crossBeamGeo, mats.accentSteel);
    crossLow.position.set(px, 6.8, 0);
    const crossTop = new THREE.Mesh(crossBeamGeo, mats.accentSteel);
    crossTop.position.set(px, 9.6, 0);
    crossTop.scale.set(1, 1, 0.72);

    const head = new THREE.Mesh(anchorHeadGeo, mats.steel);
    head.position.set(px, 9.8, 0);
    addEdgeHighlight(head, mats.edgeLight, geometries);

    const spire = new THREE.Mesh(spireGeo, mats.accentSteel);
    spire.position.set(px, 10.85, 0);

    pylonsGroup.add(legF, legB, crossLow, crossTop, head, spire);
  });

  tagPart(pylonsGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.pylons = pylonsGroup;
  baseOffsets.pylons = pylonsGroup.position.clone();
  interactables.push(pylonsGroup);
  root.add(pylonsGroup);

  // 4. Semi-Fan Stay Cables + stainless anchor sockets at deck & pylon
  const cablesGroup = new THREE.Group();
  const startVec = new THREE.Vector3();
  const endVec = new THREE.Vector3();
  const dirVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const socketGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.32, isMobile ? 6 : 8);
  geometries.push(socketGeo);

  [-6.2, 6.2].forEach((px) => {
    const deckTargets = [-4.8, -3.2, -1.6, 1.6, 3.2, 4.8];
    deckTargets.forEach((dx, idx) => {
      const anchorY = 8.4 + (idx % 3) * 0.55;
      for (const sideZ of [-1.85, 1.85]) {
        startVec.set(px, anchorY, sideZ * 0.78);
        endVec.set(px + dx, 4.24, sideZ);
        dirVec.subVectors(endVec, startVec);
        const len = dirVec.length();
        const normDir = dirVec.clone().normalize();
        const cableGeo = new THREE.CylinderGeometry(0.036, 0.036, len, isMobile ? 5 : 7);
        geometries.push(cableGeo);
        const cableMesh = new THREE.Mesh(cableGeo, mats.cable);
        cableMesh.position.copy(startVec).addScaledVector(dirVec, 0.5);
        cableMesh.quaternion.setFromUnitVectors(upVec, normDir);
        cableMesh.castShadow = !isMobile;
        cablesGroup.add(cableMesh);

        // Lower deck anchor socket collar + upper pylon collar
        const deckSocket = new THREE.Mesh(socketGeo, mats.accentSteel);
        deckSocket.position.copy(endVec).addScaledVector(normDir, -0.22);
        deckSocket.quaternion.copy(cableMesh.quaternion);
        cablesGroup.add(deckSocket);

        const pylonSocket = new THREE.Mesh(socketGeo, mats.steel);
        pylonSocket.position.copy(startVec).addScaledVector(normDir, 0.22);
        pylonSocket.quaternion.copy(cableMesh.quaternion);
        cablesGroup.add(pylonSocket);
      }
    });
  });

  tagPart(cablesGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.cables = cablesGroup;
  baseOffsets.cables = cablesGroup.position.clone();
  interactables.push(cablesGroup);
  root.add(cablesGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      const extra = trees.userData.extraMaterial as THREE.Material | undefined;
      extra?.dispose();
    },
  };
}

function buildMomentFrame(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.moment_frame;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  // Ground pad
  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(72, 72);
  groundGeo.rotateX(-Math.PI / 2);
  geometries.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);

  const trees = buildOutdoorPerimeterTrees(
    mats,
    geometries,
    [
      [-11, 0, -9],
      [-13, 0, 5],
      [12, 0, -8],
      [11, 0, 9],
      [-6, 0, 12],
      [7, 0, -12],
    ],
    isMobile
  );
  terrainGroup.add(trees);
  root.add(terrainGroup);

  // 1. Mat Foundation & Core Base (beveled slab + architectural concrete reveal core)
  const foundationGroup = new THREE.Group();
  const matGeo = createBeveledBoxGeo(10.8, 0.68, 8.8, 0.06, bevelSeg);
  const coreGeo = createBeveledBoxGeo(2.6, 9.6, 2.4, 0.04, bevelSeg);
  geometries.push(matGeo, coreGeo);

  const matMesh = new THREE.Mesh(matGeo, mats.concrete);
  matMesh.position.set(0, 0.34, 0);
  matMesh.castShadow = true;
  matMesh.receiveShadow = true;
  addEdgeHighlight(matMesh, mats.edgeDark, geometries);

  const coreMesh = new THREE.Mesh(coreGeo, mats.concrete);
  coreMesh.position.set(0, 5.1, 0);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  addEdgeHighlight(coreMesh, mats.edgeDark, geometries);

  addContactShadow(foundationGroup, mats, 0, 0.02, 0, 14.0, 12.0, geometries);
  foundationGroup.add(matMesh, coreMesh);

  tagPart(foundationGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.foundation = foundationGroup;
  baseOffsets.foundation = foundationGroup.position.clone();
  interactables.push(foundationGroup);
  root.add(foundationGroup);

  // 2. Steel Moment Frame (wide-flange columns, baseplates, bolt clusters, X-bracing & gussets)
  const frameGroup = new THREE.Group();
  const colGeo = new THREE.BoxGeometry(0.32, 9.5, 0.32);
  const basePlateGeo = createBeveledBoxGeo(0.72, 0.1, 0.72, 0.02, 1);
  const beamXGeo = new THREE.BoxGeometry(9.2, 0.34, 0.24);
  const beamZGeo = new THREE.BoxGeometry(0.24, 0.34, 7.2);
  const gussetGeo = new THREE.BoxGeometry(0.52, 0.52, 0.44);
  geometries.push(colGeo, basePlateGeo, beamXGeo, beamZGeo, gussetGeo);

  const colXs = [-4.4, 0, 4.4];
  const colZs = [-3.4, 3.4];
  const baseBoltPositions: Array<[number, number, number]> = [];
  const jointBoltPositions: Array<[number, number, number]> = [];

  colXs.forEach((cx) => {
    colZs.forEach((cz) => {
      const col = new THREE.Mesh(colGeo, mats.steel);
      col.position.set(cx, 5.4, cz);
      col.castShadow = true;
      frameGroup.add(col);

      const bp = new THREE.Mesh(basePlateGeo, mats.accentSteel);
      bp.position.set(cx, 0.72, cz);
      frameGroup.add(bp);

      for (const bx of [-0.24, 0.24]) {
        for (const bz of [-0.24, 0.24]) {
          baseBoltPositions.push([cx + bx, 0.79, cz + bz]);
        }
      }
    });
  });

  const levelYs = [2.8, 5.1, 7.4, 9.7];
  const gussetMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  levelYs.forEach((ly) => {
    colZs.forEach((cz) => {
      const bx = new THREE.Mesh(beamXGeo, mats.steel);
      bx.position.set(0, ly, cz);
      bx.castShadow = true;
      frameGroup.add(bx);
    });
    colXs.forEach((cx) => {
      const bz = new THREE.Mesh(beamZGeo, mats.steel);
      bz.position.set(cx, ly, 0);
      bz.castShadow = true;
      frameGroup.add(bz);
    });
    colXs.forEach((cx) => {
      colZs.forEach((cz) => {
        dummy.position.set(cx, ly, cz);
        dummy.updateMatrix();
        gussetMatrices.push(dummy.matrix.clone());
        jointBoltPositions.push(
          [cx - 0.14, ly + 0.12, cz + (cz > 0 ? 0.23 : -0.23)],
          [cx + 0.14, ly + 0.12, cz + (cz > 0 ? 0.23 : -0.23)],
          [cx - 0.14, ly - 0.12, cz + (cz > 0 ? 0.23 : -0.23)],
          [cx + 0.14, ly - 0.12, cz + (cz > 0 ? 0.23 : -0.23)]
        );
      });
    });
  });

  // Eccentric seismic X-bracing on end bays
  [-4.4, 4.4].forEach((bx) => {
    addMemberBetween(
      frameGroup,
      mats.accentSteel,
      geometries,
      new THREE.Vector3(bx, 0.75, -3.4),
      new THREE.Vector3(bx, 5.1, 3.4),
      0.14
    );
    addMemberBetween(
      frameGroup,
      mats.accentSteel,
      geometries,
      new THREE.Vector3(bx, 0.75, 3.4),
      new THREE.Vector3(bx, 5.1, -3.4),
      0.14
    );
  });

  const gussets = new THREE.InstancedMesh(gussetGeo, mats.accentSteel, gussetMatrices.length);
  gussetMatrices.forEach((m, i) => gussets.setMatrixAt(i, m));
  gussets.instanceMatrix.needsUpdate = true;
  gussets.computeBoundingSphere();
  frameGroup.add(gussets);

  addBoltCluster(frameGroup, mats.cable, geometries, baseBoltPositions, 0.04, 0.07);
  addBoltCluster(frameGroup, mats.cable, geometries, jointBoltPositions, 0.032, 0.05);

  tagPart(frameGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.frame = frameGroup;
  baseOffsets.frame = frameGroup.position.clone();
  interactables.push(frameGroup);
  root.add(frameGroup);

  // 3. Composite Floor Diaphragms (beveled concrete slabs + crisp edge lines)
  const slabsGroup = new THREE.Group();
  const slabGeo = createBeveledBoxGeo(9.6, 0.24, 7.6, 0.03, bevelSeg);
  geometries.push(slabGeo);
  levelYs.forEach((ly) => {
    const slab = new THREE.Mesh(slabGeo, mats.concrete);
    slab.position.set(0, ly + 0.28, 0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    addEdgeHighlight(slab, mats.edgeDark, geometries);
    slabsGroup.add(slab);
  });

  tagPart(slabsGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.slabs = slabsGroup;
  baseOffsets.slabs = slabsGroup.position.clone();
  interactables.push(slabsGroup);
  root.add(slabsGroup);

  // 4. Glazing, Curtain Wall Mullions & Solar Canopy
  const facadeGroup = new THREE.Group();
  const glassFrontGeo = new THREE.BoxGeometry(8.9, 8.9, 0.08);
  const glassSideGeo = new THREE.BoxGeometry(0.08, 8.9, 6.9);
  const louverGeo = createBeveledBoxGeo(9.8, 0.12, 0.36, 0.02, 1);
  const mullionGeo = new THREE.BoxGeometry(0.08, 8.9, 0.12);
  geometries.push(glassFrontGeo, glassSideGeo, louverGeo, mullionGeo);

  const gFront = new THREE.Mesh(glassFrontGeo, mats.glass);
  gFront.position.set(0, 5.4, 3.65);
  gFront.renderOrder = 3;
  const gBack = new THREE.Mesh(glassFrontGeo, mats.glass);
  gBack.position.set(0, 5.4, -3.65);
  gBack.renderOrder = 3;
  const gLeft = new THREE.Mesh(glassSideGeo, mats.glass);
  gLeft.position.set(-4.65, 5.4, 0);
  gLeft.renderOrder = 3;
  const gRight = new THREE.Mesh(glassSideGeo, mats.glass);
  gRight.position.set(4.65, 5.4, 0);
  gRight.renderOrder = 3;

  facadeGroup.add(gFront, gBack, gLeft, gRight);

  [-2.2, 2.2].forEach((mx) => {
    [-3.67, 3.67].forEach((mz) => {
      const mul = new THREE.Mesh(mullionGeo, mats.steel);
      mul.position.set(mx, 5.4, mz);
      facadeGroup.add(mul);
    });
  });

  for (let i = -3; i <= 3; i++) {
    const louver = new THREE.Mesh(louverGeo, mats.accentSteel);
    louver.position.set(0, 10.6, i * 1.05);
    louver.rotation.x = 0.25;
    louver.castShadow = true;
    facadeGroup.add(louver);
  }

  tagPart(facadeGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.facade = facadeGroup;
  baseOffsets.facade = facadeGroup.position.clone();
  interactables.push(facadeGroup);
  root.add(facadeGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      const extra = trees.userData.extraMaterial as THREE.Material | undefined;
      extra?.dispose();
    },
  };
}

function buildFoundationCutaway(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.foundation_cutaway;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 16;
  const bevelSeg = isMobile ? 1 : 2;

  // Terrain pad
  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(64, 64);
  groundGeo.rotateX(-Math.PI / 2);
  geometries.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);
  root.add(terrainGroup);

  // 1. Compacted Gravel & French Drain
  const soilGroup = new THREE.Group();
  const gravelBedGeo = createBeveledBoxGeo(9.6, 0.36, 7.6, 0.04, bevelSeg);
  const drainPipeGeo = new THREE.CylinderGeometry(0.16, 0.16, 9.8, seg);
  drainPipeGeo.rotateZ(Math.PI / 2);
  geometries.push(gravelBedGeo, drainPipeGeo);

  const gravelBed = new THREE.Mesh(gravelBedGeo, mats.gravel);
  gravelBed.position.set(0, 0.18, 0);
  gravelBed.receiveShadow = true;

  const pipeFront = new THREE.Mesh(drainPipeGeo, mats.accentSteel);
  pipeFront.position.set(0, 0.28, 4.0);
  const pipeBack = new THREE.Mesh(drainPipeGeo, mats.accentSteel);
  pipeBack.position.set(0, 0.28, -4.0);

  addContactShadow(soilGroup, mats, 0, 0.02, 0, 12.6, 10.6, geometries);
  soilGroup.add(gravelBed, pipeFront, pipeBack);

  tagPart(soilGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.soil_bed = soilGroup;
  baseOffsets.soil_bed = soilGroup.position.clone();
  interactables.push(soilGroup);
  root.add(soilGroup);

  // 2. Belled Concrete Piers + beveled pile cap collars & rebar dowels
  const caissonsGroup = new THREE.Group();
  const bellGeo = new THREE.CylinderGeometry(0.38, 0.72, 0.65, seg);
  const shaftGeo = new THREE.CylinderGeometry(0.32, 0.34, 1.55, seg);
  const capCollarGeo = createBeveledBoxGeo(0.92, 0.24, 0.92, 0.03, bevelSeg);
  const rebarRingGeo = new THREE.TorusGeometry(0.35, 0.028, 6, seg);
  rebarRingGeo.rotateX(Math.PI / 2);
  geometries.push(bellGeo, shaftGeo, capCollarGeo, rebarRingGeo);

  const xs = [-3.8, 0, 3.8];
  const zs = [-2.8, 0, 2.8];
  xs.forEach((x) => {
    zs.forEach((z) => {
      const bell = new THREE.Mesh(bellGeo, mats.concrete);
      bell.position.set(x, 0.68, z);
      bell.castShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, mats.concrete);
      shaft.position.set(x, 1.75, z);
      shaft.castShadow = true;

      const collar = new THREE.Mesh(capCollarGeo, mats.concrete);
      collar.position.set(x, 2.42, z);
      addEdgeHighlight(collar, mats.edgeDark, geometries);

      const hoop = new THREE.Mesh(rebarRingGeo, mats.rebar);
      hoop.position.set(x, 1.45, z);

      caissonsGroup.add(bell, shaft, collar, hoop);
    });
  });

  tagPart(caissonsGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.caissons = caissonsGroup;
  baseOffsets.caissons = caissonsGroup.position.clone();
  interactables.push(caissonsGroup);
  root.add(caissonsGroup);

  // 3. Reinforced Grade Beams + Instanced Stirrups
  const beamGroup = new THREE.Group();
  const perimeterXGeo = createBeveledBoxGeo(8.2, 0.56, 0.44, 0.035, bevelSeg);
  const perimeterZGeo = createBeveledBoxGeo(0.44, 0.56, 6.2, 0.035, bevelSeg);
  const stirrupGeo = new THREE.BoxGeometry(0.06, 0.64, 0.52);
  geometries.push(perimeterXGeo, perimeterZGeo, stirrupGeo);

  [-2.8, 0, 2.8].forEach((z) => {
    const bx = new THREE.Mesh(perimeterXGeo, mats.concrete);
    bx.position.set(0, 2.75, z);
    bx.castShadow = true;
    addEdgeHighlight(bx, mats.edgeDark, geometries);
    beamGroup.add(bx);
  });
  [-3.8, 0, 3.8].forEach((x) => {
    const bz = new THREE.Mesh(perimeterZGeo, mats.concrete);
    bz.position.set(x, 2.75, 0);
    bz.castShadow = true;
    addEdgeHighlight(bz, mats.edgeDark, geometries);
    beamGroup.add(bz);
  });

  const stirrupCount = 24;
  const stirrups = new THREE.InstancedMesh(stirrupGeo, mats.rebar, stirrupCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stirrupCount; i++) {
    dummy.position.set(-3.45 + i * 0.3, 2.78, 2.8);
    dummy.updateMatrix();
    stirrups.setMatrixAt(i, dummy.matrix);
  }
  stirrups.instanceMatrix.needsUpdate = true;
  stirrups.computeBoundingSphere();
  beamGroup.add(stirrups);

  tagPart(beamGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.grade_beams = beamGroup;
  baseOffsets.grade_beams = beamGroup.position.clone();
  interactables.push(beamGroup);
  root.add(beamGroup);

  // 4. Sill Plate & Structural Framing
  const framingGroup = new THREE.Group();
  const joistGeo = new THREE.BoxGeometry(0.14, 0.32, 6.0);
  const rimGeo = new THREE.BoxGeometry(8.2, 0.32, 0.16);
  const subfloorGeo = createBeveledBoxGeo(8.1, 0.12, 5.9, 0.02, 1);
  geometries.push(joistGeo, rimGeo, subfloorGeo);

  for (let i = 0; i < 11; i++) {
    const jx = -3.8 + i * 0.76;
    const joist = new THREE.Mesh(joistGeo, mats.timber);
    joist.position.set(jx, 3.24, 0);
    joist.castShadow = true;
    framingGroup.add(joist);
  }

  [-2.92, 2.92].forEach((z) => {
    const rim = new THREE.Mesh(rimGeo, mats.timber);
    rim.position.set(0, 3.24, z);
    framingGroup.add(rim);
  });

  const subfloor = new THREE.Mesh(subfloorGeo, mats.timber);
  subfloor.position.set(-1.4, 3.46, 0);
  subfloor.castShadow = true;
  subfloor.receiveShadow = true;
  subfloor.scale.set(0.65, 1, 1);
  framingGroup.add(subfloor);

  tagPart(framingGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.deck_framing = framingGroup;
  baseOffsets.deck_framing = framingGroup.position.clone();
  interactables.push(framingGroup);
  root.add(framingGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function addMemberBetween(
  parent: THREE.Group,
  material: THREE.Material,
  geometries: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number,
  castShadow = true
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.001) return;
  const geo = new THREE.BoxGeometry(thickness, len, thickness);
  geometries.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = castShadow;
  parent.add(mesh);
}

function buildRetentionWall(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.retention_wall;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  const retainedEarthGeo = new THREE.BoxGeometry(15.5, 4.8, 6.5);
  geometries.push(groundGeo, retainedEarthGeo);

  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);

  const earth = new THREE.Mesh(retainedEarthGeo, mats.gravel);
  earth.position.set(0, 2.4, -7.2);
  earth.receiveShadow = true;
  terrainGroup.add(earth);
  root.add(terrainGroup);

  const baseGroup = new THREE.Group();
  const mudSlabGeo = createBeveledBoxGeo(15.5, 0.45, 9.5, 0.04, bevelSeg);
  const sumpGeo = new THREE.BoxGeometry(2.4, 0.2, 2.4);
  geometries.push(mudSlabGeo, sumpGeo);

  const mud = new THREE.Mesh(mudSlabGeo, mats.concrete);
  mud.position.set(0, 0.225, 0.8);
  mud.receiveShadow = true;
  baseGroup.add(mud);

  const sump = new THREE.Mesh(sumpGeo, mats.water);
  sump.position.set(4.5, 0.48, 3.2);
  baseGroup.add(sump);

  tagPart(baseGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.excavation_base = baseGroup;
  baseOffsets.excavation_base = baseGroup.position.clone();
  interactables.push(baseGroup);
  root.add(baseGroup);

  const wallGroup = new THREE.Group();
  const panelGeo = createBeveledBoxGeo(2.45, 5.4, 0.85, 0.04, bevelSeg);
  const capBeamGeo = createBeveledBoxGeo(15.7, 0.56, 1.15, 0.045, bevelSeg);
  geometries.push(panelGeo, capBeamGeo);

  for (let i = -3; i <= 3; i++) {
    const panel = new THREE.Mesh(panelGeo, mats.concrete);
    panel.position.set(i * 2.52, 2.7, -3.5);
    panel.castShadow = true;
    panel.receiveShadow = true;
    addEdgeHighlight(panel, mats.edgeDark, geometries);
    wallGroup.add(panel);
  }
  const capBeam = new THREE.Mesh(capBeamGeo, mats.concrete);
  capBeam.position.set(0, 5.55, -3.5);
  capBeam.castShadow = true;
  addEdgeHighlight(capBeam, mats.edgeDark, geometries);
  wallGroup.add(capBeam);
  addContactShadow(wallGroup, mats, 0, 0.46, -3.5, 16, 2.2, geometries);

  tagPart(wallGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.slurry_wall = wallGroup;
  baseOffsets.slurry_wall = wallGroup.position.clone();
  interactables.push(wallGroup);
  root.add(wallGroup);

  const anchorGroup = new THREE.Group();
  const plateGeo = createBeveledBoxGeo(0.48, 0.48, 0.18, 0.025, 1);
  const coneHeadGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.22, isMobile ? 8 : 12);
  coneHeadGeo.rotateX(Math.PI / 2);
  geometries.push(plateGeo, coneHeadGeo);

  [2.0, 4.0].forEach((ay) => {
    [-5.0, -2.5, 0, 2.5, 5.0].forEach((ax) => {
      const start = new THREE.Vector3(ax, ay, -3.0);
      const end = new THREE.Vector3(ax, ay - 2.2, -9.2);
      addMemberBetween(anchorGroup, mats.rebar, geometries, start, end, 0.14);

      const plate = new THREE.Mesh(plateGeo, mats.accentSteel);
      plate.position.set(ax, ay, -2.92);
      plate.castShadow = true;
      anchorGroup.add(plate);

      const cone = new THREE.Mesh(coneHeadGeo, mats.cable);
      cone.position.set(ax, ay, -2.76);
      anchorGroup.add(cone);
    });
  });

  tagPart(anchorGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.ground_anchors = anchorGroup;
  baseOffsets.ground_anchors = anchorGroup.position.clone();
  interactables.push(anchorGroup);
  root.add(anchorGroup);

  const waleGroup = new THREE.Group();
  const waleGeo = createBeveledBoxGeo(15.4, 0.42, 0.42, 0.03, 1);
  geometries.push(waleGeo);

  [2.0, 4.0].forEach((wy) => {
    const wale = new THREE.Mesh(waleGeo, mats.steel);
    wale.position.set(0, wy, -2.95);
    wale.castShadow = true;
    addEdgeHighlight(wale, mats.edgeLight, geometries);
    waleGroup.add(wale);
  });

  [-5.2, 5.2].forEach((rx) => {
    addMemberBetween(
      waleGroup,
      mats.accentSteel,
      geometries,
      new THREE.Vector3(rx, 4.0, -2.9),
      new THREE.Vector3(rx, 0.45, 2.5),
      0.28
    );
  });

  tagPart(waleGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.wale_beams = waleGroup;
  baseOffsets.wale_beams = waleGroup.position.clone();
  interactables.push(waleGroup);
  root.add(waleGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildSteelTruss(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.steel_truss;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(66, 66);
  groundGeo.rotateX(-Math.PI / 2);
  const riverGeo = new THREE.BoxGeometry(18, 0.1, 66);
  geometries.push(groundGeo, riverGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);
  const river = new THREE.Mesh(riverGeo, mats.water);
  river.position.set(0, 0.04, 0);
  terrainGroup.add(river);
  root.add(terrainGroup);

  const abutGroup = new THREE.Group();
  const abutGeo = createBeveledBoxGeo(3.6, 3.6, 6.2, 0.06, bevelSeg);
  const wingGeo = createBeveledBoxGeo(2.2, 2.6, 0.6, 0.04, bevelSeg);
  const bearingGeo = new THREE.BoxGeometry(0.9, 0.35, 0.9);
  geometries.push(abutGeo, wingGeo, bearingGeo);

  [-11.8, 11.8].forEach((x) => {
    const ab = new THREE.Mesh(abutGeo, mats.concrete);
    ab.position.set(x, 1.8, 0);
    ab.castShadow = true;
    ab.receiveShadow = true;
    addEdgeHighlight(ab, mats.edgeDark, geometries);
    abutGroup.add(ab);

    [-3.1, 3.1].forEach((wz) => {
      const wing = new THREE.Mesh(wingGeo, mats.concrete);
      wing.position.set(x + (x < 0 ? -1.4 : 1.4), 1.3, wz);
      wing.castShadow = true;
      abutGroup.add(wing);

      const brg = new THREE.Mesh(bearingGeo, mats.steel);
      brg.position.set(x + (x < 0 ? 1.1 : -1.1), 3.72, wz * 0.72);
      abutGroup.add(brg);
    });
    addContactShadow(abutGroup, mats, x, 0.06, 0, 5.4, 8.0, geometries);
  });

  tagPart(abutGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.abutments = abutGroup;
  baseOffsets.abutments = abutGroup.position.clone();
  interactables.push(abutGroup);
  root.add(abutGroup);

  const chordGroup = new THREE.Group();
  const botGeo = createBeveledBoxGeo(22.4, 0.42, 0.42, 0.03, 1);
  const topGeo = createBeveledBoxGeo(16.2, 0.42, 0.42, 0.03, 1);
  geometries.push(botGeo, topGeo);

  [-2.35, 2.35].forEach((z) => {
    const bot = new THREE.Mesh(botGeo, mats.steel);
    bot.position.set(0, 3.9, z);
    bot.castShadow = true;
    const top = new THREE.Mesh(topGeo, mats.steel);
    top.position.set(0, 7.9, z);
    top.castShadow = true;
    chordGroup.add(bot, top);
  });

  tagPart(chordGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.bottom_chord = chordGroup;
  baseOffsets.bottom_chord = chordGroup.position.clone();
  interactables.push(chordGroup);
  root.add(chordGroup);

  const webGroup = new THREE.Group();
  const xs = [-11, -8, -4, 0, 4, 8, 11];
  const topYs = [3.9, 7.9, 7.9, 7.9, 7.9, 7.9, 3.9];
  const gussetNodeGeo = createBeveledBoxGeo(0.75, 0.65, 0.52, 0.025, 1);
  geometries.push(gussetNodeGeo);
  const boltPositions: Array<[number, number, number]> = [];

  [-2.35, 2.35].forEach((z) => {
    for (let i = 0; i < xs.length; i++) {
      // Gusset plates + bolts at bottom chord nodes
      const gBot = new THREE.Mesh(gussetNodeGeo, mats.steel);
      gBot.position.set(xs[i], 3.9, z);
      webGroup.add(gBot);
      const zFace = z > 0 ? z + 0.26 : z - 0.26;
      boltPositions.push(
        [xs[i] - 0.2, 3.9 + 0.14, zFace],
        [xs[i] + 0.2, 3.9 + 0.14, zFace],
        [xs[i] - 0.2, 3.9 - 0.14, zFace],
        [xs[i] + 0.2, 3.9 - 0.14, zFace]
      );

      if (i > 0 && i < xs.length - 1) {
        addMemberBetween(
          webGroup,
          mats.accentSteel,
          geometries,
          new THREE.Vector3(xs[i], 3.9, z),
          new THREE.Vector3(xs[i], topYs[i], z),
          0.22
        );
        const gTop = new THREE.Mesh(gussetNodeGeo, mats.steel);
        gTop.position.set(xs[i], topYs[i], z);
        webGroup.add(gTop);
        boltPositions.push(
          [xs[i] - 0.2, topYs[i] + 0.14, zFace],
          [xs[i] + 0.2, topYs[i] + 0.14, zFace],
          [xs[i] - 0.2, topYs[i] - 0.14, zFace],
          [xs[i] + 0.2, topYs[i] - 0.14, zFace]
        );
      }
      if (i < xs.length - 1) {
        if (i === 0 || i === xs.length - 2) {
          addMemberBetween(
            webGroup,
            mats.steel,
            geometries,
            new THREE.Vector3(xs[i], topYs[i], z),
            new THREE.Vector3(xs[i + 1], topYs[i + 1], z),
            0.36
          );
        } else {
          const fromTop = i <= 2;
          addMemberBetween(
            webGroup,
            mats.accentSteel,
            geometries,
            new THREE.Vector3(xs[i], fromTop ? 7.9 : 3.9, z),
            new THREE.Vector3(xs[i + 1], fromTop ? 3.9 : 7.9, z),
            0.2
          );
        }
      }
    }
  });

  addBoltCluster(webGroup, mats.cable, geometries, boltPositions, 0.036, 0.06);

  [-8, -4, 0, 4, 8].forEach((tx, idx) => {
    addMemberBetween(
      webGroup,
      mats.steel,
      geometries,
      new THREE.Vector3(tx, 7.9, -2.35),
      new THREE.Vector3(tx, 7.9, 2.35),
      0.24
    );
    if (idx < 4) {
      const nextX = [-8, -4, 0, 4, 8][idx + 1];
      addMemberBetween(
        webGroup,
        mats.accentSteel,
        geometries,
        new THREE.Vector3(tx, 7.9, -2.35),
        new THREE.Vector3(nextX, 7.9, 2.35),
        0.12
      );
    }
  });

  tagPart(webGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.web_members = webGroup;
  baseOffsets.web_members = webGroup.position.clone();
  interactables.push(webGroup);
  root.add(webGroup);

  const deckGroup = new THREE.Group();
  const slabGeo = createBeveledBoxGeo(24, 0.36, 4.3, 0.03, bevelSeg);
  const roadGeo = new THREE.BoxGeometry(24, 0.08, 3.6);
  geometries.push(slabGeo, roadGeo);

  const deck = new THREE.Mesh(slabGeo, mats.concrete);
  deck.position.set(0, 3.95, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  addEdgeHighlight(deck, mats.edgeDark, geometries);
  const road = new THREE.Mesh(roadGeo, mats.asphalt);
  road.position.set(0, 4.17, 0);
  deckGroup.add(deck, road);

  tagPart(deckGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.truss_deck = deckGroup;
  baseOffsets.truss_deck = deckGroup.position.clone();
  interactables.push(deckGroup);
  root.add(deckGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildReservoirDam(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.reservoir_dam;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(60, 60);
  groundGeo.rotateX(-Math.PI / 2);
  const reservoirWaterGeo = new THREE.BoxGeometry(16, 4.8, 10);
  geometries.push(groundGeo, reservoirWaterGeo);

  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);

  const water = new THREE.Mesh(reservoirWaterGeo, mats.water);
  water.position.set(0, 2.45, -7.2);
  terrainGroup.add(water);
  root.add(terrainGroup);

  const cutoffGroup = new THREE.Group();
  const rockGeo = createBeveledBoxGeo(21, 0.9, 17, 0.06, bevelSeg);
  const curtainGeo = new THREE.BoxGeometry(18, 1.4, 0.8);
  geometries.push(rockGeo, curtainGeo);

  const rock = new THREE.Mesh(rockGeo, mats.gravel);
  rock.position.set(0, 0.45, 0);
  rock.receiveShadow = true;
  const curtain = new THREE.Mesh(curtainGeo, mats.concrete);
  curtain.position.set(0, 0.3, -1.8);
  cutoffGroup.add(rock, curtain);
  addContactShadow(cutoffGroup, mats, 0, 0.04, 0, 22, 18.5, geometries);

  tagPart(cutoffGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.cutoff_wall = cutoffGroup;
  baseOffsets.cutoff_wall = cutoffGroup.position.clone();
  interactables.push(cutoffGroup);
  root.add(cutoffGroup);

  // 2. Gravity Dam Body (extruded sloped trapezoidal profile + chamfered spillway piers)
  const bodyGroup = new THREE.Group();
  const damShape = new THREE.Shape();
  damShape.moveTo(-2.6, 0);
  damShape.lineTo(3.2, 0);
  damShape.lineTo(0.8, 5.6);
  damShape.lineTo(-2.6, 5.6);
  damShape.closePath();

  const damGeo = new THREE.ExtrudeGeometry(damShape, {
    depth: 17,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: bevelSeg,
  });
  damGeo.rotateY(Math.PI / 2);
  damGeo.translate(-8.5, 0.9, -0.6);

  const pierWallGeo = createBeveledBoxGeo(0.75, 6.7, 6.2, 0.05, bevelSeg);
  const pierNoseGeo = new THREE.CylinderGeometry(0.36, 0.36, 6.6, isMobile ? 8 : 12);
  geometries.push(damGeo, pierWallGeo, pierNoseGeo);

  const damMesh = new THREE.Mesh(damGeo, mats.concrete);
  damMesh.castShadow = true;
  damMesh.receiveShadow = true;
  addEdgeHighlight(damMesh, mats.edgeDark, geometries);
  bodyGroup.add(damMesh);

  [-8.1, -3.0, 3.0, 8.1].forEach((px) => {
    const pier = new THREE.Mesh(pierWallGeo, mats.concrete);
    pier.position.set(px, 4.25, 0.2);
    pier.castShadow = true;
    addEdgeHighlight(pier, mats.edgeDark, geometries);
    bodyGroup.add(pier);

    const nose = new THREE.Mesh(pierNoseGeo, mats.concrete);
    nose.position.set(px, 4.25, -2.9);
    bodyGroup.add(nose);
  });

  tagPart(bodyGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.gravity_body = bodyGroup;
  baseOffsets.gravity_body = bodyGroup.position.clone();
  interactables.push(bodyGroup);
  root.add(bodyGroup);

  // 3. Ogee Crest Spillway, Curved Radial Tainter Gates + Trunnion Arms & Hoist Deck
  const ogeeGroup = new THREE.Group();
  const gateArcGeo = new THREE.CylinderGeometry(
    1.85,
    1.85,
    5.15,
    isMobile ? 10 : 16,
    1,
    true,
    -0.55,
    1.1
  );
  gateArcGeo.rotateZ(Math.PI / 2);
  const gateMat = mats.accentSteel.clone();
  gateMat.side = THREE.DoubleSide;
  const deckBridgeGeo = createBeveledBoxGeo(17.2, 0.38, 1.8, 0.04, bevelSeg);
  const hoistGeo = new THREE.BoxGeometry(0.45, 0.72, 0.45);
  geometries.push(gateArcGeo, deckBridgeGeo, hoistGeo);

  [-5.5, 0, 5.5].forEach((gx) => {
    const gate = new THREE.Mesh(gateArcGeo, gateMat);
    gate.position.set(gx, 6.45, -1.65);
    gate.rotation.x = Math.PI / 2;
    gate.castShadow = true;
    ogeeGroup.add(gate);

    // Radial trunnion arms
    [-2.1, 2.1].forEach((armOff) => {
      addMemberBetween(
        ogeeGroup,
        mats.steel,
        geometries,
        new THREE.Vector3(gx + armOff, 6.45, 0.25),
        new THREE.Vector3(gx + armOff, 6.55, -1.55),
        0.13
      );
    });

    const hoist = new THREE.Mesh(hoistGeo, mats.steel);
    hoist.position.set(gx, 7.9, -1.0);
    ogeeGroup.add(hoist);
  });
  const crestDeck = new THREE.Mesh(deckBridgeGeo, mats.steel);
  crestDeck.position.set(0, 7.55, -1.0);
  crestDeck.castShadow = true;
  addEdgeHighlight(crestDeck, mats.edgeLight, geometries);
  ogeeGroup.add(crestDeck);

  tagPart(ogeeGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.ogee_spillway = ogeeGroup;
  baseOffsets.ogee_spillway = ogeeGroup.position.clone();
  interactables.push(ogeeGroup);
  root.add(ogeeGroup);

  // 4. Stilling Basin with chute blocks, baffle piers & notched end sill
  const basinGroup = new THREE.Group();
  const aprGeo = createBeveledBoxGeo(17.2, 0.55, 6.8, 0.04, bevelSeg);
  const baffleGeo = createBeveledBoxGeo(0.95, 0.92, 0.88, 0.04, 1);
  const endSillGeo = createBeveledBoxGeo(17.0, 0.68, 0.7, 0.04, 1);
  const tailwaterGeo = new THREE.BoxGeometry(16.2, 0.28, 6.1);
  geometries.push(aprGeo, baffleGeo, endSillGeo, tailwaterGeo);

  const apr = new THREE.Mesh(aprGeo, mats.concrete);
  apr.position.set(0, 1.15, 6.0);
  apr.receiveShadow = true;
  addEdgeHighlight(apr, mats.edgeDark, geometries);
  basinGroup.add(apr);

  const endSill = new THREE.Mesh(endSillGeo, mats.concrete);
  endSill.position.set(0, 1.55, 9.05);
  endSill.castShadow = true;
  basinGroup.add(endSill);

  const tailwater = new THREE.Mesh(tailwaterGeo, mats.water);
  tailwater.position.set(0, 1.52, 6.0);
  basinGroup.add(tailwater);

  [-5.5, -2.7, 0, 2.7, 5.5].forEach((bx) => {
    const baf = new THREE.Mesh(baffleGeo, mats.concrete);
    baf.position.set(bx, 1.75, 5.2);
    baf.castShadow = true;
    basinGroup.add(baf);

    const chute = new THREE.Mesh(baffleGeo, mats.concrete);
    chute.scale.set(0.8, 0.72, 0.9);
    chute.position.set(bx, 1.65, 3.2);
    basinGroup.add(chute);
  });

  tagPart(basinGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.stilling_basin = basinGroup;
  baseOffsets.stilling_basin = basinGroup.position.clone();
  interactables.push(basinGroup);
  root.add(basinGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      gateMat.dispose();
    },
  };
}

function buildSlopeStabilization(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.slope_stabilization;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const subGroup = new THREE.Group();
  const subGeo = createBeveledBoxGeo(18, 0.9, 16, 0.05, bevelSeg);
  const bench1Geo = new THREE.BoxGeometry(15, 2.2, 6.2);
  const bench2Geo = new THREE.BoxGeometry(15, 2.4, 4.4);
  const drainGeo = new THREE.BoxGeometry(15, 0.5, 1.2);
  geometries.push(subGeo, bench1Geo, bench2Geo, drainGeo);

  const sub = new THREE.Mesh(subGeo, mats.terrain);
  sub.position.set(0, 0.45, 0);
  sub.receiveShadow = true;
  const b1 = new THREE.Mesh(bench1Geo, mats.gravel);
  b1.position.set(0, 2.0, -3.5);
  b1.receiveShadow = true;
  const b2 = new THREE.Mesh(bench2Geo, mats.gravel);
  b2.position.set(0, 4.3, -4.4);
  b2.receiveShadow = true;
  const drain = new THREE.Mesh(drainGeo, mats.water);
  drain.position.set(0, 1.0, 2.2);
  subGroup.add(sub, b1, b2, drain);
  addContactShadow(subGroup, mats, 0, 0.02, 0, 19.5, 17.5, geometries);

  tagPart(subGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.stable_subgrade = subGroup;
  baseOffsets.stable_subgrade = subGroup.position.clone();
  interactables.push(subGroup);
  root.add(subGroup);

  const nailsGroup = new THREE.Group();
  const plateGeo = createBeveledBoxGeo(0.42, 0.42, 0.14, 0.02, 1);
  const nutGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.12, 6);
  nutGeo.rotateX(Math.PI / 2);
  geometries.push(plateGeo, nutGeo);

  [1.8, 3.2, 4.6].forEach((ny, rowIdx) => {
    [-5.0, -2.5, 0, 2.5, 5.0].forEach((nx) => {
      const zFront = 0.5 - rowIdx * 0.72;
      addMemberBetween(
        nailsGroup,
        mats.rebar,
        geometries,
        new THREE.Vector3(nx, ny, zFront),
        new THREE.Vector3(nx, ny - 1.2, zFront - 5.2),
        0.13
      );
      const plate = new THREE.Mesh(plateGeo, mats.accentSteel);
      plate.position.set(nx, ny, zFront + 0.15);
      plate.rotation.x = -0.32;
      nailsGroup.add(plate);

      const nut = new THREE.Mesh(nutGeo, mats.cable);
      nut.position.set(nx, ny, zFront + 0.24);
      nut.rotation.x = -0.32;
      nailsGroup.add(nut);
    });
  });

  tagPart(nailsGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.soil_nails = nailsGroup;
  baseOffsets.soil_nails = nailsGroup.position.clone();
  interactables.push(nailsGroup);
  root.add(nailsGroup);

  const meshGroup = new THREE.Group();
  const meshGeo = new THREE.BoxGeometry(14.6, 4.9, 0.08);
  const ribHGeo = new THREE.BoxGeometry(14.6, 0.07, 0.11);
  geometries.push(meshGeo, ribHGeo);
  const mesh = new THREE.Mesh(meshGeo, mats.steel);
  mesh.position.set(0, 3.2, -0.35);
  mesh.rotation.x = -0.32;
  addEdgeHighlight(mesh, mats.edgeLight, geometries);
  meshGroup.add(mesh);

  [1.8, 3.2, 4.6].forEach((ry, idx) => {
    const zPos = 0.2 - idx * 0.6;
    const rib = new THREE.Mesh(ribHGeo, mats.accentSteel);
    rib.position.set(0, ry, zPos);
    meshGroup.add(rib);
  });

  tagPart(meshGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.wire_mesh = meshGroup;
  baseOffsets.wire_mesh = meshGroup.position.clone();
  interactables.push(meshGroup);
  root.add(meshGroup);

  const shotGroup = new THREE.Group();
  const shotGeo = createBeveledBoxGeo(14.8, 5.0, 0.28, 0.03, bevelSeg);
  geometries.push(shotGeo);
  const shot = new THREE.Mesh(shotGeo, mats.concrete);
  shot.position.set(0, 3.2, -0.15);
  shot.rotation.x = -0.32;
  shot.castShadow = true;
  shot.receiveShadow = true;
  addEdgeHighlight(shot, mats.edgeDark, geometries);
  shotGroup.add(shot);

  tagPart(shotGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.shotcrete_facing = shotGroup;
  baseOffsets.shotcrete_facing = shotGroup.position.clone();
  interactables.push(shotGroup);
  root.add(shotGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildTunnelBore(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.tunnel_bore;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 16 : 28;
  const bevelSeg = isMobile ? 1 : 2;

  const groundGroup = new THREE.Group();
  const baseBedGeo = createBeveledBoxGeo(18, 1.0, 14, 0.05, bevelSeg);
  const leftBankGeo = createBeveledBoxGeo(4.5, 6.2, 13.5, 0.05, bevelSeg);
  const topRoadGeo = createBeveledBoxGeo(17.5, 0.5, 13.5, 0.04, bevelSeg);
  const laneGeo = new THREE.BoxGeometry(17.5, 0.08, 4.2);
  geometries.push(baseBedGeo, leftBankGeo, topRoadGeo, laneGeo);

  const bed = new THREE.Mesh(baseBedGeo, mats.gravel);
  bed.position.set(0, 0.5, 0);
  bed.receiveShadow = true;
  groundGroup.add(bed);

  const leftBank = new THREE.Mesh(leftBankGeo, mats.terrain);
  leftBank.position.set(-6.4, 4.1, 0);
  leftBank.receiveShadow = true;
  addEdgeHighlight(leftBank, mats.edgeLight, geometries);
  groundGroup.add(leftBank);

  const topPlaza = new THREE.Mesh(topRoadGeo, mats.concrete);
  topPlaza.position.set(-3.3, 7.6, 0);
  topPlaza.scale.set(0.62, 1, 1);
  topPlaza.castShadow = true;
  addEdgeHighlight(topPlaza, mats.edgeDark, geometries);
  groundGroup.add(topPlaza);

  const roadStrip = new THREE.Mesh(laneGeo, mats.asphalt);
  roadStrip.position.set(-3.3, 7.89, 0);
  roadStrip.scale.set(0.62, 1, 1);
  groundGroup.add(roadStrip);

  tagPart(groundGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.ground_strata = groundGroup;
  baseOffsets.ground_strata = groundGroup.position.clone();
  interactables.push(groundGroup);
  root.add(groundGroup);

  const ringGroup = new THREE.Group();
  const segGeo = new THREE.CylinderGeometry(3.4, 3.4, 1.85, seg, 1, true, -Math.PI * 0.65, Math.PI * 1.3);
  segGeo.rotateX(Math.PI / 2);
  const ribRingGeo = new THREE.TorusGeometry(3.42, 0.09, 6, seg, Math.PI * 1.3);
  ribRingGeo.rotateZ(-Math.PI * 0.15);
  const ringMat = mats.concrete.clone();
  ringMat.side = THREE.DoubleSide;
  geometries.push(segGeo, ribRingGeo);

  [-4.2, -2.1, 0, 2.1, 4.2].forEach((rz) => {
    const ring = new THREE.Mesh(segGeo, ringMat);
    ring.position.set(0, 4.0, rz);
    ring.castShadow = true;
    ring.receiveShadow = true;
    ringGroup.add(ring);

    const flange = new THREE.Mesh(ribRingGeo, mats.steel);
    flange.position.set(0, 4.0, rz + 0.92);
    ringGroup.add(flange);
  });

  tagPart(ringGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.precast_rings = ringGroup;
  baseOffsets.precast_rings = ringGroup.position.clone();
  interactables.push(ringGroup);
  root.add(ringGroup);

  const invertGroup = new THREE.Group();
  const invGeo = createBeveledBoxGeo(5.6, 0.55, 11.4, 0.04, bevelSeg);
  const railGeo = new THREE.BoxGeometry(0.16, 0.16, 11.4);
  geometries.push(invGeo, railGeo);

  const inv = new THREE.Mesh(invGeo, mats.concrete);
  inv.position.set(0, 1.35, 0);
  inv.receiveShadow = true;
  addEdgeHighlight(inv, mats.edgeDark, geometries);
  invertGroup.add(inv);

  [-0.85, 0.85].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, mats.steel);
    rail.position.set(rx, 1.72, 0);
    invertGroup.add(rail);
  });

  tagPart(invertGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.invert_slab = invertGroup;
  baseOffsets.invert_slab = invertGroup.position.clone();
  interactables.push(invertGroup);
  root.add(invertGroup);

  const walkGroup = new THREE.Group();
  const walkGeo = createBeveledBoxGeo(1.1, 0.35, 11.4, 0.03, 1);
  const pipeGeo = new THREE.CylinderGeometry(0.24, 0.24, 11.4, isMobile ? 8 : 12);
  pipeGeo.rotateX(Math.PI / 2);
  const handrailGeo = new THREE.BoxGeometry(0.06, 0.06, 11.4);
  geometries.push(walkGeo, pipeGeo, handrailGeo);

  [-2.2, 2.2].forEach((wx) => {
    const w = new THREE.Mesh(walkGeo, mats.accentSteel);
    w.position.set(wx, 1.9, 0);
    walkGroup.add(w);

    const rail = new THREE.Mesh(handrailGeo, mats.steel);
    rail.position.set(wx > 0 ? 1.75 : -1.75, 2.45, 0);
    walkGroup.add(rail);
  });

  [-1.2, 1.2].forEach((px) => {
    const duct = new THREE.Mesh(pipeGeo, mats.steel);
    duct.position.set(px, 6.2, 0);
    walkGroup.add(duct);
  });

  tagPart(walkGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.walkway_ducts = walkGroup;
  baseOffsets.walkway_ducts = walkGroup.position.clone();
  interactables.push(walkGroup);
  root.add(walkGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      ringMat.dispose();
    },
  };
}

function buildDeepPiles(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.deep_piles;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 18;
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  const bedrockGeo = createBeveledBoxGeo(14.5, 0.85, 14.5, 0.05, bevelSeg);
  const backSoilGeo = createBeveledBoxGeo(15, 5.0, 5.5, 0.05, bevelSeg);
  geometries.push(groundGeo, bedrockGeo, backSoilGeo);

  const groundMesh = new THREE.Mesh(groundGeo, mats.terrain);
  groundMesh.position.y = -5.6;
  groundMesh.receiveShadow = true;
  terrainGroup.add(groundMesh);

  const bedrock = new THREE.Mesh(bedrockGeo, mats.gravel);
  bedrock.position.set(0, -5.2, 0);
  bedrock.receiveShadow = true;
  terrainGroup.add(bedrock);

  const backSoil = new THREE.Mesh(backSoilGeo, mats.gravel);
  backSoil.position.set(0, -2.3, -6.2);
  backSoil.receiveShadow = true;
  terrainGroup.add(backSoil);
  root.add(terrainGroup);

  // 1. Bored Cast-In-Situ Piles extending DOWN from mat slab into bedrock + spiral ties
  const pilesGroup = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(0.44, 0.44, 4.6, seg);
  shaftGeo.translate(0, -2.3, 0);
  const bellGeo = new THREE.CylinderGeometry(0.44, 0.85, 0.9, seg);
  bellGeo.translate(0, -5.05, 0);
  const cageBarGeo = new THREE.CylinderGeometry(0.045, 0.045, 5.2, isMobile ? 6 : 8);
  cageBarGeo.translate(0, -2.1, 0);
  const hoopGeo = new THREE.TorusGeometry(0.42, 0.025, 6, seg);
  hoopGeo.rotateX(Math.PI / 2);
  geometries.push(shaftGeo, bellGeo, cageBarGeo, hoopGeo);

  const pileCoords: Array<[number, number]> = [
    [-3.2, -3.2], [0, -3.2], [3.2, -3.2],
    [-3.2, 0],    [0, 0],    [3.2, 0],
    [-3.2, 3.2],  [0, 3.2],  [3.2, 3.2],
  ];

  pileCoords.forEach(([px, pz]) => {
    const shaft = new THREE.Mesh(shaftGeo, mats.concrete);
    shaft.position.set(px, 0.25, pz);
    shaft.castShadow = true;
    pilesGroup.add(shaft);

    const bell = new THREE.Mesh(bellGeo, mats.concrete);
    bell.position.set(px, 0.25, pz);
    bell.castShadow = true;
    pilesGroup.add(bell);

    [-1.2, -2.6, -3.9].forEach((hy) => {
      const hoop = new THREE.Mesh(hoopGeo, mats.rebar);
      hoop.position.set(px, hy, pz);
      pilesGroup.add(hoop);
    });

    [0, 1.57, 3.14, 4.71].forEach((angle) => {
      const rx = px + Math.cos(angle) * 0.36;
      const rz = pz + Math.sin(angle) * 0.36;
      const rebar = new THREE.Mesh(cageBarGeo, mats.rebar);
      rebar.position.set(rx, 0.35, rz);
      pilesGroup.add(rebar);
    });
  });

  tagPart(pilesGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.bored_piles = pilesGroup;
  baseOffsets.bored_piles = pilesGroup.position.clone();
  interactables.push(pilesGroup);
  root.add(pilesGroup);

  // 2. Reinforced Concrete Mat & Pile Cap + baseplates & anchor bolts
  const capGroup = new THREE.Group();
  const matGeo = createBeveledBoxGeo(9.6, 1.35, 9.6, 0.06, bevelSeg);
  matGeo.translate(0, 0.675, 0);
  const pedestalGeo = createBeveledBoxGeo(1.45, 0.9, 1.45, 0.04, bevelSeg);
  pedestalGeo.translate(0, 0.45, 0);
  const plateGeo = createBeveledBoxGeo(1.05, 0.1, 1.05, 0.02, 1);
  const colBaseGeo = new THREE.BoxGeometry(0.75, 1.4, 0.75);
  colBaseGeo.translate(0, 0.7, 0);
  geometries.push(matGeo, pedestalGeo, plateGeo, colBaseGeo);

  const mat = new THREE.Mesh(matGeo, mats.concrete);
  mat.position.set(0, 0.25, 0);
  mat.castShadow = true;
  mat.receiveShadow = true;
  addEdgeHighlight(mat, mats.edgeDark, geometries);
  capGroup.add(mat);

  const boltPositions: Array<[number, number, number]> = [];
  [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]].forEach(([cx, cz]) => {
    const ped = new THREE.Mesh(pedestalGeo, mats.concrete);
    ped.position.set(cx, 1.6, cz);
    ped.castShadow = true;
    addEdgeHighlight(ped, mats.edgeDark, geometries);
    capGroup.add(ped);

    const bp = new THREE.Mesh(plateGeo, mats.accentSteel);
    bp.position.set(cx, 2.52, cz);
    capGroup.add(bp);

    for (const bx of [-0.42, 0.42]) {
      for (const bz of [-0.42, 0.42]) {
        boltPositions.push([cx + bx, 2.6, cz + bz]);
      }
    }

    const col = new THREE.Mesh(colBaseGeo, mats.steel);
    col.position.set(cx, 2.55, cz);
    col.castShadow = true;
    capGroup.add(col);
  });
  addBoltCluster(capGroup, mats.cable, geometries, boltPositions, 0.045, 0.08);

  tagPart(capGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.pile_cap = capGroup;
  baseOffsets.pile_cap = capGroup.position.clone();
  interactables.push(capGroup);
  root.add(capGroup);

  // 3. Secant Perimeter Shoring Wall
  const secantGroup = new THREE.Group();
  const secantCylGeo = new THREE.CylinderGeometry(0.4, 0.4, 6.2, isMobile ? 10 : 14);
  secantCylGeo.translate(0, 0.4, 0);
  const hBeamGeo = new THREE.BoxGeometry(0.26, 6.2, 0.26);
  hBeamGeo.translate(0, 0.4, 0);
  geometries.push(secantCylGeo, hBeamGeo);

  for (let x = -6.2; x <= 6.2; x += 0.75) {
    const pile = new THREE.Mesh(secantCylGeo, mats.concrete);
    pile.position.set(x, 0.25, -6.2);
    pile.castShadow = true;
    secantGroup.add(pile);

    if (Math.round(x * 10) % 2 === 0) {
      const beam = new THREE.Mesh(hBeamGeo, mats.steel);
      beam.position.set(x, 0.25, -6.02);
      secantGroup.add(beam);
    }
  }

  for (let z = -6.2; z <= 6.2; z += 0.75) {
    const pile = new THREE.Mesh(secantCylGeo, mats.concrete);
    pile.position.set(-6.2, 0.25, z);
    pile.castShadow = true;
    secantGroup.add(pile);
  }

  tagPart(secantGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.secant_wall = secantGroup;
  baseOffsets.secant_wall = secantGroup.position.clone();
  interactables.push(secantGroup);
  root.add(secantGroup);

  // 4. Prestressed Tieback Anchors & Wale Beams + Anchor Cones
  const tiebackGroup = new THREE.Group();
  const waleGeo = createBeveledBoxGeo(12.8, 0.34, 0.34, 0.03, 1);
  const headGeo = createBeveledBoxGeo(0.4, 0.4, 0.24, 0.02, 1);
  const coneGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.2, 8);
  coneGeo.rotateX(Math.PI / 2);
  geometries.push(waleGeo, headGeo, coneGeo);

  [1.2, 2.8].forEach((wy) => {
    const waler = new THREE.Mesh(waleGeo, mats.steel);
    waler.position.set(0, wy, -5.88);
    waler.castShadow = true;
    addEdgeHighlight(waler, mats.edgeLight, geometries);
    tiebackGroup.add(waler);

    [-4.2, -1.4, 1.4, 4.2].forEach((ax) => {
      addMemberBetween(
        tiebackGroup,
        mats.rebar,
        geometries,
        new THREE.Vector3(ax, wy, -5.9),
        new THREE.Vector3(ax, wy - 2.6, -10.5),
        0.13
      );

      const head = new THREE.Mesh(headGeo, mats.accentSteel);
      head.position.set(ax, wy, -5.72);
      head.castShadow = true;
      tiebackGroup.add(head);

      const cone = new THREE.Mesh(coneGeo, mats.cable);
      cone.position.set(ax, wy, -5.58);
      tiebackGroup.add(cone);
    });
  });

  tagPart(tiebackGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.prestress_tiebacks = tiebackGroup;
  baseOffsets.prestress_tiebacks = tiebackGroup.position.clone();
  interactables.push(tiebackGroup);
  root.add(tiebackGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildMassTimber(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.mass_timber;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const bioGroup = new THREE.Group();
  const siteGeo = new THREE.PlaneGeometry(54, 54);
  siteGeo.rotateX(-Math.PI / 2);
  const swaleGeo = createBeveledBoxGeo(16, 0.32, 4.2, 0.04, bevelSeg);
  swaleGeo.translate(0, 0.16, 0);
  const weirGeo = createBeveledBoxGeo(16, 0.45, 0.28, 0.03, 1);
  weirGeo.translate(0, 0.225, 0);
  const gravelGeo = new THREE.BoxGeometry(15.6, 0.18, 3.8);
  gravelGeo.translate(0, 0.24, 0);
  geometries.push(siteGeo, swaleGeo, weirGeo, gravelGeo);

  const site = new THREE.Mesh(siteGeo, mats.terrain);
  site.receiveShadow = true;
  bioGroup.add(site);

  const swale = new THREE.Mesh(swaleGeo, mats.gravel);
  swale.position.set(0, 0.01, 7.5);
  swale.receiveShadow = true;
  bioGroup.add(swale);

  const gravel = new THREE.Mesh(gravelGeo, mats.water);
  gravel.position.set(0, 0.01, 7.5);
  bioGroup.add(gravel);

  const weir = new THREE.Mesh(weirGeo, mats.concrete);
  weir.position.set(0, 0.01, 9.6);
  weir.castShadow = true;
  bioGroup.add(weir);

  const trees = buildOutdoorPerimeterTrees(
    mats,
    geometries,
    [
      [-11, 0, 7.5],
      [11, 0, 7.5],
      [-12, 0, -6],
      [12, 0, -6],
    ],
    isMobile
  );
  bioGroup.add(trees);

  tagPart(bioGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.bioswales = bioGroup;
  baseOffsets.bioswales = bioGroup.position.clone();
  interactables.push(bioGroup);
  root.add(bioGroup);

  const glulamGroup = new THREE.Group();
  const footGeo = createBeveledBoxGeo(0.75, 0.42, 0.75, 0.03, bevelSeg);
  footGeo.translate(0, 0.21, 0);
  const shoeGeo = createBeveledBoxGeo(0.46, 0.28, 0.56, 0.02, 1);
  const colGeo = createBeveledBoxGeo(0.36, 5.2, 0.48, 0.025, 1);
  colGeo.translate(0, 2.6, 0);
  const beamGeo = createBeveledBoxGeo(10.8, 0.55, 0.36, 0.025, 1);
  beamGeo.translate(0, 0.275, 0);
  const rafterGeo = createBeveledBoxGeo(6.2, 0.45, 0.32, 0.02, 1);
  geometries.push(footGeo, shoeGeo, colGeo, beamGeo, rafterGeo);

  const bayZs = [-4.5, 0, 4.5];
  const dowelPositions: Array<[number, number, number]> = [];
  bayZs.forEach((bz) => {
    [-4.8, 4.8].forEach((bx) => {
      const foot = new THREE.Mesh(footGeo, mats.concrete);
      foot.position.set(bx, 0, bz);
      foot.castShadow = true;
      glulamGroup.add(foot);

      const shoe = new THREE.Mesh(shoeGeo, mats.steel);
      shoe.position.set(bx, 0.48, bz);
      glulamGroup.add(shoe);

      dowelPositions.push([bx - 0.1, 0.5, bz + 0.28], [bx + 0.1, 0.5, bz + 0.28]);
      dowelPositions.push([bx - 0.1, 3.05, bz + 0.2], [bx + 0.1, 3.05, bz + 0.2]);

      const col = new THREE.Mesh(colGeo, mats.timber);
      col.position.set(bx, 0.4, bz);
      col.castShadow = true;
      addEdgeHighlight(col, mats.edgeDark, geometries);
      glulamGroup.add(col);

      addContactShadow(glulamGroup, mats, bx, 0.02, bz, 1.3, 1.3, geometries);
    });

    const floorGirder = new THREE.Mesh(beamGeo, mats.timber);
    floorGirder.position.set(0, 2.8, bz);
    floorGirder.castShadow = true;
    addEdgeHighlight(floorGirder, mats.edgeDark, geometries);
    glulamGroup.add(floorGirder);

    const leftRafter = new THREE.Mesh(rafterGeo, mats.timber);
    leftRafter.position.set(-2.6, 5.8, bz);
    leftRafter.rotation.z = -0.18;
    leftRafter.castShadow = true;
    glulamGroup.add(leftRafter);

    const rightRafter = new THREE.Mesh(rafterGeo, mats.timber);
    rightRafter.position.set(2.6, 5.8, bz);
    rightRafter.rotation.z = 0.18;
    rightRafter.castShadow = true;
    glulamGroup.add(rightRafter);
  });

  addBoltCluster(glulamGroup, mats.cable, geometries, dowelPositions, 0.032, 0.08);

  const purlinGeo = new THREE.BoxGeometry(0.2, 0.3, 10.2);
  geometries.push(purlinGeo);
  [-4.2, -1.8, 0, 1.8, 4.2].forEach((px) => {
    const purlin = new THREE.Mesh(purlinGeo, mats.timber);
    purlin.position.set(px, 6.2 - Math.abs(px) * 0.16, 0);
    purlin.castShadow = true;
    glulamGroup.add(purlin);
  });

  tagPart(glulamGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.glulam_frame = glulamGroup;
  baseOffsets.glulam_frame = glulamGroup.position.clone();
  interactables.push(glulamGroup);
  root.add(glulamGroup);

  const cltGroup = new THREE.Group();
  const floorSlabGeo = createBeveledBoxGeo(9.6, 0.22, 9.4, 0.03, bevelSeg);
  const roofSlabGeo = createBeveledBoxGeo(5.2, 0.18, 9.8, 0.025, 1);
  geometries.push(floorSlabGeo, roofSlabGeo);

  const floorSlab = new THREE.Mesh(floorSlabGeo, mats.timber);
  floorSlab.position.set(0, 3.1, 0);
  floorSlab.castShadow = true;
  floorSlab.receiveShadow = true;
  addEdgeHighlight(floorSlab, mats.edgeDark, geometries);
  cltGroup.add(floorSlab);

  const leftRoof = new THREE.Mesh(roofSlabGeo, mats.timber);
  leftRoof.position.set(-2.6, 6.0, 0);
  leftRoof.rotation.z = -0.18;
  leftRoof.castShadow = true;
  cltGroup.add(leftRoof);

  const rightRoof = new THREE.Mesh(roofSlabGeo, mats.timber);
  rightRoof.position.set(2.6, 6.0, 0);
  rightRoof.rotation.z = 0.18;
  rightRoof.castShadow = true;
  cltGroup.add(rightRoof);

  tagPart(cltGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.clt_slabs = cltGroup;
  baseOffsets.clt_slabs = cltGroup.position.clone();
  interactables.push(cltGroup);
  root.add(cltGroup);

  const solarGroup = new THREE.Group();
  const pvPanelGeo = createBeveledBoxGeo(1.6, 0.06, 2.1, 0.015, 1);
  const louverGeo = createBeveledBoxGeo(9.4, 0.12, 0.35, 0.02, 1);
  geometries.push(pvPanelGeo, louverGeo);

  [-3.2, -1.1, 1.1, 3.2].forEach((px) => {
    [-3.2, -1.0, 1.2, 3.4].forEach((pz) => {
      const panel = new THREE.Mesh(pvPanelGeo, mats.accentSteel);
      panel.position.set(px, 6.5 - Math.abs(px) * 0.14, pz);
      panel.rotation.z = px < 0 ? -0.18 : 0.18;
      panel.castShadow = true;
      addEdgeHighlight(panel, mats.edgeLight, geometries);
      solarGroup.add(panel);
    });
  });

  [1.4, 1.9, 2.4, 4.0, 4.5, 5.0].forEach((ly) => {
    const louver = new THREE.Mesh(louverGeo, mats.steel);
    louver.position.set(0, ly, 4.75);
    louver.rotation.x = 0.35;
    louver.castShadow = true;
    solarGroup.add(louver);
  });

  tagPart(solarGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.solar_trellis = solarGroup;
  baseOffsets.solar_trellis = solarGroup.position.clone();
  interactables.push(solarGroup);
  root.add(solarGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      const extra = trees.userData.extraMaterial as THREE.Material | undefined;
      extra?.dispose();
    },
  };
}

function buildMetroViaduct(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.metro_viaduct;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(66, 66);
  groundGeo.rotateX(-Math.PI / 2);
  const avenueGeo = new THREE.BoxGeometry(62, 0.12, 7.6);
  geometries.push(groundGeo, avenueGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  const avenue = new THREE.Mesh(avenueGeo, mats.asphalt);
  avenue.position.set(0, 0.06, 2.5);
  terrainGroup.add(ground, avenue);
  root.add(terrainGroup);

  // 1. Hammerhead Concrete Viaduct Piers (beveled caps + flared hammerhead + elastomeric bearings)
  const piersGroup = new THREE.Group();
  const pileCapGeo = createBeveledBoxGeo(2.9, 0.65, 2.9, 0.05, bevelSeg);
  const colGeo = createBeveledBoxGeo(1.45, 4.2, 1.45, 0.04, bevelSeg);
  const hammerShape = new THREE.Shape();
  hammerShape.moveTo(-1.0, -0.5);
  hammerShape.lineTo(1.0, -0.5);
  hammerShape.lineTo(2.9, 0.5);
  hammerShape.lineTo(-2.9, 0.5);
  hammerShape.closePath();
  const capHeadGeo = new THREE.ExtrudeGeometry(hammerShape, {
    depth: 2.0,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: bevelSeg,
  });
  capHeadGeo.center();
  capHeadGeo.rotateY(Math.PI / 2);
  const potGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.22, isMobile ? 8 : 12);
  geometries.push(pileCapGeo, colGeo, capHeadGeo, potGeo);

  [-9.5, 0, 9.5].forEach((px) => {
    const cap = new THREE.Mesh(pileCapGeo, mats.concrete);
    cap.position.set(px, 0.325, 2.5);
    cap.receiveShadow = true;
    addEdgeHighlight(cap, mats.edgeDark, geometries);
    const col = new THREE.Mesh(colGeo, mats.concrete);
    col.position.set(px, 2.75, 2.5);
    col.castShadow = true;
    addEdgeHighlight(col, mats.edgeDark, geometries);
    const head = new THREE.Mesh(capHeadGeo, mats.concrete);
    head.position.set(px, 5.2, 2.5);
    head.castShadow = true;
    addEdgeHighlight(head, mats.edgeDark, geometries);
    piersGroup.add(cap, col, head);

    [-1.4, 1.4].forEach((bz) => {
      const pot = new THREE.Mesh(potGeo, mats.steel);
      pot.position.set(px, 5.75, 2.5 + bz);
      piersGroup.add(pot);
    });
    addContactShadow(piersGroup, mats, px, 0.08, 2.5, 4.2, 4.2, geometries);
  });

  tagPart(piersGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.viaduct_piers = piersGroup;
  baseOffsets.viaduct_piers = piersGroup.position.clone();
  interactables.push(piersGroup);
  root.add(piersGroup);

  // 2. Post-Tensioned Segmental Box-Girder Deck
  const girderGroup = new THREE.Group();
  const segGeo = createBeveledBoxGeo(2.15, 1.3, 4.8, 0.035, bevelSeg);
  const parapetGeo = createBeveledBoxGeo(26.5, 0.75, 0.28, 0.03, 1);
  geometries.push(segGeo, parapetGeo);

  for (let x = -12; x <= 12; x += 2.25) {
    const seg = new THREE.Mesh(segGeo, mats.concrete);
    seg.position.set(x, 6.45, 2.5);
    seg.castShadow = true;
    seg.receiveShadow = true;
    addEdgeHighlight(seg, mats.edgeDark, geometries);
    girderGroup.add(seg);
  }
  [-2.35, 2.35].forEach((pz) => {
    const wall = new THREE.Mesh(parapetGeo, mats.concrete);
    wall.position.set(0, 7.35, 2.5 + pz);
    wall.castShadow = true;
    girderGroup.add(wall);
  });

  tagPart(girderGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.box_girder = girderGroup;
  baseOffsets.box_girder = girderGroup.position.clone();
  interactables.push(girderGroup);
  root.add(girderGroup);

  // 3. Ballastless Metro Rails & Overhead Catenary Masts
  const railGroup = new THREE.Group();
  const railGeo = new THREE.BoxGeometry(26.2, 0.14, 0.12);
  const plinthGeo = new THREE.BoxGeometry(26.2, 0.1, 0.36);
  const mastGeo = new THREE.BoxGeometry(0.18, 3.4, 0.18);
  const armGeo = new THREE.BoxGeometry(0.14, 0.14, 4.8);
  geometries.push(railGeo, plinthGeo, mastGeo, armGeo);

  [1.2, 2.0, 3.0, 3.8].forEach((rz) => {
    const plinth = new THREE.Mesh(plinthGeo, mats.concrete);
    plinth.position.set(0, 7.12, rz);
    const rail = new THREE.Mesh(railGeo, mats.steel);
    rail.position.set(0, 7.22, rz);
    railGroup.add(plinth, rail);
  });
  [-9.5, 0, 9.5].forEach((mx) => {
    const mast = new THREE.Mesh(mastGeo, mats.accentSteel);
    mast.position.set(mx, 8.8, 2.5);
    mast.castShadow = true;
    const arm = new THREE.Mesh(armGeo, mats.accentSteel);
    arm.position.set(mx, 9.9, 2.5);
    railGroup.add(mast, arm);
  });

  tagPart(railGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.rail_tracks = railGroup;
  baseOffsets.rail_tracks = railGroup.position.clone();
  interactables.push(railGroup);
  root.add(railGroup);

  // 4. Adjacent High-Rise Shear-Wall Tower Core
  const towerGroup = new THREE.Group();
  const coreGeo = createBeveledBoxGeo(3.2, 13.5, 3.2, 0.04, bevelSeg);
  const floorGeo = createBeveledBoxGeo(7.2, 0.25, 6.2, 0.03, 1);
  const towerColGeo = new THREE.BoxGeometry(0.38, 13.0, 0.38);
  geometries.push(coreGeo, floorGeo, towerColGeo);

  const core = new THREE.Mesh(coreGeo, mats.concrete);
  core.position.set(0, 6.75, -7.0);
  core.castShadow = true;
  addEdgeHighlight(core, mats.edgeDark, geometries);
  towerGroup.add(core);

  for (let f = 1; f <= 6; f++) {
    const fl = new THREE.Mesh(floorGeo, mats.concrete);
    fl.position.set(0, f * 2.1, -7.0);
    fl.castShadow = true;
    addEdgeHighlight(fl, mats.edgeDark, geometries);
    towerGroup.add(fl);
  }
  [-3.2, 3.2].forEach((cx) => {
    [-9.7, -4.3].forEach((cz) => {
      const col = new THREE.Mesh(towerColGeo, mats.steel);
      col.position.set(cx, 6.5, cz);
      col.castShadow = true;
      towerGroup.add(col);
    });
  });

  tagPart(towerGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.tower_core = towerGroup;
  baseOffsets.tower_core = towerGroup.position.clone();
  interactables.push(towerGroup);
  root.add(towerGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildFlyoverInterchange(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.flyover_interchange;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 16;
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(68, 68);
  groundGeo.rotateX(-Math.PI / 2);
  const lowerRoadGeo = new THREE.BoxGeometry(8.8, 0.14, 62);
  geometries.push(groundGeo, lowerRoadGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  const lowerRoad = new THREE.Mesh(lowerRoadGeo, mats.asphalt);
  lowerRoad.position.set(0, 0.07, 0);
  terrainGroup.add(ground, lowerRoad);
  root.add(terrainGroup);

  // 1. MSE Approach Ramp Abutments
  const mseGroup = new THREE.Group();
  const rampGeo = createBeveledBoxGeo(7.2, 3.4, 5.4, 0.05, bevelSeg);
  geometries.push(rampGeo);
  [-12.5, 12.5].forEach((rx) => {
    const ramp = new THREE.Mesh(rampGeo, mats.concrete);
    ramp.position.set(rx, 1.7, 0);
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    addEdgeHighlight(ramp, mats.edgeDark, geometries);
    mseGroup.add(ramp);
    addContactShadow(mseGroup, mats, rx, 0.05, 0, 8.4, 6.6, geometries);
  });

  tagPart(mseGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.mse_abutments = mseGroup;
  baseOffsets.mse_abutments = mseGroup.position.clone();
  interactables.push(mseGroup);
  root.add(mseGroup);

  // 2. Multi-Column Portal Piers straddling lower expressway
  const portalGroup = new THREE.Group();
  const pierColGeo = new THREE.CylinderGeometry(0.45, 0.52, 3.8, seg);
  const pedestalGeo = createBeveledBoxGeo(1.3, 0.36, 1.3, 0.03, 1);
  const crossheadGeo = createBeveledBoxGeo(1.45, 0.95, 11.4, 0.05, bevelSeg);
  geometries.push(pierColGeo, pedestalGeo, crossheadGeo);

  [-6.2, 6.2].forEach((px) => {
    [-4.8, 4.8].forEach((pz) => {
      const ped = new THREE.Mesh(pedestalGeo, mats.concrete);
      ped.position.set(px, 0.18, pz);
      const col = new THREE.Mesh(pierColGeo, mats.concrete);
      col.position.set(px, 1.9, pz);
      col.castShadow = true;
      portalGroup.add(ped, col);
    });
    const head = new THREE.Mesh(crossheadGeo, mats.concrete);
    head.position.set(px, 4.1, 0);
    head.castShadow = true;
    addEdgeHighlight(head, mats.edgeDark, geometries);
    portalGroup.add(head);
  });

  tagPart(portalGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.portal_piers = portalGroup;
  baseOffsets.portal_piers = portalGroup.position.clone();
  interactables.push(portalGroup);
  root.add(portalGroup);

  // 3. Composite Steel-Concrete Flyover Girders & Cross-Frame Diaphragms
  const girderGroup = new THREE.Group();
  const mainDeckGeo = createBeveledBoxGeo(28, 0.45, 6.2, 0.04, bevelSeg);
  const asphaltGeo = new THREE.BoxGeometry(28, 0.1, 5.4);
  const iGirderGeo = new THREE.BoxGeometry(27.5, 0.85, 0.28);
  const crossFrameGeo = new THREE.BoxGeometry(0.18, 0.72, 4.2);
  const rampDeckGeo = createBeveledBoxGeo(11.5, 0.42, 3.6, 0.04, 1);
  geometries.push(mainDeckGeo, asphaltGeo, iGirderGeo, crossFrameGeo, rampDeckGeo);

  const deck = new THREE.Mesh(mainDeckGeo, mats.concrete);
  deck.position.set(0, 5.3, 0);
  deck.castShadow = true;
  addEdgeHighlight(deck, mats.edgeDark, geometries);
  const road = new THREE.Mesh(asphaltGeo, mats.asphalt);
  road.position.set(0, 5.56, 0);
  girderGroup.add(deck, road);

  [-2.1, 0, 2.1].forEach((gz) => {
    const gir = new THREE.Mesh(iGirderGeo, mats.accentSteel);
    gir.position.set(0, 4.72, gz);
    gir.castShadow = true;
    girderGroup.add(gir);
  });

  for (let cx = -9; cx <= 9; cx += 4.5) {
    const cf = new THREE.Mesh(crossFrameGeo, mats.steel);
    cf.position.set(cx, 4.72, 0);
    girderGroup.add(cf);
  }

  const rampArm = new THREE.Mesh(rampDeckGeo, mats.concrete);
  rampArm.position.set(5.4, 4.6, 6.2);
  rampArm.rotation.y = -0.58;
  rampArm.rotation.z = -0.14;
  rampArm.castShadow = true;
  addEdgeHighlight(rampArm, mats.edgeDark, geometries);
  girderGroup.add(rampArm);

  tagPart(girderGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.flyover_girders = girderGroup;
  baseOffsets.flyover_girders = girderGroup.position.clone();
  interactables.push(girderGroup);
  root.add(girderGroup);

  // 4. Crash Barriers & Corridor Lighting Masts
  const barrierGroup = new THREE.Group();
  const jerseyGeo = createBeveledBoxGeo(28, 0.65, 0.28, 0.03, 1);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.8, isMobile ? 6 : 10);
  const armMastGeo = new THREE.BoxGeometry(0.1, 0.1, 1.4);
  geometries.push(jerseyGeo, poleGeo, armMastGeo);

  [-2.9, 0, 2.9].forEach((bz) => {
    const bar = new THREE.Mesh(jerseyGeo, mats.concrete);
    bar.position.set(0, 5.85, bz);
    bar.castShadow = true;
    barrierGroup.add(bar);
  });

  [-9, 0, 9].forEach((lx) => {
    const pole = new THREE.Mesh(poleGeo, mats.steel);
    pole.position.set(lx, 7.2, 0);
    const arm = new THREE.Mesh(armMastGeo, mats.steel);
    arm.position.set(lx, 8.55, 0.55);
    barrierGroup.add(pole, arm);
  });

  tagPart(barrierGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.crash_barriers = barrierGroup;
  baseOffsets.crash_barriers = barrierGroup.position.clone();
  interactables.push(barrierGroup);
  root.add(barrierGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildDiagridTower(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.diagrid_tower;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(58, 58);
  groundGeo.rotateX(-Math.PI / 2);
  const plazaGeo = createBeveledBoxGeo(18, 0.3, 18, 0.05, bevelSeg);
  geometries.push(groundGeo, plazaGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  const plaza = new THREE.Mesh(plazaGeo, mats.concrete);
  plaza.position.set(0, 0.15, 0);
  plaza.receiveShadow = true;
  addEdgeHighlight(plaza, mats.edgeDark, geometries);
  terrainGroup.add(ground, plaza);
  root.add(terrainGroup);

  // 1. Central Slip-Formed Concrete Shear Core
  const coreGroup = new THREE.Group();
  const coreGeo = createBeveledBoxGeo(3.4, 15.2, 3.4, 0.05, bevelSeg);
  const matRaftGeo = createBeveledBoxGeo(10.6, 0.8, 10.6, 0.06, bevelSeg);
  geometries.push(coreGeo, matRaftGeo);

  const raft = new THREE.Mesh(matRaftGeo, mats.concrete);
  raft.position.set(0, 0.4, 0);
  raft.receiveShadow = true;
  addEdgeHighlight(raft, mats.edgeDark, geometries);
  const core = new THREE.Mesh(coreGeo, mats.concrete);
  core.position.set(0, 8.0, 0);
  core.castShadow = true;
  addEdgeHighlight(core, mats.edgeDark, geometries);
  coreGroup.add(raft, core);
  addContactShadow(coreGroup, mats, 0, 0.31, 0, 12.8, 12.8, geometries);

  tagPart(coreGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.shear_core = coreGroup;
  baseOffsets.shear_core = coreGroup.position.clone();
  interactables.push(coreGroup);
  root.add(coreGroup);

  // 2. Perimeter Steel Diagrid Exoskeleton + Cast Node Collars
  const diagridGroup = new THREE.Group();
  const halfW = 4.2;
  const tierH = 3.5;
  const nodeGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.56, isMobile ? 8 : 12);
  geometries.push(nodeGeo);
  const nodeCoords: Array<[number, number, number]> = [];

  for (let t = 0; t < 4; t++) {
    const y0 = 0.8 + t * tierH;
    const y1 = y0 + tierH;
    const yMid = (y0 + y1) / 2;
    nodeCoords.push(
      [-halfW, y0, halfW],
      [halfW, y0, halfW],
      [-halfW, y0, -halfW],
      [halfW, y0, -halfW],
      [-2.1, yMid, halfW],
      [2.1, yMid, halfW],
      [-2.1, yMid, -halfW],
      [2.1, yMid, -halfW],
      [-halfW, yMid, -2.1],
      [-halfW, yMid, 2.1],
      [halfW, yMid, -2.1],
      [halfW, yMid, 2.1]
    );

    const pts: Array<[THREE.Vector3, THREE.Vector3]> = [
      [new THREE.Vector3(-halfW, y0, halfW), new THREE.Vector3(0, y1, halfW)],
      [new THREE.Vector3(0, y1, halfW), new THREE.Vector3(halfW, y0, halfW)],
      [new THREE.Vector3(-halfW, y1, halfW), new THREE.Vector3(0, y0, halfW)],
      [new THREE.Vector3(0, y0, halfW), new THREE.Vector3(halfW, y1, halfW)],
      [new THREE.Vector3(-halfW, y0, -halfW), new THREE.Vector3(0, y1, -halfW)],
      [new THREE.Vector3(0, y1, -halfW), new THREE.Vector3(halfW, y0, -halfW)],
      [new THREE.Vector3(-halfW, y1, -halfW), new THREE.Vector3(0, y0, -halfW)],
      [new THREE.Vector3(0, y0, -halfW), new THREE.Vector3(halfW, y1, -halfW)],
      [new THREE.Vector3(-halfW, y0, -halfW), new THREE.Vector3(-halfW, y1, 0)],
      [new THREE.Vector3(-halfW, y1, 0), new THREE.Vector3(-halfW, y0, halfW)],
      [new THREE.Vector3(-halfW, y1, -halfW), new THREE.Vector3(-halfW, y0, 0)],
      [new THREE.Vector3(-halfW, y0, 0), new THREE.Vector3(-halfW, y1, halfW)],
      [new THREE.Vector3(halfW, y0, -halfW), new THREE.Vector3(halfW, y1, 0)],
      [new THREE.Vector3(halfW, y1, 0), new THREE.Vector3(halfW, y0, halfW)],
      [new THREE.Vector3(halfW, y1, -halfW), new THREE.Vector3(halfW, y0, 0)],
      [new THREE.Vector3(halfW, y0, 0), new THREE.Vector3(halfW, y1, halfW)],
    ];
    pts.forEach(([a, b]) => addMemberBetween(diagridGroup, mats.steel, geometries, a, b, 0.24));
  }

  const nodesInst = new THREE.InstancedMesh(nodeGeo, mats.accentSteel, nodeCoords.length);
  const dummy = new THREE.Object3D();
  nodeCoords.forEach(([nx, ny, nz], idx) => {
    dummy.position.set(nx, ny, nz);
    dummy.updateMatrix();
    nodesInst.setMatrixAt(idx, dummy.matrix);
  });
  nodesInst.instanceMatrix.needsUpdate = true;
  nodesInst.computeBoundingSphere();
  diagridGroup.add(nodesInst);

  tagPart(diagridGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.diagrid_exo = diagridGroup;
  baseOffsets.diagrid_exo = diagridGroup.position.clone();
  interactables.push(diagridGroup);
  root.add(diagridGroup);

  // 3. Outrigger Belt Trusses & Composite Floor Plates
  const slabsGroup = new THREE.Group();
  const floorGeo = createBeveledBoxGeo(8.5, 0.22, 8.5, 0.025, 1);
  const beltGeo = createBeveledBoxGeo(8.85, 0.62, 8.85, 0.035, 1);
  geometries.push(floorGeo, beltGeo);

  for (let s = 1; s <= 8; s++) {
    const sy = 0.8 + s * 1.75;
    const isBelt = s === 4 || s === 8;
    const plate = new THREE.Mesh(isBelt ? beltGeo : floorGeo, isBelt ? mats.accentSteel : mats.concrete);
    plate.position.set(0, sy, 0);
    plate.castShadow = true;
    addEdgeHighlight(plate, isBelt ? mats.edgeLight : mats.edgeDark, geometries);
    slabsGroup.add(plate);
  }

  tagPart(slabsGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.outrigger_plates = slabsGroup;
  baseOffsets.outrigger_plates = slabsGroup.position.clone();
  interactables.push(slabsGroup);
  root.add(slabsGroup);

  // 4. Unitized Glass Curtain Wall & Rooftop Mechanical Crown
  const curtainGroup = new THREE.Group();
  const glassBoxGeo = new THREE.BoxGeometry(7.9, 13.8, 7.9);
  const crownGeo = createBeveledBoxGeo(6.6, 1.4, 6.6, 0.04, bevelSeg);
  geometries.push(glassBoxGeo, crownGeo);

  const glassTower = new THREE.Mesh(glassBoxGeo, mats.glass);
  glassTower.position.set(0, 7.8, 0);
  const crown = new THREE.Mesh(crownGeo, mats.steel);
  crown.position.set(0, 15.6, 0);
  crown.castShadow = true;
  addEdgeHighlight(crown, mats.edgeLight, geometries);
  curtainGroup.add(glassTower, crown);

  tagPart(curtainGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.crown_curtain = curtainGroup;
  baseOffsets.crown_curtain = curtainGroup.position.clone();
  interactables.push(curtainGroup);
  root.add(curtainGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildMarineBerth(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.marine_berth;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 14;
  const bevelSeg = isMobile ? 1 : 2;

  const harborGroup = new THREE.Group();
  const seaFloorGeo = new THREE.PlaneGeometry(66, 66);
  seaFloorGeo.rotateX(-Math.PI / 2);
  const oceanGeo = new THREE.BoxGeometry(62, 1.6, 38);
  geometries.push(seaFloorGeo, oceanGeo);
  const seaFloor = new THREE.Mesh(seaFloorGeo, mats.terrain);
  seaFloor.receiveShadow = true;
  const ocean = new THREE.Mesh(oceanGeo, mats.water);
  ocean.position.set(0, 0.85, 9);
  harborGroup.add(seaFloor, ocean);
  root.add(harborGroup);

  // 1. Rubble-Mound Armor Breakwater + Precast Armor Units
  const bwGroup = new THREE.Group();
  const mound1Geo = createBeveledBoxGeo(20, 1.5, 4.6, 0.08, 1);
  const mound2Geo = createBeveledBoxGeo(20, 1.3, 2.8, 0.08, 1);
  const crownWallGeo = createBeveledBoxGeo(20, 1.2, 1.4, 0.05, bevelSeg);
  const armorUnitGeo = new THREE.DodecahedronGeometry(0.45, 0);
  geometries.push(mound1Geo, mound2Geo, crownWallGeo, armorUnitGeo);

  const m1 = new THREE.Mesh(mound1Geo, mats.gravel);
  m1.position.set(0, 0.75, 11.2);
  m1.castShadow = true;
  const m2 = new THREE.Mesh(mound2Geo, mats.gravel);
  m2.position.set(0, 2.0, 11.2);
  m2.castShadow = true;
  const cw = new THREE.Mesh(crownWallGeo, mats.concrete);
  cw.position.set(0, 3.0, 11.2);
  cw.castShadow = true;
  addEdgeHighlight(cw, mats.edgeDark, geometries);
  bwGroup.add(m1, m2, cw);

  for (let ax = -8.5; ax <= 8.5; ax += 1.7) {
    const unit = new THREE.Mesh(armorUnitGeo, mats.concrete);
    unit.position.set(ax, 1.85, 13.1);
    unit.castShadow = true;
    bwGroup.add(unit);
  }

  tagPart(bwGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.armor_breakwater = bwGroup;
  baseOffsets.armor_breakwater = bwGroup.position.clone();
  interactables.push(bwGroup);
  root.add(bwGroup);

  // 2. Marine Concrete Piles, Quay Wall & Rubber Fenders
  const pilesGroup = new THREE.Group();
  const pileGeo = new THREE.CylinderGeometry(0.35, 0.35, 3.4, seg);
  const quayWallGeo = createBeveledBoxGeo(20, 3.5, 0.9, 0.05, bevelSeg);
  const fenderGeo = new THREE.CylinderGeometry(0.28, 0.28, 1.2, isMobile ? 8 : 12);
  geometries.push(pileGeo, quayWallGeo, fenderGeo);

  [-8, -4, 0, 4, 8].forEach((px) => {
    [-2.5, 0.5, 3.2].forEach((pz) => {
      const pile = new THREE.Mesh(pileGeo, mats.concrete);
      pile.position.set(px, 1.7, pz);
      pile.castShadow = true;
      pilesGroup.add(pile);
    });
    const fender = new THREE.Mesh(fenderGeo, mats.asphalt);
    fender.position.set(px, 2.6, 4.1);
    pilesGroup.add(fender);
  });
  const qWall = new THREE.Mesh(quayWallGeo, mats.concrete);
  qWall.position.set(0, 1.75, -4.5);
  qWall.castShadow = true;
  pilesGroup.add(qWall);

  tagPart(pilesGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.quay_piles = pilesGroup;
  baseOffsets.quay_piles = pilesGroup.position.clone();
  interactables.push(pilesGroup);
  root.add(pilesGroup);

  // 3. Heavy-Duty Container Wharf Deck + Mooring Bollards
  const deckGroup = new THREE.Group();
  const wharfGeo = createBeveledBoxGeo(20.4, 0.65, 9.2, 0.04, bevelSeg);
  const containerGeo = createBeveledBoxGeo(3.8, 1.6, 1.7, 0.03, 1);
  const bollardGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.42, 8);
  geometries.push(wharfGeo, containerGeo, bollardGeo);

  const wharf = new THREE.Mesh(wharfGeo, mats.concrete);
  wharf.position.set(0, 3.55, -0.5);
  wharf.castShadow = true;
  wharf.receiveShadow = true;
  addEdgeHighlight(wharf, mats.edgeDark, geometries);
  deckGroup.add(wharf);

  [-5.2, 0, 5.2].forEach((cx, idx) => {
    const box = new THREE.Mesh(containerGeo, idx % 2 === 0 ? mats.accentSteel : mats.steel);
    box.position.set(cx, 4.7, -2.5);
    box.castShadow = true;
    addEdgeHighlight(box, mats.edgeLight, geometries);
    deckGroup.add(box);
  });

  [-7.5, -2.5, 2.5, 7.5].forEach((bx) => {
    const bol = new THREE.Mesh(bollardGeo, mats.steel);
    bol.position.set(bx, 4.05, 3.85);
    deckGroup.add(bol);
  });

  tagPart(deckGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.berth_deck = deckGroup;
  baseOffsets.berth_deck = deckGroup.position.clone();
  interactables.push(deckGroup);
  root.add(deckGroup);

  // 4. Ship-to-Shore Container Crane Rail Beams & Gantry Frame + Stay Cables
  const craneGroup = new THREE.Group();
  const railGeo = new THREE.BoxGeometry(20.2, 0.25, 0.25);
  const legGeo = new THREE.BoxGeometry(0.38, 5.4, 0.38);
  const boomGeo = new THREE.BoxGeometry(0.55, 0.55, 13.5);
  const cabGeo = createBeveledBoxGeo(3.2, 0.9, 1.8, 0.03, 1);
  geometries.push(railGeo, legGeo, boomGeo, cabGeo);

  [-3.8, 3.2].forEach((rz) => {
    const rail = new THREE.Mesh(railGeo, mats.steel);
    rail.position.set(0, 4.0, rz);
    craneGroup.add(rail);
  });
  [-1.6, 1.6].forEach((lx) => {
    [-3.8, 3.2].forEach((lz) => {
      const leg = new THREE.Mesh(legGeo, mats.accentSteel);
      leg.position.set(lx, 6.7, lz);
      leg.castShadow = true;
      craneGroup.add(leg);
    });
    const boom = new THREE.Mesh(boomGeo, mats.accentSteel);
    boom.position.set(lx, 9.2, 2.2);
    boom.castShadow = true;
    craneGroup.add(boom);

    addMemberBetween(
      craneGroup,
      mats.cable,
      geometries,
      new THREE.Vector3(lx, 11.4, -0.3),
      new THREE.Vector3(lx, 9.4, 8.2),
      0.06
    );
  });

  const apexCross = new THREE.Mesh(cabGeo, mats.steel);
  apexCross.position.set(0, 10.6, -0.3);
  craneGroup.add(apexCross);

  tagPart(craneGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.crane_gantry = craneGroup;
  baseOffsets.crane_gantry = craneGroup.position.clone();
  interactables.push(craneGroup);
  root.add(craneGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildWaterClarifier(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.water_clarifier;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 20 : 36;
  const bevelSeg = isMobile ? 1 : 2;

  const terrainGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  geometries.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  terrainGroup.add(ground);
  root.add(terrainGroup);

  // 1. Uplift-Anchored Base Slab
  const raftGroup = new THREE.Group();
  const raftGeo = createBeveledBoxGeo(20, 0.5, 13.5, 0.05, bevelSeg);
  geometries.push(raftGeo);
  const raft = new THREE.Mesh(raftGeo, mats.concrete);
  raft.position.set(0, 0.25, 0);
  raft.receiveShadow = true;
  addEdgeHighlight(raft, mats.edgeDark, geometries);
  raftGroup.add(raft);
  addContactShadow(raftGroup, mats, 0, 0.04, 0, 22, 15.5, geometries);

  tagPart(raftGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.basin_raft = raftGroup;
  baseOffsets.basin_raft = raftGroup.position.clone();
  interactables.push(raftGroup);
  root.add(raftGroup);

  // 2. Post-Tensioned Circular Clarifier Ring Wall + Peripheral Effluent Weir Launder
  const ringGroup = new THREE.Group();
  const wallCylGeo = new THREE.CylinderGeometry(4.8, 4.8, 2.9, seg, 1, true);
  const rimGeo = new THREE.TorusGeometry(4.8, 0.28, isMobile ? 8 : 12, seg);
  rimGeo.rotateX(Math.PI / 2);
  const launderGeo = new THREE.TorusGeometry(4.25, 0.14, 8, seg);
  launderGeo.rotateX(Math.PI / 2);
  const tankWaterGeo = new THREE.CylinderGeometry(4.65, 4.65, 2.3, seg);
  const wallMat = mats.concrete.clone();
  wallMat.side = THREE.DoubleSide;
  geometries.push(wallCylGeo, rimGeo, launderGeo, tankWaterGeo);

  const wall = new THREE.Mesh(wallCylGeo, wallMat);
  wall.position.set(-4.2, 1.95, 0);
  wall.castShadow = true;
  const rim = new THREE.Mesh(rimGeo, mats.concrete);
  rim.position.set(-4.2, 3.35, 0);
  const launder = new THREE.Mesh(launderGeo, mats.accentSteel);
  launder.position.set(-4.2, 2.95, 0);
  const clarifierWater = new THREE.Mesh(tankWaterGeo, mats.water);
  clarifierWater.position.set(-4.2, 1.65, 0);
  ringGroup.add(wall, rim, launder, clarifierWater);

  tagPart(ringGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.clarifier_wall = ringGroup;
  baseOffsets.clarifier_wall = ringGroup.position.clone();
  interactables.push(ringGroup);
  root.add(ringGroup);

  // 3. SBR Aeration & Baffle Basins + Divider Weir Gates & Air Header Manifold
  const aerationGroup = new THREE.Group();
  const wallLongGeo = createBeveledBoxGeo(7.2, 2.8, 0.35, 0.03, bevelSeg);
  const wallShortGeo = createBeveledBoxGeo(0.35, 2.8, 8.4, 0.03, bevelSeg);
  const weirGateGeo = createBeveledBoxGeo(1.6, 0.9, 0.12, 0.02, 1);
  const headerPipeGeo = new THREE.CylinderGeometry(0.14, 0.14, 8.2, isMobile ? 8 : 12);
  headerPipeGeo.rotateX(Math.PI / 2);
  const sbrWaterGeo = new THREE.BoxGeometry(6.8, 2.1, 7.8);
  geometries.push(wallLongGeo, wallShortGeo, weirGateGeo, headerPipeGeo, sbrWaterGeo);

  [-4.0, 0, 4.0].forEach((wz) => {
    const wl = new THREE.Mesh(wallLongGeo, mats.concrete);
    wl.position.set(5.2, 1.9, wz);
    wl.castShadow = true;
    addEdgeHighlight(wl, mats.edgeDark, geometries);
    aerationGroup.add(wl);
  });
  [1.6, 8.8].forEach((wx) => {
    const ws = new THREE.Mesh(wallShortGeo, mats.concrete);
    ws.position.set(wx, 1.9, 0);
    ws.castShadow = true;
    addEdgeHighlight(ws, mats.edgeDark, geometries);
    aerationGroup.add(ws);
  });

  [-2.0, 2.0].forEach((gz) => {
    const gate = new THREE.Mesh(weirGateGeo, mats.accentSteel);
    gate.position.set(1.6, 3.1, gz);
    aerationGroup.add(gate);
  });

  const airHeader = new THREE.Mesh(headerPipeGeo, mats.steel);
  airHeader.position.set(5.2, 3.45, 0);
  aerationGroup.add(airHeader);

  const sbrWater = new THREE.Mesh(sbrWaterGeo, mats.water);
  sbrWater.position.set(5.2, 1.55, 0);
  aerationGroup.add(sbrWater);

  tagPart(aerationGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.aeration_tanks = aerationGroup;
  baseOffsets.aeration_tanks = aerationGroup.position.clone();
  interactables.push(aerationGroup);
  root.add(aerationGroup);

  // 4. Radial Steel Scraper Truss Bridge, Center Feedwell & Submerged Rake Arm
  const bridgeGroup = new THREE.Group();
  const centerPierGeo = new THREE.CylinderGeometry(0.55, 0.7, 3.8, isMobile ? 10 : 16);
  const feedwellGeo = new THREE.CylinderGeometry(1.15, 1.15, 1.2, isMobile ? 12 : 20, 1, true);
  const walkwayGeo = createBeveledBoxGeo(5.3, 0.22, 0.95, 0.02, 1);
  const railBarGeo = new THREE.BoxGeometry(5.3, 0.08, 0.08);
  const rakeGeo = new THREE.BoxGeometry(4.4, 0.18, 0.25);
  geometries.push(centerPierGeo, feedwellGeo, walkwayGeo, railBarGeo, rakeGeo);

  const centerPier = new THREE.Mesh(centerPierGeo, mats.concrete);
  centerPier.position.set(-4.2, 2.1, 0);
  centerPier.castShadow = true;

  const feedwell = new THREE.Mesh(feedwellGeo, wallMat);
  feedwell.position.set(-4.2, 2.45, 0);

  const walkway = new THREE.Mesh(walkwayGeo, mats.accentSteel);
  walkway.position.set(-1.7, 3.55, 0);
  walkway.castShadow = true;
  const rail1 = new THREE.Mesh(railBarGeo, mats.steel);
  rail1.position.set(-1.7, 4.35, -0.45);
  const rail2 = new THREE.Mesh(railBarGeo, mats.steel);
  rail2.position.set(-1.7, 4.35, 0.45);

  // Truss diagonal web diagonals along scraper bridge
  for (let tx = -4.0; tx <= 0.2; tx += 1.05) {
    addMemberBetween(
      bridgeGroup,
      mats.steel,
      geometries,
      new THREE.Vector3(tx, 3.65, -0.45),
      new THREE.Vector3(tx + 0.9, 4.35, -0.45),
      0.06
    );
    addMemberBetween(
      bridgeGroup,
      mats.steel,
      geometries,
      new THREE.Vector3(tx, 3.65, 0.45),
      new THREE.Vector3(tx + 0.9, 4.35, 0.45),
      0.06
    );
  }

  const rake = new THREE.Mesh(rakeGeo, mats.steel);
  rake.position.set(-6.4, 0.95, 0);

  bridgeGroup.add(centerPier, feedwell, walkway, rail1, rail2, rake);

  tagPart(bridgeGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.scraper_bridge = bridgeGroup;
  baseOffsets.scraper_bridge = bridgeGroup.position.clone();
  interactables.push(bridgeGroup);
  root.add(bridgeGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {
      wallMat.dispose();
    },
  };
}

function buildHomeCantilever(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.home_cantilever;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 14;
  const bevelSeg = isMobile ? 1 : 2;

  const siteGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  const upperSlopeGeo = createBeveledBoxGeo(16, 2.8, 7.5, 0.05, bevelSeg);
  const midSlopeGeo = createBeveledBoxGeo(16, 1.4, 5.0, 0.05, bevelSeg);
  geometries.push(groundGeo, upperSlopeGeo, midSlopeGeo);

  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  const upperSlope = new THREE.Mesh(upperSlopeGeo, mats.gravel);
  upperSlope.position.set(0, 1.4, -4.5);
  upperSlope.receiveShadow = true;
  const midSlope = new THREE.Mesh(midSlopeGeo, mats.gravel);
  midSlope.position.set(0, 0.7, 1.2);
  midSlope.receiveShadow = true;
  siteGroup.add(ground, upperSlope, midSlope);
  root.add(siteGroup);

  // 1. Stepped Limestone Piers + steel pin saddles
  const piersGroup = new THREE.Group();
  const rearPierGeo = new THREE.CylinderGeometry(0.32, 0.36, 3.4, seg);
  const midPierGeo = new THREE.CylinderGeometry(0.36, 0.42, 3.6, seg);
  const saddleGeo = createBeveledBoxGeo(0.75, 0.18, 0.75, 0.02, 1);
  geometries.push(rearPierGeo, midPierGeo, saddleGeo);

  [-4.4, 0, 4.4].forEach((px) => {
    const rPier = new THREE.Mesh(rearPierGeo, mats.concrete);
    rPier.position.set(px, 1.7, -4.5);
    rPier.castShadow = true;
    const mPier = new THREE.Mesh(midPierGeo, mats.concrete);
    mPier.position.set(px, 1.8, -0.5);
    mPier.castShadow = true;
    const saddle = new THREE.Mesh(saddleGeo, mats.accentSteel);
    saddle.position.set(px, 3.35, -0.5);
    piersGroup.add(rPier, mPier, saddle);
  });

  tagPart(piersGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.hillside_piers = piersGroup;
  baseOffsets.hillside_piers = piersGroup.position.clone();
  interactables.push(piersGroup);
  root.add(piersGroup);

  // 2. Cantilevered Steel Deck Framing + under-deck diagonal raker struts + terrace railing
  const cantGroup = new THREE.Group();
  const iBeamGeo = createBeveledBoxGeo(0.28, 0.55, 10.6, 0.02, 1);
  const deckSlabGeo = createBeveledBoxGeo(9.8, 0.25, 10.6, 0.03, bevelSeg);
  const glassRailGeo = new THREE.BoxGeometry(9.6, 0.78, 0.06);
  geometries.push(iBeamGeo, deckSlabGeo, glassRailGeo);

  [-4.4, 0, 4.4].forEach((bx) => {
    const beam = new THREE.Mesh(iBeamGeo, mats.steel);
    beam.position.set(bx, 3.45, 0.4);
    beam.castShadow = true;
    cantGroup.add(beam);

    addMemberBetween(
      cantGroup,
      mats.accentSteel,
      geometries,
      new THREE.Vector3(bx, 2.0, -0.5),
      new THREE.Vector3(bx, 3.35, 3.4),
      0.16
    );
  });
  const deck = new THREE.Mesh(deckSlabGeo, mats.timber);
  deck.position.set(0, 3.85, 0.4);
  deck.castShadow = true;
  deck.receiveShadow = true;
  addEdgeHighlight(deck, mats.edgeDark, geometries);
  const rail = new THREE.Mesh(glassRailGeo, mats.glass);
  rail.position.set(0, 4.35, 5.55);
  cantGroup.add(deck, rail);

  tagPart(cantGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.cantilever_beams = cantGroup;
  baseOffsets.cantilever_beams = cantGroup.position.clone();
  interactables.push(cantGroup);
  root.add(cantGroup);

  // 3. Structural Shear Core & Masonry Counterweight Wall
  const coreGroup = new THREE.Group();
  const backWallGeo = createBeveledBoxGeo(9.6, 3.2, 0.45, 0.03, bevelSeg);
  const sideWallGeo = createBeveledBoxGeo(0.45, 3.2, 5.2, 0.03, bevelSeg);
  geometries.push(backWallGeo, sideWallGeo);

  const bWall = new THREE.Mesh(backWallGeo, mats.concrete);
  bWall.position.set(0, 5.55, -4.6);
  bWall.castShadow = true;
  addEdgeHighlight(bWall, mats.edgeDark, geometries);
  const lWall = new THREE.Mesh(sideWallGeo, mats.concrete);
  lWall.position.set(-4.6, 5.55, -2.1);
  lWall.castShadow = true;
  addEdgeHighlight(lWall, mats.edgeDark, geometries);
  coreGroup.add(bWall, lWall);

  tagPart(coreGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.masonry_core = coreGroup;
  baseOffsets.masonry_core = coreGroup.position.clone();
  interactables.push(coreGroup);
  root.add(coreGroup);

  // 4. Glazed Living Pavilion & Steel-Timber Roof Canopy
  const roofGroup = new THREE.Group();
  const glassGeo = new THREE.BoxGeometry(8.8, 2.9, 6.2);
  const roofGeo = createBeveledBoxGeo(10.8, 0.3, 11.4, 0.035, bevelSeg);
  geometries.push(glassGeo, roofGeo);

  const glass = new THREE.Mesh(glassGeo, mats.glass);
  glass.position.set(0.2, 5.4, -0.8);
  const roof = new THREE.Mesh(roofGeo, mats.accentSteel);
  roof.position.set(0, 7.2, 0.4);
  roof.castShadow = true;
  addEdgeHighlight(roof, mats.edgeLight, geometries);
  roofGroup.add(glass, roof);

  tagPart(roofGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.pavilion_roof = roofGroup;
  baseOffsets.pavilion_roof = roofGroup.position.clone();
  interactables.push(roofGroup);
  root.add(roofGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildHomeCoastal(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.home_coastal;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const seg = isMobile ? 10 : 14;
  const bevelSeg = isMobile ? 1 : 2;

  const coastalGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  const floodWaterGeo = new THREE.BoxGeometry(42, 0.35, 42);
  geometries.push(groundGeo, floodWaterGeo);

  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  const flood = new THREE.Mesh(floodWaterGeo, mats.water);
  flood.position.set(0, 0.18, 0);
  coastalGroup.add(ground, flood);
  root.add(coastalGroup);

  // 1. Elevated Marine Concrete Stilts + Pile Cap Collars
  const stiltsGroup = new THREE.Group();
  const colGeo = new THREE.CylinderGeometry(0.28, 0.34, 3.6, seg);
  const collarGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.36, seg);
  const tieGeo = createBeveledBoxGeo(8.2, 0.32, 0.32, 0.03, 1);
  geometries.push(colGeo, collarGeo, tieGeo);

  [-3.8, 0, 3.8].forEach((sx) => {
    [-3.4, 0, 3.4].forEach((sz) => {
      const col = new THREE.Mesh(colGeo, mats.concrete);
      col.position.set(sx, 1.8, sz);
      col.castShadow = true;
      const collar = new THREE.Mesh(collarGeo, mats.concrete);
      collar.position.set(sx, 0.42, sz);
      stiltsGroup.add(col, collar);
    });
  });
  [-3.4, 3.4].forEach((tz) => {
    const tie = new THREE.Mesh(tieGeo, mats.concrete);
    tie.position.set(0, 3.45, tz);
    stiltsGroup.add(tie);
  });

  tagPart(stiltsGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.marine_stilts = stiltsGroup;
  baseOffsets.marine_stilts = stiltsGroup.position.clone();
  interactables.push(stiltsGroup);
  root.add(stiltsGroup);

  // 2. Stainless Tension X-Bracing + Turnbuckles
  const braceGroup = new THREE.Group();
  const tbGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.36, 8);
  geometries.push(tbGeo);
  const bracePairs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [new THREE.Vector3(-3.8, 0.5, 3.4), new THREE.Vector3(0, 3.3, 3.4)],
    [new THREE.Vector3(0, 0.5, 3.4), new THREE.Vector3(-3.8, 3.3, 3.4)],
    [new THREE.Vector3(0, 0.5, 3.4), new THREE.Vector3(3.8, 3.3, 3.4)],
    [new THREE.Vector3(3.8, 0.5, 3.4), new THREE.Vector3(0, 3.3, 3.4)],
    [new THREE.Vector3(-3.8, 0.5, -3.4), new THREE.Vector3(0, 3.3, -3.4)],
    [new THREE.Vector3(0, 0.5, -3.4), new THREE.Vector3(-3.8, 3.3, -3.4)],
  ];
  bracePairs.forEach(([a, b]) => {
    addMemberBetween(braceGroup, mats.steel, geometries, a, b, 0.09);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const tb = new THREE.Mesh(tbGeo, mats.cable);
    tb.position.copy(mid);
    braceGroup.add(tb);
  });

  tagPart(braceGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.x_bracing = braceGroup;
  baseOffsets.x_bracing = braceGroup.position.clone();
  interactables.push(braceGroup);
  root.add(braceGroup);

  // 3. Elevated Floor Diaphragm & Deck
  const deckGroup = new THREE.Group();
  const podGeo = createBeveledBoxGeo(9.2, 0.35, 8.6, 0.03, bevelSeg);
  const railGeo = new THREE.BoxGeometry(9.2, 0.75, 0.12);
  geometries.push(podGeo, railGeo);

  const podium = new THREE.Mesh(podGeo, mats.timber);
  podium.position.set(0, 3.78, 0);
  podium.castShadow = true;
  podium.receiveShadow = true;
  addEdgeHighlight(podium, mats.edgeDark, geometries);
  const frontRail = new THREE.Mesh(railGeo, mats.steel);
  frontRail.position.set(0, 4.3, 4.2);
  deckGroup.add(podium, frontRail);

  tagPart(deckGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.elevated_deck = deckGroup;
  baseOffsets.elevated_deck = deckGroup.position.clone();
  interactables.push(deckGroup);
  root.add(deckGroup);

  // 4. Uplift-Strapped Roof & Coastal House Enclosure
  const houseGroup = new THREE.Group();
  const bodyGeo = createBeveledBoxGeo(8.0, 2.8, 6.2, 0.04, bevelSeg);
  const fasciaGeo = createBeveledBoxGeo(9.4, 0.18, 7.6, 0.02, 1);
  const roofGeo = new THREE.ConeGeometry(6.8, 2.2, 4);
  roofGeo.rotateY(Math.PI / 4);
  geometries.push(bodyGeo, fasciaGeo, roofGeo);

  const body = new THREE.Mesh(bodyGeo, mats.concrete);
  body.position.set(0, 5.35, -0.4);
  body.castShadow = true;
  addEdgeHighlight(body, mats.edgeDark, geometries);
  const fascia = new THREE.Mesh(fasciaGeo, mats.timber);
  fascia.position.set(0, 6.72, -0.4);
  const roof = new THREE.Mesh(roofGeo, mats.accentSteel);
  roof.position.set(0, 7.88, -0.4);
  roof.castShadow = true;
  addEdgeHighlight(roof, mats.edgeLight, geometries);
  houseGroup.add(body, fascia, roof);

  tagPart(houseGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.hipped_roof = houseGroup;
  baseOffsets.hipped_roof = houseGroup.position.clone();
  interactables.push(houseGroup);
  root.add(houseGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

function buildHomeDuplex(
  mats: MaterialBundle,
  geometries: THREE.BufferGeometry[],
  isMobile = false
): BuiltStructure {
  const spec = STRUCTURE_SPECS.home_duplex;
  const root = new THREE.Group();
  const partGroups: Record<string, THREE.Group> = {};
  const baseOffsets: Record<string, THREE.Vector3> = {};
  const interactables: THREE.Object3D[] = [];
  const bevelSeg = isMobile ? 1 : 2;

  const siteGroup = new THREE.Group();
  const groundGeo = new THREE.PlaneGeometry(54, 54);
  groundGeo.rotateX(-Math.PI / 2);
  geometries.push(groundGeo);
  const ground = new THREE.Mesh(groundGeo, mats.terrain);
  ground.receiveShadow = true;
  siteGroup.add(ground);
  root.add(siteGroup);

  // 1. Concrete Podium & Garage Slab
  const podiumGroup = new THREE.Group();
  const slabGeo = createBeveledBoxGeo(11.6, 0.45, 9.6, 0.04, bevelSeg);
  const garageGeo = createBeveledBoxGeo(10.8, 2.6, 8.8, 0.04, bevelSeg);
  geometries.push(slabGeo, garageGeo);

  const slab = new THREE.Mesh(slabGeo, mats.concrete);
  slab.position.set(0, 0.225, 0);
  slab.receiveShadow = true;
  addEdgeHighlight(slab, mats.edgeDark, geometries);
  const garage = new THREE.Mesh(garageGeo, mats.concrete);
  garage.position.set(0, 1.75, 0);
  garage.castShadow = true;
  addEdgeHighlight(garage, mats.edgeDark, geometries);
  podiumGroup.add(slab, garage);
  addContactShadow(podiumGroup, mats, 0, 0.03, 0, 13.5, 11.5, geometries);

  tagPart(podiumGroup, spec.parts[0].key, spec.parts[0].label, spec.parts[0].role);
  partGroups.podium_base = podiumGroup;
  baseOffsets.podium_base = podiumGroup.position.clone();
  interactables.push(podiumGroup);
  root.add(podiumGroup);

  // 2. Central Acoustic Masonry Party Wall
  const partyGroup = new THREE.Group();
  const partyGeo = createBeveledBoxGeo(0.48, 6.2, 9.2, 0.03, bevelSeg);
  geometries.push(partyGeo);
  const party = new THREE.Mesh(partyGeo, mats.timber);
  party.position.set(0, 4.9, 0);
  party.castShadow = true;
  addEdgeHighlight(party, mats.edgeDark, geometries);
  partyGroup.add(party);

  tagPart(partyGroup, spec.parts[1].key, spec.parts[1].label, spec.parts[1].role);
  partGroups.party_wall = partyGroup;
  baseOffsets.party_wall = partyGroup.position.clone();
  interactables.push(partyGroup);
  root.add(partyGroup);

  // 3. Second-Story Twin Residential Bays & Cantilevered Balcony + Glass Guardrails
  const upperGroup = new THREE.Group();
  const bayGeo = createBeveledBoxGeo(4.6, 3.0, 7.6, 0.04, bevelSeg);
  const balconyGeo = createBeveledBoxGeo(4.8, 0.28, 2.4, 0.03, 1);
  const balRailGeo = new THREE.BoxGeometry(4.7, 0.72, 0.06);
  geometries.push(bayGeo, balconyGeo, balRailGeo);

  [-2.8, 2.8].forEach((bx) => {
    const bay = new THREE.Mesh(bayGeo, mats.concrete);
    bay.position.set(bx, 4.55, -0.4);
    bay.castShadow = true;
    addEdgeHighlight(bay, mats.edgeDark, geometries);
    upperGroup.add(bay);

    const bal = new THREE.Mesh(balconyGeo, mats.steel);
    bal.position.set(bx, 3.2, 4.4);
    bal.castShadow = true;
    upperGroup.add(bal);

    const rail = new THREE.Mesh(balRailGeo, mats.glass);
    rail.position.set(bx, 3.7, 5.55);
    upperGroup.add(rail);
  });

  tagPart(upperGroup, spec.parts[2].key, spec.parts[2].label, spec.parts[2].role);
  partGroups.upper_frame = upperGroup;
  baseOffsets.upper_frame = upperGroup.position.clone();
  interactables.push(upperGroup);
  root.add(upperGroup);

  // 4. Parapet Roof & Glazed Clerestory Bays
  const roofGroup = new THREE.Group();
  const roofSlabGeo = createBeveledBoxGeo(11.4, 0.45, 9.0, 0.04, bevelSeg);
  const winGeo = new THREE.BoxGeometry(3.8, 1.8, 0.2);
  geometries.push(roofSlabGeo, winGeo);

  const roofSlab = new THREE.Mesh(roofSlabGeo, mats.accentSteel);
  roofSlab.position.set(0, 6.3, -0.2);
  roofSlab.castShadow = true;
  addEdgeHighlight(roofSlab, mats.edgeLight, geometries);
  roofGroup.add(roofSlab);

  [-2.8, 2.8].forEach((wx) => {
    const win = new THREE.Mesh(winGeo, mats.glass);
    win.position.set(wx, 4.6, 3.45);
    roofGroup.add(win);
  });

  tagPart(roofGroup, spec.parts[3].key, spec.parts[3].label, spec.parts[3].role);
  partGroups.duplex_roof = roofGroup;
  baseOffsets.duplex_roof = roofGroup.position.clone();
  interactables.push(roofGroup);
  root.add(roofGroup);

  return {
    root,
    partGroups,
    baseOffsets,
    interactables,
    setHighlight: () => {},
    invalidateHighlights: () => {},
    dispose: () => {},
  };
}

export function buildStructureModel(
  structureId: StructureId,
  mats: MaterialBundle,
  options?: BuildModelOptions
): BuiltStructure {
  const isMobile = options?.detailLevel === 'mobile';
  const geometries: THREE.BufferGeometry[] = [];
  let built: BuiltStructure;

  if (structureId === 'cable_bridge') {
    built = buildCableBridge(mats, geometries, isMobile);
  } else if (structureId === 'metro_viaduct') {
    built = buildMetroViaduct(mats, geometries, isMobile);
  } else if (structureId === 'flyover_interchange') {
    built = buildFlyoverInterchange(mats, geometries, isMobile);
  } else if (structureId === 'steel_truss') {
    built = buildSteelTruss(mats, geometries, isMobile);
  } else if (structureId === 'diagrid_tower') {
    built = buildDiagridTower(mats, geometries, isMobile);
  } else if (structureId === 'moment_frame') {
    built = buildMomentFrame(mats, geometries, isMobile);
  } else if (structureId === 'mass_timber') {
    built = buildMassTimber(mats, geometries, isMobile);
  } else if (structureId === 'deep_piles') {
    built = buildDeepPiles(mats, geometries, isMobile);
  } else if (structureId === 'retention_wall') {
    built = buildRetentionWall(mats, geometries, isMobile);
  } else if (structureId === 'tunnel_bore') {
    built = buildTunnelBore(mats, geometries, isMobile);
  } else if (structureId === 'slope_stabilization') {
    built = buildSlopeStabilization(mats, geometries, isMobile);
  } else if (structureId === 'marine_berth') {
    built = buildMarineBerth(mats, geometries, isMobile);
  } else if (structureId === 'water_clarifier') {
    built = buildWaterClarifier(mats, geometries, isMobile);
  } else if (structureId === 'reservoir_dam') {
    built = buildReservoirDam(mats, geometries, isMobile);
  } else if (structureId === 'foundation_cutaway') {
    built = buildFoundationCutaway(mats, geometries, isMobile);
  } else if (structureId === 'home_cantilever') {
    built = buildHomeCantilever(mats, geometries, isMobile);
  } else if (structureId === 'home_coastal') {
    built = buildHomeCoastal(mats, geometries, isMobile);
  } else if (structureId === 'home_duplex') {
    built = buildHomeDuplex(mats, geometries, isMobile);
  } else {
    built = buildCableBridge(mats, geometries, isMobile);
  }

  // Per-part hover/selection highlighting without mutating sibling parts' materials
  const highlightMatCache = new Map<string, THREE.Material>();
  let activeHoveredKey: string | null = null;
  let activeSelectedKey: string | null = null;

  for (const grp of Object.values(built.partGroups)) {
    grp.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.baseMaterial = child.material;
      }
    });
  }

  const applyHighlight = (hoveredKey: string | null, selectedKey: string | null) => {
    activeHoveredKey = hoveredKey;
    activeSelectedKey = selectedKey;

    for (const [partKey, grp] of Object.entries(built.partGroups)) {
      const mode =
        partKey === selectedKey ? 'selected' : partKey === hoveredKey ? 'hovered' : 'none';
      grp.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const baseMat = child.userData.baseMaterial as THREE.Material | undefined;
        if (!baseMat) return;
        if (mode === 'none') {
          child.material = baseMat;
          return;
        }
        const cacheKey = `${mode}:${baseMat.uuid}`;
        let hlMat = highlightMatCache.get(cacheKey);
        if (!hlMat) {
          hlMat = baseMat.clone();
          if ('emissive' in hlMat && hlMat.emissive instanceof THREE.Color) {
            hlMat.emissive.setHex(mode === 'selected' ? 0xd95f24 : 0xf59e0b);
            (hlMat as THREE.MeshStandardMaterial).emissiveIntensity =
              mode === 'selected' ? 0.36 : 0.24;
          }
          highlightMatCache.set(cacheKey, hlMat);
        }
        child.material = hlMat;
      });
    }
  };

  built.setHighlight = (hoveredKey: string | null, selectedKey: string | null) => {
    if (hoveredKey === activeHoveredKey && selectedKey === activeSelectedKey) return;
    applyHighlight(hoveredKey, selectedKey);
  };

  built.invalidateHighlights = () => {
    for (const grp of Object.values(built.partGroups)) {
      grp.traverse((child) => {
        if (child instanceof THREE.Mesh && child.userData.baseMaterial) {
          child.material = child.userData.baseMaterial;
        }
      });
    }
    highlightMatCache.forEach((m) => m.dispose());
    highlightMatCache.clear();
    if (activeHoveredKey || activeSelectedKey) {
      applyHighlight(activeHoveredKey, activeSelectedKey);
    }
  };

  const origDispose = built.dispose;
  built.dispose = () => {
    origDispose();
    highlightMatCache.forEach((m) => m.dispose());
    highlightMatCache.clear();
    geometries.forEach((g) => g.dispose());
  };

  return built;
}

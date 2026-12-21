import * as THREE from 'three';
import { FINISH_PALETTES, type FinishId } from '../lib/studio3d.ts';

export interface MaterialBundle {
  concrete: THREE.MeshStandardMaterial;
  steel: THREE.MeshPhysicalMaterial;
  accentSteel: THREE.MeshPhysicalMaterial;
  timber: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  gravel: THREE.MeshStandardMaterial;
  rebar: THREE.MeshStandardMaterial;
  cable: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  edgeLight: THREE.LineBasicMaterial;
  edgeDark: THREE.LineBasicMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
  applyFinish: (finishId: FinishId) => void;
}

const cachedNoiseCanvases = new Map<string, HTMLCanvasElement>();
let cachedShadowCanvas: HTMLCanvasElement | null = null;

function createNoiseCanvas(
  size: number,
  baseR: number,
  baseG: number,
  baseB: number,
  variance: number,
  mode: 'concrete' | 'concreteRough' | 'brushed' | 'weatheredColor' | 'weatheredRough' | 'grain' | 'slateGrid'
): HTMLCanvasElement {
  const cacheKey = `${size}:${baseR}:${baseG}:${baseB}:${variance}:${mode}`;
  const existing = cachedNoiseCanvases.get(cacheKey);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (mode === 'concrete' || mode === 'concreteRough') {
    for (let i = 0; i < 4800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1 + rand() * 3.2;
      const delta = (rand() - 0.5) * variance;
      ctx.fillStyle = `rgba(${Math.max(0, Math.min(255, baseR + delta))}, ${Math.max(
        0,
        Math.min(255, baseG + delta)
      )}, ${Math.max(0, Math.min(255, baseB + delta))}, 0.34)`;
      ctx.fillRect(x, y, r, r);
    }
    // Subtle architectural formwork panel seams
    ctx.strokeStyle = mode === 'concrete' ? 'rgba(135, 130, 122, 0.22)' : 'rgba(220, 220, 220, 0.25)';
    ctx.lineWidth = 1;
    const step = size / 2;
    for (let i = 0; i <= 2; i++) {
      const p = i * step + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (mode === 'brushed') {
    for (let i = 0; i < 720; i++) {
      const y = rand() * size;
      const delta = (rand() - 0.5) * variance;
      ctx.strokeStyle = `rgba(${Math.max(0, Math.min(255, baseR + delta))}, ${Math.max(
        0,
        Math.min(255, baseG + delta)
      )}, ${Math.max(0, Math.min(255, baseB + delta))}, 0.32)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (mode === 'weatheredColor') {
    // Organic patchy corten patina mottling (warm rust + oxidized umber)
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 4 + rand() * 14;
      const h = 3 + rand() * 10;
      const shift = rand();
      const r = Math.min(255, baseR + (shift > 0.5 ? 24 : -18));
      const g = Math.max(0, Math.min(255, baseG + (shift > 0.5 ? 8 : -22)));
      const b = Math.max(0, Math.min(255, baseB + (shift > 0.5 ? -8 : -16)));
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.22)`;
      ctx.fillRect(x, y, w, h);
    }
  } else if (mode === 'weatheredRough') {
    // Patchy matte oxide clusters interspersed with slightly smoother rolled mill scale
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 3 + rand() * 12;
      const delta = (rand() - 0.35) * variance;
      const v = Math.max(85, Math.min(248, baseR + delta));
      ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.35)`;
      ctx.fillRect(x, y, r, r);
    }
  } else if (mode === 'grain') {
    for (let i = 0; i < 280; i++) {
      const y = rand() * size;
      const delta = (rand() - 0.5) * variance;
      ctx.strokeStyle = `rgba(${Math.max(0, Math.min(255, baseR + delta))}, ${Math.max(
        0,
        Math.min(255, baseG + delta * 0.85)
      )}, ${Math.max(0, Math.min(255, baseB + delta * 0.7))}, 0.38)`;
      ctx.lineWidth = 1 + rand() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + (rand() - 0.5) * 6, size * 0.66, y + (rand() - 0.5) * 6, size, y);
      ctx.stroke();
    }
  } else if (mode === 'slateGrid') {
    // Subtle dark slate architectural stage grid
    for (let i = 0; i < 1400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const delta = (rand() - 0.5) * 6;
      ctx.fillStyle = `rgba(${baseR + delta}, ${baseG + delta}, ${baseB + delta}, 0.35)`;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
    ctx.lineWidth = 1;
    const step = size / 8;
    for (let i = 0; i <= 8; i++) {
      const pos = i * step + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }

  cachedNoiseCanvases.set(cacheKey, canvas);
  return canvas;
}

function getRadialShadowCanvas(): HTMLCanvasElement {
  if (cachedShadowCanvas) return cachedShadowCanvas;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, 'rgba(3, 7, 16, 0.72)');
    grad.addColorStop(0.52, 'rgba(4, 10, 22, 0.34)');
    grad.addColorStop(1, 'rgba(4, 10, 22, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  cachedShadowCanvas = canvas;
  return canvas;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getRadialShadowCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTiledTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColorMap: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  if (isColorMap) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

export function createMaterialBundle(
  finishId: FinishId,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): MaterialBundle {
  const palette = FINISH_PALETTES[finishId];
  const textures: THREE.Texture[] = [];

  const concreteColorMap = makeTiledTexture(
    createNoiseCanvas(256, 240, 238, 232, 26, 'concrete'),
    3,
    3,
    true,
    maxAnisotropy
  );
  const concreteBump = makeTiledTexture(
    createNoiseCanvas(256, 138, 138, 138, 46, 'concrete'),
    4,
    4,
    false,
    maxAnisotropy
  );
  const concreteRoughMap = makeTiledTexture(
    createNoiseCanvas(256, 212, 212, 212, 34, 'concreteRough'),
    3,
    3,
    false,
    maxAnisotropy
  );

  const steelBrushedBump = makeTiledTexture(
    createNoiseCanvas(256, 128, 128, 128, 36, 'brushed'),
    3,
    3,
    false,
    maxAnisotropy
  );
  const steelBrushedRough = makeTiledTexture(
    createNoiseCanvas(256, 86, 86, 86, 30, 'brushed'),
    3,
    3,
    false,
    maxAnisotropy
  );
  const steelWeatheredMap = makeTiledTexture(
    createNoiseCanvas(256, 232, 208, 192, 36, 'weatheredColor'),
    3,
    3,
    true,
    maxAnisotropy
  );
  const steelWeatheredRough = makeTiledTexture(
    createNoiseCanvas(256, 178, 178, 178, 92, 'weatheredRough'),
    3,
    3,
    false,
    maxAnisotropy
  );

  const timberColorMap = makeTiledTexture(
    createNoiseCanvas(256, 244, 232, 216, 32, 'grain'),
    3,
    3,
    true,
    maxAnisotropy
  );
  const timberBump = makeTiledTexture(
    createNoiseCanvas(256, 132, 132, 132, 54, 'grain'),
    3,
    3,
    false,
    maxAnisotropy
  );

  const terrainColor = makeTiledTexture(
    createNoiseCanvas(256, 22, 33, 52, 8, 'slateGrid'),
    16,
    16,
    true,
    maxAnisotropy
  );
  const shadowTex = createRadialShadowTexture();

  textures.push(
    concreteColorMap,
    concreteBump,
    concreteRoughMap,
    steelBrushedBump,
    steelBrushedRough,
    steelWeatheredMap,
    steelWeatheredRough,
    timberColorMap,
    timberBump,
    terrainColor,
    shadowTex
  );

  const concrete = new THREE.MeshStandardMaterial({
    color: palette.concreteHex,
    map: concreteColorMap,
    roughnessMap: concreteRoughMap,
    roughness: 0.92,
    metalness: 0.04,
    bumpMap: concreteBump,
    bumpScale: 0.022,
  });

  const isWeathered = finishId === 'weathered_steel';
  const steel = new THREE.MeshPhysicalMaterial({
    color: palette.steelHex,
    map: isWeathered ? steelWeatheredMap : null,
    roughnessMap: isWeathered ? steelWeatheredRough : steelBrushedRough,
    roughness: isWeathered ? 0.72 : 0.30,
    metalness: isWeathered ? 0.74 : 0.88,
    anisotropy: isWeathered ? 0.16 : 0.65,
    bumpMap: steelBrushedBump,
    bumpScale: isWeathered ? 0.024 : 0.012,
    clearcoat: isWeathered ? 0.04 : 0.18,
    clearcoatRoughness: 0.34,
  });

  const accentSteel = new THREE.MeshPhysicalMaterial({
    color: palette.accentHex,
    roughness: 0.30,
    metalness: 0.72,
    anisotropy: 0.45,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
  });

  const timber = new THREE.MeshStandardMaterial({
    color: palette.timberHex,
    map: timberColorMap,
    roughness: 0.68,
    metalness: 0.02,
    bumpMap: timberBump,
    bumpScale: 0.028,
  });

  const asphalt = new THREE.MeshStandardMaterial({
    color: 0x353b42,
    roughness: 0.92,
    metalness: 0.02,
    bumpMap: concreteBump,
    bumpScale: 0.025,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xcbe5f2,
    metalness: 0.08,
    roughness: 0.10,
    transmission: isSoftwareGl ? 0 : 0.76,
    transparent: true,
    opacity: isSoftwareGl ? 0.40 : 1,
    ior: 1.52,
    thickness: 0.55,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const terrain = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: terrainColor,
    roughness: 0.92,
    metalness: 0.04,
  });

  const water = new THREE.MeshPhysicalMaterial({
    color: 0x2f6d7d,
    roughness: 0.16,
    metalness: 0.18,
    clearcoat: 0.88,
    clearcoatRoughness: 0.10,
    transparent: true,
    opacity: 0.86,
  });

  const gravel = new THREE.MeshStandardMaterial({
    color: 0x6f6c66,
    roughness: 0.95,
    metalness: 0.02,
    bumpMap: concreteBump,
    bumpScale: 0.045,
  });

  const rebar = new THREE.MeshStandardMaterial({
    color: 0x874e38,
    roughness: 0.52,
    metalness: 0.78,
  });

  const cable = new THREE.MeshStandardMaterial({
    color: 0xeaf0f5,
    roughness: 0.28,
    metalness: 0.78,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  const edgeLight = new THREE.LineBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.15,
  });

  const edgeDark = new THREE.LineBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.20,
  });

  const allMaterials = [
    concrete,
    steel,
    accentSteel,
    timber,
    asphalt,
    glass,
    terrain,
    water,
    gravel,
    rebar,
    cable,
    contactShadow,
    edgeLight,
    edgeDark,
  ];

  const applyFinish = (nextFinishId: FinishId) => {
    const nextPalette = FINISH_PALETTES[nextFinishId];
    concrete.color.setHex(nextPalette.concreteHex);
    accentSteel.color.setHex(nextPalette.accentHex);
    timber.color.setHex(nextPalette.timberHex);

    const nextWeathered = nextFinishId === 'weathered_steel';
    steel.color.setHex(nextPalette.steelHex);
    steel.map = nextWeathered ? steelWeatheredMap : null;
    steel.roughnessMap = nextWeathered ? steelWeatheredRough : steelBrushedRough;
    steel.roughness = nextWeathered ? 0.72 : 0.30;
    steel.metalness = nextWeathered ? 0.74 : 0.88;
    steel.anisotropy = nextWeathered ? 0.16 : 0.65;
    steel.bumpScale = nextWeathered ? 0.024 : 0.012;
    steel.clearcoat = nextWeathered ? 0.04 : 0.18;
    steel.needsUpdate = true;
  };

  return {
    concrete,
    steel,
    accentSteel,
    timber,
    asphalt,
    glass,
    terrain,
    water,
    gravel,
    rebar,
    cable,
    contactShadow,
    edgeLight,
    edgeDark,
    textures,
    applyFinish,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export function applyFinishPalette(bundle: MaterialBundle, finishId: FinishId): void {
  bundle.applyFinish(finishId);
}

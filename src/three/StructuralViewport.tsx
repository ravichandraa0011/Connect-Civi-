import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  STRUCTURE_SPECS,
  computeExplodedOffset,
  type CameraPresetId,
  type FinishId,
  type StructureId,
} from '../lib/studio3d.ts';
import { applyFinishPalette, createMaterialBundle, type MaterialBundle } from './materials.ts';
import { buildStructureModel, type BuiltStructure } from './models.ts';

export interface SelectedPartInfo {
  key: string;
  label: string;
  role: string;
  materialNote: string;
}

export interface HoveredPartInfo extends SelectedPartInfo {
  x: number;
  y: number;
}

interface StructuralViewportProps {
  structureId: StructureId;
  finishId: FinishId;
  explodeFactor: number;
  cameraPreset: CameraPresetId;
  presetVersion: number;
  hiddenLayers?: Record<string, boolean>;
  selectedPartKey?: string | null;
  onSelectPart: (part: SelectedPartInfo | null) => void;
  onHoverPart?: (part: HoveredPartInfo | null) => void;
}

// Pre-allocated scratch math helpers (zero per-frame GC allocation)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

let cachedSoftwareWebGL: boolean | null = null;

function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareWebGL !== null) return cachedSoftwareWebGL;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareWebGL = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareWebGL = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareWebGL;
  } catch {
    cachedSoftwareWebGL = true;
    return true;
  }
}

function isObjectVisible(obj: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (!curr.visible) return false;
    curr = curr.parent;
  }
  return true;
}

export function StructuralViewport({
  structureId,
  finishId,
  explodeFactor,
  cameraPreset,
  presetVersion,
  hiddenLayers,
  selectedPartKey,
  onSelectPart,
  onHoverPart,
}: StructuralViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isBuilding, setIsBuilding] = useState<boolean>(true);

  const propsRef = useRef({
    structureId,
    finishId,
    explodeFactor,
    cameraPreset,
    presetVersion,
    hiddenLayers,
    selectedPartKey,
    onSelectPart,
    onHoverPart,
  });
  propsRef.current = {
    structureId,
    finishId,
    explodeFactor,
    cameraPreset,
    presetVersion,
    hiddenLayers,
    selectedPartKey,
    onSelectPart,
    onHoverPart,
  };

  const loadedStructureIdRef = useRef<StructureId | null>(null);
  const lastAppliedPresetRef = useRef<{
    structureId: StructureId;
    cameraPreset: CameraPresetId;
    presetVersion: number;
  } | null>(null);
  const sceneStateRef = useRef<{
    requestRender: () => void;
    rebuildModel: (id: StructureId) => void;
    setFinish: (finish: FinishId) => void;
    triggerCameraPreset: (id: StructureId, preset: CameraPresetId) => void;
    syncVisibilityAndHighlight: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const detectMobile = () =>
      (container.clientWidth || window.innerWidth) < 768 ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false);
    const isMobile = detectMobile();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x162235, 36, 82);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 160);
    const initialSpec = STRUCTURE_SPECS[propsRef.current.structureId] ?? STRUCTURE_SPECS.cable_bridge;
    const initialPreset = initialSpec.cameraPresets[propsRef.current.cameraPreset];
    camera.position.set(...initialPreset.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 5;
    controls.maxDistance = 48;
    controls.update();

    // Architectural studio lighting rig: warm key + cool skylight hemisphere + crisp rim
    const keyLight = new THREE.DirectionalLight(0xfff4e2, 2.45);
    keyLight.position.set(16, 24, 14);
    keyLight.castShadow = !isSoftwareGl;
    const shadowSize = isMobile ? 512 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = -18;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.96);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0xc7dcf5, 0.72);
    rimLight.position.set(-14, 12, -16);
    scene.add(rimLight);

    const materials: MaterialBundle = createMaterialBundle(
      propsRef.current.finishId,
      renderer.capabilities.getMaxAnisotropy(),
      isSoftwareGl
    );

    const detailLevel = isMobile ? 'mobile' : 'high';
    const initialModelId = propsRef.current.structureId;
    loadedStructureIdRef.current = initialModelId;
    let currentBuilt: BuiltStructure | null = buildStructureModel(
      initialModelId,
      materials,
      { detailLevel }
    );
    scene.add(currentBuilt.root);
    setIsBuilding(false);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let currentExplode = propsRef.current.explodeFactor;
    let cameraAnimating = false;
    let activeHoverKey: string | null = null;
    let activeSelectedKey: string | null = propsRef.current.selectedPartKey ?? null;
    let lastEmittedHover: { key: string | null; x: number; y: number } = {
      key: null,
      x: -1,
      y: -1,
    };
    let buildToken = 0;
    let buildTimerId = 0;

    function emitHoverPart(next: HoveredPartInfo | null) {
      if (!next) {
        if (lastEmittedHover.key !== null) {
          lastEmittedHover = { key: null, x: -1, y: -1 };
          propsRef.current.onHoverPart?.(null);
        }
        return;
      }
      const roundedX = Math.round(next.x);
      const roundedY = Math.round(next.y);
      const keyChanged = next.key !== lastEmittedHover.key;
      const movedSignificantly =
        Math.abs(roundedX - lastEmittedHover.x) >= 16 ||
        Math.abs(roundedY - lastEmittedHover.y) >= 16;
      if (keyChanged || movedSignificantly) {
        lastEmittedHover = { key: next.key, x: roundedX, y: roundedY };
        propsRef.current.onHoverPart?.({ ...next, x: roundedX, y: roundedY });
      }
    }

    _camGoalPos.set(...initialPreset.position);
    _camGoalTarget.set(...initialPreset.target);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastClockMs = performance.now();

    function applyPartVisibility() {
      if (!currentBuilt) return;
      const hidden = propsRef.current.hiddenLayers ?? {};
      const spec = STRUCTURE_SPECS[propsRef.current.structureId] ?? STRUCTURE_SPECS.cable_bridge;
      for (const part of spec.parts) {
        const grp = currentBuilt.partGroups[part.key];
        const base = currentBuilt.baseOffsets[part.key];
        if (grp) {
          grp.visible = !hidden[part.key];
          if (base) {
            const [ox, oy, oz] = computeExplodedOffset(part.explodeOffset, currentExplode);
            grp.position.set(base.x + ox, base.y + oy, base.z + oz);
          }
        }
      }
      if (activeHoverKey && hidden[activeHoverKey]) {
        activeHoverKey = null;
        emitHoverPart(null);
      }
      if (activeSelectedKey && hidden[activeSelectedKey]) {
        activeSelectedKey = null;
        propsRef.current.onSelectPart(null);
      }
      currentBuilt.setHighlight(activeHoverKey, activeSelectedKey);
    }

    applyPartVisibility();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 16);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function stepScene(delta: number): boolean {
      let needsAnotherFrame = false;

      // Smoothly damp exploded sub-assemblies
      const targetExplode = propsRef.current.explodeFactor;
      if (Math.abs(currentExplode - targetExplode) > 0.001) {
        currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 9, delta);
        needsAnotherFrame = true;
      } else {
        currentExplode = targetExplode;
      }

      if (currentBuilt) {
        const hidden = propsRef.current.hiddenLayers ?? {};
        const spec = STRUCTURE_SPECS[propsRef.current.structureId] ?? STRUCTURE_SPECS.cable_bridge;
        for (const part of spec.parts) {
          const grp = currentBuilt.partGroups[part.key];
          const base = currentBuilt.baseOffsets[part.key];
          if (grp) {
            grp.visible = !hidden[part.key];
            if (base) {
              const [ox, oy, oz] = computeExplodedOffset(part.explodeOffset, currentExplode);
              grp.position.set(base.x + ox, base.y + oy, base.z + oz);
            }
          }
        }
      }

      if (cameraAnimating) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 7, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 7, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 7, delta);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 7, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 7, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 7, delta);

        if (
          camera.position.distanceToSquared(_camGoalPos) < 0.01 &&
          controls.target.distanceToSquared(_camGoalTarget) < 0.01
        ) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          cameraAnimating = false;
        } else {
          needsAnotherFrame = true;
        }
      }

      const moved = controls.update();
      return needsAnotherFrame || Boolean(moved);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min((now - lastClockMs) / 1000, 0.08);
        lastClockMs = now;
        const keepGoing = stepScene(delta);
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (keepGoing || renderDirty) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    controls.addEventListener('start', () => {
      cameraAnimating = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Raycasting for part hover highlight + click/tap selection
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheckMs = 0;

    function resolveHitPart(clientX: number, clientY: number) {
      if (!currentBuilt) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(currentBuilt.interactables, true);
      const visibleHit = hits.find((h) => isObjectVisible(h.object));
      if (!visibleHit) return null;

      const partKey = visibleHit.object.userData.partKey as string | undefined;
      if (!partKey) return null;
      const spec = STRUCTURE_SPECS[propsRef.current.structureId] ?? STRUCTURE_SPECS.cable_bridge;
      const part = spec.parts.find((p) => p.key === partKey);
      if (!part) return null;

      return {
        part: {
          key: part.key,
          label: part.label,
          role: part.role,
          materialNote: part.materialNote,
        },
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    }

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons !== 0 || !currentBuilt || e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastHoverCheckMs < 32) return;
      lastHoverCheckMs = now;

      const found = resolveHitPart(e.clientX, e.clientY);
      const nextHoverKey = found ? found.part.key : null;
      renderer.domElement.style.cursor = found ? 'pointer' : '';

      if (nextHoverKey !== activeHoverKey) {
        activeHoverKey = nextHoverKey;
        currentBuilt.setHighlight(activeHoverKey, activeSelectedKey);
        requestRender();
      }
      emitHoverPart(found ? { ...found.part, x: found.x, y: found.y } : null);
    };

    const onPointerLeave = () => {
      renderer.domElement.style.cursor = '';
      if (activeHoverKey !== null) {
        activeHoverKey = null;
        currentBuilt?.setHighlight(null, activeSelectedKey);
        requestRender();
      }
      emitHoverPart(null);
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6 || !currentBuilt) return;

      const found = resolveHitPart(e.clientX, e.clientY);
      if (found) {
        activeSelectedKey = found.part.key;
        currentBuilt.setHighlight(activeHoverKey, activeSelectedKey);
        propsRef.current.onSelectPart(found.part);
        if (e.pointerType === 'touch') {
          emitHoverPart({ ...found.part, x: found.x, y: found.y });
        }
        requestRender();
        return;
      }

      activeSelectedKey = null;
      currentBuilt.setHighlight(activeHoverKey, null);
      propsRef.current.onSelectPart(null);
      if (e.pointerType === 'touch') {
        emitHoverPart(null);
      }
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
      const mobileNow = detectMobile();
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, mobileNow ? 1.5 : 2)
      );
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    sceneStateRef.current = {
      requestRender,
      rebuildModel: (id: StructureId) => {
        const myToken = ++buildToken;
        setIsBuilding(true);
        activeHoverKey = null;
        activeSelectedKey = propsRef.current.selectedPartKey ?? null;
        emitHoverPart(null);

        const commitBuild = () => {
          if (disposed || myToken !== buildToken) return;
          if (currentBuilt) {
            scene.remove(currentBuilt.root);
            currentBuilt.dispose();
          }
          const buildMobile = detectMobile();
          currentBuilt = buildStructureModel(id, materials, {
            detailLevel: buildMobile ? 'mobile' : 'high',
          });
          scene.add(currentBuilt.root);
          applyPartVisibility();

          const targetSpec = STRUCTURE_SPECS[id] ?? STRUCTURE_SPECS.cable_bridge;
          const preset = targetSpec.cameraPresets[propsRef.current.cameraPreset];
          _camGoalPos.set(...preset.position);
          _camGoalTarget.set(...preset.target);
          if (isSoftwareGl) {
            camera.position.copy(_camGoalPos);
            controls.target.copy(_camGoalTarget);
            controls.update();
            cameraAnimating = false;
          } else {
            cameraAnimating = true;
          }
          setIsBuilding(false);
          requestRender();
        };

        if (isSoftwareGl) {
          commitBuild();
        } else {
          clearTimeout(buildTimerId);
          buildTimerId = window.setTimeout(() => {
            requestAnimationFrame(commitBuild);
          }, 16);
        }
      },
      setFinish: (nextFinish: FinishId) => {
        applyFinishPalette(materials, nextFinish);
        currentBuilt?.invalidateHighlights();
        requestRender();
      },
      triggerCameraPreset: (id: StructureId, presetId: CameraPresetId) => {
        const targetSpec = STRUCTURE_SPECS[id] ?? STRUCTURE_SPECS.cable_bridge;
        const preset = targetSpec.cameraPresets[presetId];
        _camGoalPos.set(...preset.position);
        _camGoalTarget.set(...preset.target);
        if (isSoftwareGl) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          controls.update();
          cameraAnimating = false;
        } else {
          cameraAnimating = true;
        }
        requestRender();
      },
      syncVisibilityAndHighlight: () => {
        activeSelectedKey = propsRef.current.selectedPartKey ?? null;
        applyPartVisibility();
        requestRender();
      },
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearTimeout(buildTimerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      if (currentBuilt) {
        scene.remove(currentBuilt.root);
        currentBuilt.dispose();
      }
      materials.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneStateRef.current = null;
      loadedStructureIdRef.current = null;
      lastAppliedPresetRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (loadedStructureIdRef.current === structureId) return;
    loadedStructureIdRef.current = structureId;
    sceneStateRef.current?.rebuildModel(structureId);
  }, [structureId]);

  useEffect(() => {
    sceneStateRef.current?.setFinish(finishId);
  }, [finishId]);

  useEffect(() => {
    sceneStateRef.current?.requestRender();
  }, [explodeFactor]);

  useEffect(() => {
    sceneStateRef.current?.syncVisibilityAndHighlight();
  }, [hiddenLayers, selectedPartKey]);

  useEffect(() => {
    const prev = lastAppliedPresetRef.current;
    if (!prev) {
      lastAppliedPresetRef.current = { structureId, cameraPreset, presetVersion };
      return;
    }
    if (
      prev.structureId === structureId &&
      prev.cameraPreset === cameraPreset &&
      prev.presetVersion === presetVersion
    ) {
      return;
    }
    lastAppliedPresetRef.current = { structureId, cameraPreset, presetVersion };
    sceneStateRef.current?.triggerCameraPreset(structureId, cameraPreset);
  }, [cameraPreset, presetVersion, structureId]);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
    >
      <div
        ref={mountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing select-none"
        data-testid="three-viewport"
        aria-label="Interactive 3D structural engineering model viewport"
      />

      {isBuilding && (
        <div
          data-testid="viewport-shimmer"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3"
          style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
        >
          <div className="relative h-24 w-48 overflow-hidden rounded-[6px] border border-white/15 bg-white/5">
            <div className="h-full w-full animate-pulse bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          </div>
          <span className="rounded-[4px] border border-white/15 bg-[#0F172A]/90 px-3 py-1 text-[12px] font-medium text-white">
            Building structural assembly...
          </span>
        </div>
      )}
    </div>
  );
}

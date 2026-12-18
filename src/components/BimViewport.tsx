import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowUpRight,
  Box,
  Compass,
  Layers,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildDynamicBimModel,
  getCostColorHex,
  getPhaseForCategory,
  resolveSnBimLayerGroup,
  type BimMeshMetadata,
  type GeneratedBimScene,
} from '../bim/dynamicGenerator';
import type {
  BimDimensionMode,
  Language,
  ThemeMode,
  TranslationBundle,
} from '../i18n/translations';
import { BOQ_CATEGORIES, type BoqItem } from '../types/boq';
import { formatAed } from './BoqCategoryAccordion';

interface BimViewportProps {
  t: TranslationBundle;
  lang: Language;
  theme: ThemeMode;
  items: BoqItem[];
  selectedItemId: string | null;
  compact?: boolean;
  isolatedMode?: boolean;
  onClearIsolation?: () => void;
  onSelectBoqItem: (itemId: string | null, categoryId?: string) => void;
  onOpenBoqItem: (itemId: string, categoryId: string) => void;
}

type CameraPreset = 'iso' | 'top' | 'front';

const DEFAULT_EMPTY_FRAMING: Record<
  CameraPreset,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  iso: { pos: [17, 12.2, 18], look: [0, 1.4, 0] },
  top: { pos: [0.01, 26, 0.01], look: [0, 0.4, 0] },
  front: { pos: [0, 4.5, 22], look: [0, 1.6, 0] },
};

const _boundsBox = new THREE.Box3();
const _boundsCenter = new THREE.Vector3();
const _boundsSize = new THREE.Vector3();

function computeDynamicFraming(
  group: THREE.Group | null,
  preset: CameraPreset
): { pos: [number, number, number]; look: [number, number, number] } {
  if (!group || group.children.length === 0) {
    return DEFAULT_EMPTY_FRAMING[preset];
  }
  _boundsBox.setFromObject(group);
  if (_boundsBox.isEmpty()) {
    return DEFAULT_EMPTY_FRAMING[preset];
  }
  _boundsBox.getCenter(_boundsCenter);
  _boundsBox.getSize(_boundsSize);
  const maxSpan = Math.max(_boundsSize.x, _boundsSize.y * 1.4, _boundsSize.z, 8);
  const dist = THREE.MathUtils.clamp(maxSpan * 1.55, 13, 52);

  if (preset === 'top') {
    return {
      pos: [_boundsCenter.x + 0.01, _boundsCenter.y + dist * 1.15, _boundsCenter.z + 0.01],
      look: [_boundsCenter.x, _boundsCenter.y, _boundsCenter.z],
    };
  }
  if (preset === 'front') {
    return {
      pos: [_boundsCenter.x, _boundsCenter.y + Math.max(3.2, _boundsSize.y * 0.45), _boundsCenter.z + dist],
      look: [_boundsCenter.x, _boundsCenter.y * 0.75, _boundsCenter.z],
    };
  }
  return {
    pos: [
      _boundsCenter.x + dist * 0.78,
      _boundsCenter.y + dist * 0.56,
      _boundsCenter.z + dist * 0.82,
    ],
    look: [_boundsCenter.x, _boundsCenter.y * 0.65, _boundsCenter.z],
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Pre-allocated math helpers (zero per-frame GC allocations)
const _zoomDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _camOffsetStart = new THREE.Vector3();
const _camOffsetEnd = new THREE.Vector3();
const _camSphStart = new THREE.Spherical();
const _camSphEnd = new THREE.Spherical();
const _camSphCurrent = new THREE.Spherical();
const _camLookStart = new THREE.Vector3();
const _camLookEnd = new THREE.Vector3();
const _camPosEnd = new THREE.Vector3();
const _camCurrentOffset = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBlueprintGridTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = isDark ? '#090D16' : '#F8FAFC';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = isDark
      ? 'rgba(56, 189, 248, 0.10)'
      : 'rgba(14, 116, 144, 0.12)';
    ctx.lineWidth = 1;
    const stepMinor = size / 8;
    for (let i = 0; i <= 8; i++) {
      const p = i * stepMinor;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    ctx.strokeStyle = isDark
      ? 'rgba(56, 189, 248, 0.28)'
      : 'rgba(14, 116, 144, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);

    ctx.strokeStyle = isDark
      ? 'rgba(197, 155, 78, 0.55)'
      : 'rgba(197, 155, 78, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 14);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(18, 18);
  return texture;
}

export function BimViewport({
  t,
  lang,
  theme,
  items,
  selectedItemId,
  compact = false,
  isolatedMode = false,
  onClearIsolation,
  onSelectBoqItem,
  onOpenBoqItem,
}: BimViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dimensionMode, setDimensionMode] = useState<BimDimensionMode>('3d');
  const [timelinePhase, setTimelinePhase] = useState<number>(5);
  const [isPlaying4D, setIsPlaying4D] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('iso');

  const activePresetRef = useRef<CameraPreset | null>('iso');
  activePresetRef.current = activePreset;
  const prevActiveCountRef = useRef<number>(0);

  const activeItems = useMemo(
    () => items.filter((item) => item.quantity > 0),
    [items]
  );

  const selectedItem = useMemo(
    () =>
      selectedItemId
        ? items.find((item) => item.id === selectedItemId) ?? null
        : null,
    [items, selectedItemId]
  );

  const cumulativePhaseCost = useMemo(() => {
    return activeItems.reduce((sum, item) => {
      if (item.responsibility === 'by_owner') return sum;
      if (getPhaseForCategory(item.categoryId) <= timelinePhase) {
        return sum + item.quantity * item.unitPrice;
      }
      return sum;
    }, 0);
  }, [activeItems, timelinePhase]);

  const onSelectBoqItemRef = useRef(onSelectBoqItem);
  onSelectBoqItemRef.current = onSelectBoqItem;

  const sceneApiRef = useRef<{
    setCameraPreset: (preset: CameraPreset, durationMs?: number) => void;
    zoomBy: (factor: number) => void;
    applyTheme: (mode: ThemeMode) => void;
    rebuildModel: (
      nextItems: BoqItem[],
      mode: BimDimensionMode,
      phase: number,
      selectedId: string | null,
      isolated: boolean,
      animateReveal?: boolean
    ) => void;
    applyVisualState: (
      nextItems: BoqItem[],
      mode: BimDimensionMode,
      phase: number,
      selectedId: string | null,
      isolated: boolean
    ) => void;
  } | null>(null);

  // 4D Timeline Auto-Play Loop
  useEffect(() => {
    if (!isPlaying4D || dimensionMode !== '4d') return;
    const timer = window.setInterval(() => {
      setTimelinePhase((prev) => {
        if (prev >= 5) {
          setIsPlaying4D(false);
          return 5;
        }
        return prev + 1;
      });
    }, 1250);
    return () => window.clearInterval(timer);
  }, [isPlaying4D, dimensionMode]);

  useEffect(() => {
    if (dimensionMode !== '4d' && isPlaying4D) {
      setIsPlaying4D(false);
    }
  }, [dimensionMode, isPlaying4D]);

  // Core Three.js Initialization
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initWidth = Math.max(container.clientWidth, 320);
    const initHeight = Math.max(container.clientHeight, 320);
    renderer.setSize(initWidth, initHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialDark = theme === 'dark';
    const darkBg = new THREE.Color('#090D16');
    const lightBg = new THREE.Color('#F8FAFC');
    scene.background = initialDark ? darkBg.clone() : lightBg.clone();
    scene.fog = new THREE.FogExp2(initialDark ? 0x090d16 : 0xf8fafc, 0.012);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const initialFraming = DEFAULT_EMPTY_FRAMING.iso;
    const camera = new THREE.PerspectiveCamera(
      45,
      initWidth / initHeight,
      0.1,
      300
    );
    camera.position.set(...initialFraming.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialFraming.look);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 5;
    controls.maxDistance = 85;
    controls.update();

    // 3-Point Engineering Studio Lighting
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.55);
    keyLight.position.set(16, 26, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = -18;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.78);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-16, 12, -16);
    scene.add(rimLight);

    // Blueprint Floor Plane + Glowing Coordinate Grid
    let floorTexture = createBlueprintGridTexture(initialDark);
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    floorTexture.anisotropy = maxAnisotropy;

    const floorGeo = new THREE.PlaneGeometry(76, 76);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTexture,
      roughness: 0.9,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const glowGrid = new THREE.GridHelper(38, 38, 0xc59b4e, 0x38bdf8);
    glowGrid.position.y = 0.015;
    const gridMaterials = Array.isArray(glowGrid.material)
      ? glowGrid.material
      : [glowGrid.material];
    gridMaterials.forEach((m, idx) => {
      m.transparent = true;
      m.opacity = idx === 0 ? 0.65 : 0.25;
    });
    scene.add(glowGrid);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);
    let currentGenerated: GeneratedBimScene | null = null;

    // On-Demand Render Loop with Smooth Spherical Camera & Model Transitions
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;

    const camTransition = {
      active: false,
      startTime: 0,
      durationMs: 850,
      deltaTheta: 0,
    };

    const modelReveal = {
      active: false,
      startTime: 0,
      durationMs: 460,
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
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

        if (modelReveal.active) {
          const tReveal = THREE.MathUtils.clamp(
            (now - modelReveal.startTime) / modelReveal.durationMs,
            0,
            1
          );
          const easedReveal = easeOutCubic(tReveal);
          modelHolder.scale.y = THREE.MathUtils.lerp(0.86, 1.0, easedReveal);
          if (tReveal >= 1) {
            modelHolder.scale.set(1, 1, 1);
            modelReveal.active = false;
          } else {
            renderDirty = true;
          }
        }

        if (camTransition.active) {
          const rawT = THREE.MathUtils.clamp(
            (now - camTransition.startTime) / camTransition.durationMs,
            0,
            1
          );
          const eased = easeInOutCubic(rawT);

          controls.target.lerpVectors(_camLookStart, _camLookEnd, eased);

          _camSphCurrent.radius = THREE.MathUtils.lerp(
            _camSphStart.radius,
            _camSphEnd.radius,
            eased
          );
          _camSphCurrent.phi = THREE.MathUtils.lerp(
            _camSphStart.phi,
            _camSphEnd.phi,
            eased
          );
          _camSphCurrent.theta =
            _camSphStart.theta + camTransition.deltaTheta * eased;

          _camCurrentOffset.setFromSpherical(_camSphCurrent);
          camera.position.copy(controls.target).add(_camCurrentOffset);
          camera.lookAt(controls.target);

          if (rawT >= 1) {
            camera.position.copy(_camPosEnd);
            controls.target.copy(_camLookEnd);
            camTransition.active = false;
            controls.enableDamping = !isSoftwareGl;
            controls.update();
          } else {
            renderDirty = true;
          }
        } else {
          controls.update();
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const applyVisualsInternal = (
      nextItems: BoqItem[],
      mode: BimDimensionMode,
      phase: number,
      selectedId: string | null,
      isolated: boolean
    ) => {
      if (!currentGenerated) return;

      const itemMap = new Map<string, BoqItem>();
      let maxLineTotal = 0;
      for (const it of nextItems) {
        itemMap.set(it.id, it);
        if (it.quantity > 0 && it.responsibility !== 'by_owner') {
          const tVal = it.quantity * it.unitPrice;
          if (tVal > maxLineTotal) maxLineTotal = tVal;
        }
      }

      const selectedTarget = selectedId ? itemMap.get(selectedId) ?? null : null;
      const targetLayer = selectedTarget
        ? resolveSnBimLayerGroup(selectedTarget.code, selectedTarget.canonicalKey)
        : 'other';

      const matchesSelectedMesh = (meta: BimMeshMetadata): boolean => {
        if (!selectedTarget) return false;
        if (meta.boqItemId === selectedTarget.id) return true;
        if (targetLayer !== 'other' && meta.layerGroup === targetLayer) return true;
        return false;
      };

      const hasAnyDirectMatch =
        Boolean(selectedTarget) &&
        currentGenerated.interactiveMeshes.some((m) =>
          matchesSelectedMesh(m.userData as BimMeshMetadata)
        );

      const shouldIsolate = Boolean(isolated && selectedTarget);

      currentGenerated.interactiveMeshes.forEach((mesh) => {
        const meta = mesh.userData as BimMeshMetadata;
        if (!meta) return;

        mesh.visible = mode === '4d' ? meta.phase <= phase : true;

        const mat = mesh.material as THREE.MeshStandardMaterial;
        const liveItem = itemMap.get(meta.boqItemId);

        if (mode === '5d' && liveItem) {
          mat.color.setHex(getCostColorHex(liveItem, maxLineTotal));
        } else {
          mat.color.setHex(meta.baseColorHex);
        }

        const isHighlighted = shouldIsolate
          ? hasAnyDirectMatch
            ? matchesSelectedMesh(meta)
            : meta.categoryId === selectedTarget!.categoryId
          : matchesSelectedMesh(meta);

        if (shouldIsolate) {
          if (isHighlighted) {
            const targetOpacity = meta.baseOpacity ?? 1;
            const nextTransparent = targetOpacity < 1;
            if (mat.transparent !== nextTransparent) {
              mat.transparent = nextTransparent;
              mat.needsUpdate = true;
            }
            mat.opacity = targetOpacity;
            mat.depthWrite = targetOpacity >= 0.99;
            mat.emissive.setHex(0xc59b4e);
            mat.emissiveIntensity = 0.48;
          } else {
            if (!mat.transparent) {
              mat.transparent = true;
              mat.needsUpdate = true;
            }
            mat.opacity = 0.18;
            mat.depthWrite = false;
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        } else {
          const baseOpacity = meta.baseOpacity ?? 1;
          const baseTransparent = baseOpacity < 1;
          if (mat.transparent !== baseTransparent) {
            mat.transparent = baseTransparent;
            mat.needsUpdate = true;
          }
          mat.opacity = baseOpacity;
          mat.depthWrite = true;

          if (isHighlighted) {
            mat.emissive.setHex(0xc59b4e);
            mat.emissiveIntensity = 0.42;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        }
      });

      requestRender();
    };

    // Raycaster Pointer Click Detection (distinguish click vs orbit drag)
    let downX = 0;
    let downY = 0;
    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !currentGenerated) return;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_ndc, camera);
      const visibleMeshes = currentGenerated.interactiveMeshes.filter(
        (m) => m.visible
      );
      const hits = _raycaster.intersectObjects(visibleMeshes, false);

      if (hits.length > 0) {
        const meta = hits[0].object.userData as BimMeshMetadata;
        if (meta?.boqItemId) {
          onSelectBoqItemRef.current(meta.boqItemId, meta.categoryId);
        }
      } else {
        onSelectBoqItemRef.current(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      if (camTransition.active) {
        camTransition.active = false;
        controls.enableDamping = !isSoftwareGl;
      }
      setActivePreset(null);
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const handleContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(entry.contentRect.width, 100);
      const h = Math.max(entry.contentRect.height, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    sceneApiRef.current = {
      setCameraPreset: (preset: CameraPreset, durationMs = 700) => {
        const framing = computeDynamicFraming(
          currentGenerated?.group ?? null,
          preset
        );
        _camLookStart.copy(controls.target);
        _camLookEnd.set(...framing.look);
        _camPosEnd.set(...framing.pos);

        _camOffsetStart.subVectors(camera.position, controls.target);
        if (_camOffsetStart.lengthSq() < 0.0001) {
          _camOffsetStart.set(0.01, 10, 0.01);
        }
        _camOffsetEnd.subVectors(_camPosEnd, _camLookEnd);

        _camSphStart.setFromVector3(_camOffsetStart);
        _camSphEnd.setFromVector3(_camOffsetEnd);
        _camSphStart.phi = THREE.MathUtils.clamp(
          _camSphStart.phi,
          0.001,
          Math.PI / 2 - 0.03
        );
        _camSphEnd.phi = THREE.MathUtils.clamp(
          _camSphEnd.phi,
          0.001,
          Math.PI / 2 - 0.03
        );

        camTransition.deltaTheta = wrapAngleDelta(
          _camSphEnd.theta - _camSphStart.theta
        );
        camTransition.startTime = performance.now();
        camTransition.durationMs = durationMs;
        camTransition.active = true;
        controls.enableDamping = false;
        requestRender();
      },
      zoomBy: (factor: number) => {
        camTransition.active = false;
        controls.enableDamping = !isSoftwareGl;
        _zoomDir.subVectors(camera.position, controls.target);
        const currentLen = _zoomDir.length();
        const nextLen = THREE.MathUtils.clamp(currentLen * factor, 5, 75);
        _zoomDir.setLength(nextLen);
        camera.position.copy(controls.target).add(_zoomDir);
        controls.update();
        setActivePreset(null);
        requestRender();
      },
      applyTheme: (mode: ThemeMode) => {
        const isDark = mode === 'dark';
        scene.background = isDark ? darkBg.clone() : lightBg.clone();
        scene.fog = new THREE.FogExp2(isDark ? 0x090d16 : 0xf8fafc, 0.012);
        const nextTex = createBlueprintGridTexture(isDark);
        nextTex.anisotropy = maxAnisotropy;
        floorMat.map = nextTex;
        floorMat.needsUpdate = true;
        floorTexture.dispose();
        floorTexture = nextTex;
        requestRender();
      },
      rebuildModel: (
        nextItems,
        mode,
        phase,
        selectedId,
        isolated,
        animateReveal = false
      ) => {
        if (currentGenerated) {
          modelHolder.remove(currentGenerated.group);
          currentGenerated.dispose();
          currentGenerated = null;
        }
        currentGenerated = buildDynamicBimModel(nextItems, isSoftwareGl);
        modelHolder.add(currentGenerated.group);
        if (animateReveal && currentGenerated.interactiveMeshes.length > 0) {
          modelHolder.scale.set(1, 0.86, 1);
          modelReveal.startTime = performance.now();
          modelReveal.active = true;
        } else {
          modelHolder.scale.set(1, 1, 1);
          modelReveal.active = false;
        }
        applyVisualsInternal(nextItems, mode, phase, selectedId, isolated);
      },
      applyVisualState: (nextItems, mode, phase, selectedId, isolated) => {
        applyVisualsInternal(nextItems, mode, phase, selectedId, isolated);
      },
    };

    requestRender();

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );
      if (currentGenerated) {
        modelHolder.remove(currentGenerated.group);
        currentGenerated.dispose();
        currentGenerated = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      floorTexture.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Theme sync
  useEffect(() => {
    sceneApiRef.current?.applyTheme(theme);
  }, [theme]);

  // Rebuild pure data-driven 3D geometry whenever active BOQ quantities/coordinates update
  useEffect(() => {
    const activeCount = items.filter((it) => it.quantity > 0).length;
    const firstActivation =
      prevActiveCountRef.current === 0 && activeCount > 0;
    prevActiveCountRef.current = activeCount;

    sceneApiRef.current?.rebuildModel(
      items,
      dimensionMode,
      timelinePhase,
      selectedItemId,
      isolatedMode,
      firstActivation
    );

    if (firstActivation) {
      const targetPreset = activePresetRef.current ?? 'iso';
      setActivePreset(targetPreset);
      sceneApiRef.current?.setCameraPreset(targetPreset, 820);
    }
  }, [items]);

  // Update 4D visibility, 5D cost coloring, and selected mesh isolation/highlight
  useEffect(() => {
    sceneApiRef.current?.applyVisualState(
      items,
      dimensionMode,
      timelinePhase,
      selectedItemId,
      isolatedMode
    );
  }, [items, dimensionMode, timelinePhase, selectedItemId, isolatedMode]);

  const dimModes: { id: BimDimensionMode; label: string }[] = [
    { id: '3d', label: t.bim.dimensions['3d'] },
    { id: '4d', label: t.bim.dimensions['4d'] },
    { id: '5d', label: t.bim.dimensions['5d'] },
  ];

  const selectedCategoryMeta = selectedItem
    ? BOQ_CATEGORIES.find((c) => c.id === selectedItem.categoryId)
    : null;

  return (
    <section
      aria-label={t.bim.sectionTitle}
      className="h-full flex flex-col gap-3"
    >
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {t.bim.sectionTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {t.bim.sectionSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              dir="ltr"
              className="text-xs font-mono tabular-nums text-[#38BDF8]"
            >
              {t.bim.gridScaleLabel}
            </span>
          </div>
        </div>
      )}

      {/* Unobstructed 3D Viewport Container */}
      <div
        className={`relative flex-1 ${
          compact ? 'min-h-[340px]' : 'min-h-[440px]'
        } rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#090D16] overflow-hidden`}
      >
        {webglUnavailable ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-2">
            <Box className="w-8 h-8 text-[#C59B4E]" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {t.bim.webglFallbackTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {t.bim.webglFallbackDesc}
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Top-Start Minimal Readout + Layer Isolation Reset (No backdrop-blur over WebGL) */}
        <div className="pointer-events-none absolute top-3 inset-x-3 flex items-center justify-between gap-3">
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#111827]/95 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <span dir="ltr" className="text-[#C59B4E] font-bold">
                {dimensionMode.toUpperCase()}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {activeItems.length}{' '}
                {lang === 'ar' ? 'بند نشط' : 'active'}
              </span>
            </div>

            {isolatedMode && selectedItem && (
              <button
                type="button"
                onClick={() => onClearIsolation?.()}
                className="px-3 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] text-[11px] font-bold whitespace-nowrap cursor-pointer"
              >
                {t.bim.showAllLayersBtn}
              </button>
            )}
          </div>

          {!compact && (
            <div className="hidden sm:block px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#111827]/95 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
              {t.bim.sceneReadyHint}
            </div>
          )}
        </div>

        {/* Empty State Card when no BOQ items with qty > 0 exist */}
        {!webglUnavailable && activeItems.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm rounded-xl bg-white/95 dark:bg-[#111827]/95 border border-slate-200 dark:border-slate-700 p-5 text-center space-y-2">
              <Box className="w-7 h-7 text-[#C59B4E] mx-auto" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {t.bim.awaitingBoqTitle}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t.bim.awaitingBoqDesc}
              </p>
            </div>
          </div>
        )}

        {/* Selected 3D Mesh -> Live 5D BOQ Inspector Card (hidden in compact preview drawer) */}
        {!compact && selectedItem && (
          <div className="absolute top-14 start-3 z-10 w-72 sm:w-80 rounded-xl bg-white/95 dark:bg-[#111827]/95 border border-[#C59B4E]/60 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C59B4E]">
                  {t.bim.selectedElementTitle}
                </span>
                <div className="flex items-center gap-2">
                  <span
                    dir="ltr"
                    className="font-mono font-bold text-[#38BDF8]"
                  >
                    {selectedItem.code}
                  </span>
                  {selectedCategoryMeta && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {lang === 'ar'
                        ? selectedCategoryMeta.nameAr
                        : selectedCategoryMeta.nameEn}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectBoqItem(null)}
                aria-label="Close element inspector"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white leading-snug">
                {lang === 'ar' ? selectedItem.nameAr : selectedItem.nameEn}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? selectedItem.nameEn : selectedItem.nameAr}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span dir="ltr" className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {selectedItem.quantity} {selectedItem.unit}
              </span>
              {selectedItem.responsibility === 'by_owner' ? (
                <span dir="ltr" className="font-mono font-semibold text-slate-500">
                  {t.bim.byOwnerZero}
                </span>
              ) : (
                <span dir="ltr" className="font-mono tabular-nums font-bold text-[#C59B4E]">
                  AED {formatAed(selectedItem.quantity * selectedItem.unitPrice)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenBoqItem(selectedItem.id, selectedItem.categoryId)
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>{t.bim.openInTableBtn}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Unified Bottom Control Dock (Zero backdrop-blur over WebGL) */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-3xl bg-white/95 dark:bg-[#111827]/95 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 flex flex-col gap-2">
          {/* 4D Timeline Slider + Phase Cost */}
          {dimensionMode === '4d' && (
            <div className="px-2 pb-2 border-b border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {t.bim.phaseNames[timelinePhase - 1]}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {t.bim.phaseValueLabel}:{' '}
                  <span
                    dir="ltr"
                    className="font-mono tabular-nums font-bold text-[#C59B4E]"
                  >
                    AED {formatAed(cumulativePhaseCost)}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (isPlaying4D) {
                      setIsPlaying4D(false);
                    } else {
                      if (timelinePhase >= 5) setTimelinePhase(1);
                      setIsPlaying4D(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8] font-semibold whitespace-nowrap cursor-pointer"
                >
                  {isPlaying4D ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isPlaying4D ? t.bim.pauseTimeline : t.bim.playTimeline}
                  </span>
                </button>

                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  aria-label={t.bim.timelineLabel}
                  value={timelinePhase}
                  onChange={(e) => {
                    setIsPlaying4D(false);
                    setTimelinePhase(Number(e.target.value));
                  }}
                  className="flex-1 accent-[#38BDF8] cursor-pointer"
                />

                <span
                  dir="ltr"
                  className="font-mono tabular-nums font-semibold text-[#38BDF8] whitespace-nowrap"
                >
                  {timelinePhase} / 5
                </span>
              </div>
            </div>
          )}

          {/* Zone Color Legend Strip for 3D / 4D Modes */}
          {dimensionMode !== '5d' && activeItems.length > 0 && (
            <div className="px-2 pb-1.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span>
                {lang === 'ar' ? 'ألوان المناطق الهندسية:' : 'Engineering Zones:'}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#22D3EE]" />
                  <span>{t.boq.zones.mainBuilding}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" />
                  <span>{t.boq.zones.annexes}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                  <span>{t.boq.zones.boundaryWall}</span>
                </span>
              </div>
            </div>
          )}

          {/* 5D Cost Legend Strip */}
          {dimensionMode === '5d' && (
            <div className="px-2 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300">
              <span>{t.bim.costOverlayHint}</span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#C59B4E]" />
                  <span>{t.bim.costLegendHigh}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#38BDF8]" />
                  <span>{t.bim.costLegendMid}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#2DD4BF]" />
                  <span>{t.bim.costLegendLow}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B]" />
                  <span>{t.bim.costLegendOwner}</span>
                </span>
              </div>
            </div>
          )}

          {/* Primary Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="BIM View Dimensions"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#090D16] rounded-lg"
            >
              {dimModes.map((m) => {
                const active = dimensionMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDimensionMode(m.id)}
                    className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#C59B4E] text-[#090D16]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActivePreset('iso');
                  sceneApiRef.current?.setCameraPreset('iso', 680);
                }}
                aria-pressed={activePreset === 'iso'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  activePreset === 'iso'
                    ? 'border-[#C59B4E] text-[#C59B4E] bg-[#C59B4E]/10'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{t.bim.cameras.iso}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePreset('top');
                  sceneApiRef.current?.setCameraPreset('top', 680);
                }}
                aria-pressed={activePreset === 'top'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  activePreset === 'top'
                    ? 'border-[#C59B4E] text-[#C59B4E] bg-[#C59B4E]/10'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{t.bim.cameras.top}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePreset('front');
                  sceneApiRef.current?.setCameraPreset('front', 680);
                }}
                aria-pressed={activePreset === 'front'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  activePreset === 'front'
                    ? 'border-[#C59B4E] text-[#C59B4E] bg-[#C59B4E]/10'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{t.bim.cameras.front}</span>
              </button>

              <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              <button
                type="button"
                onClick={() => sceneApiRef.current?.zoomBy(0.82)}
                title={t.bim.zoomIn}
                aria-label={t.bim.zoomIn}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8] transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sceneApiRef.current?.zoomBy(1.22)}
                title={t.bim.zoomOut}
                aria-label={t.bim.zoomOut}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8] transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePreset('iso');
                  sceneApiRef.current?.setCameraPreset('iso', 720);
                }}
                title={t.bim.cameras.reset}
                aria-label={t.bim.cameras.reset}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#C59B4E] hover:text-[#C59B4E] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

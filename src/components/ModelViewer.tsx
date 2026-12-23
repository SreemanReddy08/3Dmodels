"use client";

import { CameraControls, ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import gsap from "gsap";
import type CameraControlsImpl from "camera-controls";
import { ToneMappingMode } from "postprocessing";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BufferAttribute, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, NeutralToneMapping, NoToneMapping, PerspectiveCamera, RingGeometry, Vector3, type Material } from "three";
import { CameraManager } from "@/core/CameraManager";
import { Highlighter } from "@/core/Highlighter";
import { InteractionManager } from "@/core/InteractionManager";
import { inspectModel } from "@/core/ModelInspector";
import { disposeModel, ModelLoader } from "@/core/ModelLoader";
import { PerformanceManager, QUALITY } from "@/core/PerformanceManager";
import { MOODS } from "@/data/moods";
import { attach, detach, dispatch, getLive, syncDuration, togglePart } from "@/state/controller";
import { useViewer } from "@/state/store";

export interface Inset { right: number; bottom: number; top: number }

/** Main 3D viewer. Everything inside renders on demand: an idle page uses no GPU time. */
export const ModelViewer = memo(function ModelViewer({ inset }: { inset: Inset }) {
  const tier = useViewer((s) => s.tier);
  const dpr = useViewer((s) => s.dpr);
  const q = QUALITY[tier];
  return (
    <Canvas
      frameloop="demand" shadows="percentage" dpr={dpr} camera={{ fov: 30, position: [6, 3, 8] }}
      gl={{ antialias: !q.bloom, powerPreference: "high-performance", stencil: false }}
      onPointerMissed={(e) => e.type === "click" && dispatch({ type: "select", target: null })}
      onCreated={({ gl }) => { gl.domElement.setAttribute("aria-label", "3D model. Drag to rotate, scroll to zoom, right-drag to pan."); gl.domElement.tabIndex = 0; }}
      style={{ touchAction: "none" }}
    >
      <Lighting />
      <Stage inset={inset} />
      <Effects />
    </Canvas>
  );
});

function Effects() {
  const tier = useViewer((s) => s.tier);
  const size = useViewer((s) => s.registry && getLive()?.manager.size) || 5;
  const q = QUALITY[tier];
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => { gl.toneMapping = q.bloom ? NoToneMapping : NeutralToneMapping; invalidate(); }, [gl, q.bloom, invalidate]);
  if (!q.bloom) return null;
  return (
    <EffectComposer multisampling={q.msaa} enableNormalPass={false}>
      {q.ao ? <N8AO aoRadius={size * 0.035} distanceFalloff={size * 0.02} intensity={2.2} quality="medium" halfRes /> : <></>}
      <Bloom mipmapBlur luminanceThreshold={1.15} luminanceSmoothing={0.3} intensity={0.55} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  );
}

/** Scene lighting: one key light with shadows, plus a procedural softbox studio for reflections (no HDR download). */
function Lighting() {
  const mood = useViewer((s) => s.mood);
  const tier = useViewer((s) => s.tier);
  const source = useViewer((s) => s.source?.id);
  const status = useViewer((s) => s.status);
  const { scene, invalidate, gl } = useThree();
  const key = useRef<DirectionalLight>(null);
  const ground = useRef<Mesh>(null);
  const size = (status === "ready" && getLive()?.manager.size) || 5;
  const first = useRef(true);

  const disc = useMemo(() => {
    const g = new RingGeometry(0.0001, 1, 72, 28).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); const t = Math.min(1, Math.max(0, (r - 0.12) / 0.8)); c.set([1, 1, 1, (1 - t * t * (3 - 2 * t)) ], i * 4); }
    g.setAttribute("color", new BufferAttribute(c, 4));
    return g;
  }, []);

  useLayoutEffect(() => {
    const m = MOODS[mood];
    if (!(scene.background instanceof Color)) scene.background = new Color(m.background);
    const k = key.current!;
    const gm = ground.current!.material as MeshStandardMaterial;
    const d = first.current ? 0 : 1.1;
    first.current = false;
    const o = { duration: d, ease: "power2.inOut", overwrite: true, onUpdate: () => invalidate() };
    const bg = new Color(m.background), kc = new Color(m.key), gc = new Color(m.ground);
    gsap.to(scene.background as Color, { r: bg.r, g: bg.g, b: bg.b, ...o });
    gsap.to(k.color, { r: kc.r, g: kc.g, b: kc.b, ...o });
    gsap.to(gm.color, { r: gc.r, g: gc.g, b: gc.b, ...o });
    gsap.to(scene, { environmentIntensity: m.env, ...o });
    gsap.to(k, { intensity: m.intensity, ...o });
    gsap.to(k.position, { x: m.from[0] * size, y: m.from[1] * size, z: m.from[2] * size, ...o });
  }, [mood, scene, invalidate, size]);

  useLayoutEffect(() => {
    const k = key.current!;
    const n = QUALITY[tier].shadows;
    k.shadow.map?.dispose();
    k.shadow.map = null;
    k.shadow.mapSize.set(n, n);
    const c = k.shadow.camera;
    c.left = c.bottom = -size * 0.75; c.right = c.top = size * 0.75; c.near = size * 0.05; c.far = size * 4;
    c.updateProjectionMatrix();
    k.shadow.normalBias = size * 0.0022;
    k.shadow.bias = -0.0002;
    k.shadow.radius = 4;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [tier, size, gl, invalidate]);

  return (
    <>
      <directionalLight ref={key} castShadow />
      <mesh ref={ground} geometry={disc} scale={size * 3.2} position={[0, -size * 0.0008, 0]} receiveShadow renderOrder={-2} raycast={() => null}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={0.94} envMapIntensity={0.55} />
      </mesh>
      <ContactShadows key={`${source}-${status}-${tier}`} position={[0, size * 0.0006, 0]} scale={size * 1.6} far={size * 0.16} blur={1.6} opacity={0.62} resolution={QUALITY[tier].contact} renderOrder={-1} />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#3c4044"]} />
        <Lightformer form="rect" intensity={3.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[9, 3.2, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[0, 5, 5]} rotation-x={Math.PI * 0.75} scale={[9, 1.1, 1]} />
        <Lightformer form="rect" intensity={2.6} position={[-6, 2.2, 1]} rotation-y={Math.PI / 2} scale={[7, 1.6, 1]} />
        <Lightformer form="rect" intensity={1.8} position={[6, 2.4, -1]} rotation-y={-Math.PI / 2} scale={[7, 2.2, 1]} />
        <Lightformer form="rect" intensity={1.3} position={[0, 1.8, -7]} scale={[10, 2, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[0, 2, 7]} rotation-y={Math.PI} scale={[8, 2.6, 1]} />
        <Lightformer form="rect" intensity={0.55} color="#e9e4dc" position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[14, 14, 1]} />
      </Environment>
    </>
  );
}

/** Loads the current source, owns the managers and forwards pointer events. */
function Stage({ inset }: { inset: Inset }) {
  const source = useViewer((s) => s.source);
  const lod = useViewer((s) => QUALITY[s.tier].lod);
  const lamps = useViewer((s) => QUALITY[s.tier].lamps);
  const { gl, invalidate, camera, scene } = useThree();
  const controls = useRef<CameraControlsImpl>(null);
  const turn = useRef<Group>(null);
  const lift = useRef<Group>(null);
  const holder = useRef<Group>(null);
  const cam = useRef<CameraManager>(null);
  const hi = useRef<Highlighter>(null);
  const shown = useRef<{ id: string } | null>(null);
  const [version, setVersion] = useState(0);
  const loader = useMemo(() => new ModelLoader(gl), [gl]);
  useEffect(() => () => loader.dispose(), [loader]);

  const perf = useMemo(() => new PerformanceManager(useViewer.getState, (q) => useViewer.setState(q), new URLSearchParams(location.search).has("quality")), []);

  useLayoutEffect(() => {
    if (!controls.current) return;
    cam.current = new CameraManager(controls.current, camera as PerspectiveCamera, () => ({ width: gl.domElement.clientWidth, height: gl.domElement.clientHeight }));
    hi.current = new Highlighter(invalidate);
    return () => hi.current?.dispose();
  }, [camera, gl, invalidate]);

  useEffect(() => {
    if (!cam.current) return;
    cam.current.inset = inset;
    const live = getLive();
    if (live) cam.current.view(useViewer.getState().view, true);
  }, [inset.right, inset.bottom, inset.top]);

  // Low-end devices get the light version. If the tier drops later, the swap keeps every part's state.
  const url = source?.data ? undefined : lod ? source?.lodUrl ?? source?.url : source?.url;
  useEffect(() => {
    if (!source) return;
    const ctl = new AbortController();
    let cleanup: (() => void) | undefined;
    const keep = shown.current?.id === source.id;
    (async () => {
      try {
        const loaded = await loader.load({ url, data: source.data }, (f) => useViewer.setState({ progress: f }), ctl.signal);
        const model = inspectModel(loaded.scene, loaded.clips, loaded.bytes);
        if (source.origin !== "library" && !model.meta.title) model.registry.title = source.title;
        loaded.scene.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
          o.castShadow = mats.some((m) => !m.transparent);
          o.receiveShadow = true;
        });
        holder.current!.add(loaded.scene);
        const manager = new InteractionManager(model, loaded.scene, lift.current!, invalidate);
        manager.setLampBudget(lamps);
        const c = manager.bounds.getCenter(new Vector3());
        const floor = manager.boxOf(model.registry.components.map((x) => x.id)).min.y;
        const offset = new Vector3(-c.x, -(Number.isFinite(floor) ? Math.min(floor, manager.bounds.min.y) : manager.bounds.min.y), -c.z);
        loaded.scene.position.add(offset);
        lift.current!.position.y = 0;
        cam.current!.frame(manager.bounds, model.meta, offset);
        shown.current = { id: source.id };
        attach({ model, manager, camera: cam.current!, turn: turn.current!, invalidate }, source, keep);
        if (!keep) cam.current!.view("hero", false);
        setVersion((v) => v + 1);
        gsap.fromTo(turn.current!.scale, { x: 0.96, y: 0.96, z: 0.96 }, { x: 1, y: 1, z: 1, duration: keep ? 0 : 0.6, ease: "power3.out", onUpdate: () => invalidate() });
        const unsub = useViewer.subscribe((s, prev) => {
          if (s.parts !== prev.parts || s.materials !== prev.materials || s.clips !== prev.clips || s.explode !== prev.explode) manager.sync(s, prev, syncDuration());
          if (s.selected !== prev.selected) hi.current?.set("select", s.selected ? manager.node(s.selected) : null);
          if (s.hovered !== prev.hovered) hi.current?.set("hover", s.hovered && s.hovered !== s.selected ? manager.node(s.hovered) : null);
          if (s.turntable !== prev.turntable) invalidate();
        });
        cleanup = () => { unsub(); hi.current?.dispose(); detach(); manager.dispose(); disposeModel(loaded.scene); };
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        console.error(e);
        shown.current = null;
        useViewer.setState({ status: "error", registry: null, error: friendly(e as Error) });
      }
    })();
    return () => { ctl.abort(); cleanup?.(); invalidate(); };
  }, [source, url, loader, invalidate]);

  useEffect(() => { getLive()?.manager.setLampBudget(lamps); }, [lamps, version]);

  const last = useRef(0);
  useFrame((_, dt) => {
    const live = getLive();
    const now = performance.now();
    const gap = now - last.current;
    last.current = now;
    const s = useViewer.getState();
    let busy = false;
    const step = Math.min(dt, 0.05);
    if (live) {
      busy = live.manager.update(step, s.parts);
      if (s.turntable && turn.current) { turn.current.rotation.y += step * 0.45; busy = true; }
    }
    if (busy || controls.current?.active) perf.frame(gap);
    if (busy) invalidate();
  });

  useEffect(() => { if (process.env.NEXT_PUBLIC_TEST_HOOK === "1" || new URLSearchParams(location.search).has("test")) Object.assign(window, { __viewer: { store: useViewer, live: getLive, dispatch, scene, gl, camera } }); }, [scene, gl, camera]);

  const pick = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const live = getLive();
    if (!live) return null;
    const parts = useViewer.getState().parts;
    for (const i of e.intersections) { const id = live.manager.partOf(i.object, parts); if (id) return id; }
    return null;
  };
  const hover = useRef(0);

  return (
    <>
      <CameraControls ref={controls} makeDefault />
      <group
        ref={turn}
        onClick={(e) => { if (e.delta > 5) return; e.stopPropagation(); dispatch({ type: "select", target: pick(e) }); }}
        onDoubleClick={(e) => { e.stopPropagation(); const id = pick(e); if (id) togglePart(id); }}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (e.pointerType !== "mouse" || e.buttons || performance.now() - hover.current < 40) return;
          hover.current = performance.now();
          const id = pick(e);
          if (id !== useViewer.getState().hovered) { useViewer.setState({ hovered: id }); gl.domElement.style.cursor = id ? "pointer" : ""; }
        }}
        onPointerLeave={() => { useViewer.setState({ hovered: null }); gl.domElement.style.cursor = ""; }}
      >
        <group ref={lift}><group ref={holder} /></group>
      </group>
    </>
  );
}

function friendly(e: Error) {
  if (/JSON|Unexpected|magic|header|Invalid|unsupported asset/i.test(e.message)) return "This file isn't a valid GLB or glTF model.";
  if (/Failed to fetch|NetworkError/i.test(e.message)) return "The model could not be downloaded. Check your connection and try again.";
  return e.message;
}

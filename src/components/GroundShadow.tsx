"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { DoubleSide, Mesh, MeshBasicMaterial, MeshDepthMaterial, OrthographicCamera, PlaneGeometry, ShaderMaterial, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { HorizontalBlurShader } from "three/examples/jsm/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/examples/jsm/shaders/VerticalBlurShader.js";

/**
 * Soft darkening where the model meets the floor: its underside is drawn from below and blurred.
 * One set of buffers serves every model whatever its size, and all of it is freed on unmount.
 */
export function GroundShadow({ size, resolution, blur = 2.1, opacity = 0.68 }: { size: number; resolution: number; blur?: number; opacity?: number }) {
  const { gl, scene } = useThree();
  const plane = useRef<Mesh>(null);

  const kit = useMemo(() => {
    const a = new WebGLRenderTarget(resolution, resolution);
    const b = new WebGLRenderTarget(resolution, resolution, { depthBuffer: false });
    a.texture.generateMipmaps = b.texture.generateMipmaps = false;
    const depth = new MeshDepthMaterial({ side: DoubleSide, depthTest: false, depthWrite: false });
    depth.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("vec4( vec3( 1.0 - fragCoordZ ), opacity )", "vec4( vec3( 0.0 ), 1.0 - fragCoordZ )"); };
    const h = new ShaderMaterial({ ...HorizontalBlurShader, uniforms: { tDiffuse: { value: a.texture }, h: { value: 0 } }, depthTest: false });
    const v = new ShaderMaterial({ ...VerticalBlurShader, uniforms: { tDiffuse: { value: b.texture }, v: { value: 0 } }, depthTest: false });
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    camera.rotation.x = Math.PI / 2; // look up from the floor
    return { a, b, depth, h, v, camera, quad: new FullScreenQuad(h), geometry: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).scale(1, 1, -1), material: new MeshBasicMaterial({ map: a.texture, transparent: true, depthWrite: false, side: DoubleSide }) };
  }, [resolution]);
  useEffect(() => () => { for (const x of [kit.a, kit.b, kit.depth, kit.h, kit.v, kit.quad, kit.geometry, kit.material]) x.dispose(); }, [kit]);

  useFrame(() => {
    const { a, b, camera, depth, h, v, quad } = kit;
    const half = size * 0.8;
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0, far: size * 0.16 });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const was = { background: scene.background, override: scene.overrideMaterial, target: gl.getRenderTarget(), alpha: gl.getClearAlpha(), shadows: gl.shadowMap.autoUpdate };
    plane.current!.visible = false;
    scene.background = null;
    scene.overrideMaterial = depth;
    gl.setClearAlpha(0);
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(a);
    gl.clear();
    gl.render(scene, camera);
    for (const r of [blur, blur * 0.4]) {
      h.uniforms.h.value = v.uniforms.v.value = r / 256;
      quad.material = h; gl.setRenderTarget(b); quad.render(gl);
      quad.material = v; gl.setRenderTarget(a); quad.render(gl);
    }
    gl.setRenderTarget(was.target);
    gl.setClearAlpha(was.alpha);
    gl.shadowMap.autoUpdate = was.shadows;
    scene.background = was.background;
    scene.overrideMaterial = was.override;
    plane.current!.visible = true;
  });

  return <mesh ref={plane} geometry={kit.geometry} material={kit.material} material-opacity={opacity} scale={[size * 1.6, 1, size * 1.6]} position={[0, size * 0.0006, 0]} renderOrder={-1} raycast={() => null} />;
}

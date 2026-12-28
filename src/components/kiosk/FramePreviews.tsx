"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Environment, useGLTF } from "@react-three/drei";
import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import {
  ACESFilmicToneMapping,
  Box3,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
} from "three";
import type { FrameSku, FrameVariant } from "@/data/frames";
import { applyVariant, isLensName, normalizeGlasses } from "@/components/GlassesModel";
import { SHOP_HDRI } from "@/lib/hdri";

/*
 * Small still 3D pictures of the frames, for the dial and the picks. Not the
 * glasses on the face (GlassesModel) — these never touch tracking or fit.
 */

/**
 * Three-quarter view, facing left and seen from a little above: the frame
 * turned ~34° so its front looks toward the mirror's centre and its arms run
 * back to the right (toward its label), then tipped ~20° so the top of the
 * frame and the arms show — a product-shot angle.
 */
const YAW = -0.6;
const PITCH = 0.35;

/** One frame's 3D preview failing to load must not take the dial (or page) down. */
class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[EyeNetra:wheel] 3D preview failed", err);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The same frame finish as on the face (variant colour, lens tint), product-shot quality. */
function previewMaterial(m: Material, meshName: string, frame: FrameSku, variant: FrameVariant): Material {
  const lens = frame.fit.lensMaterialNames
    ? frame.fit.lensMaterialNames.includes(m.name)
    : isLensName(m.name || meshName);
  const keepTransparent = !lens && m.transparent && /transparent|pad|nose/i.test(m.name || meshName);
  const keepAuthored = !lens && Boolean(m.userData?.keepAuthored);
  let next: MeshStandardMaterial | MeshPhysicalMaterial;
  if (lens) {
    next = new MeshPhysicalMaterial();
    if (m instanceof MeshStandardMaterial) {
      next.map = m.map;
      next.normalMap = m.normalMap;
    }
  } else if (m instanceof MeshStandardMaterial) next = m.clone();
  else if (m instanceof MeshBasicMaterial) next = new MeshStandardMaterial({ color: m.color.clone() });
  else next = new MeshStandardMaterial();
  next.name = m.name;
  if (keepAuthored) {
    next.side = DoubleSide;
    next.envMapIntensity = 1.1;
  } else if (!keepTransparent) applyVariant(next, lens, variant, true, "capture");
  return next;
}

/** A frame for the dial: own materials, three-quarter view, centred, 1 unit wide as seen. */
function PreviewModel({
  frame,
  variant,
  x,
  y,
  width,
}: {
  frame: FrameSku;
  variant: FrameVariant;
  x: number;
  y: number;
  width: number;
}) {
  const { scene } = useGLTF(frame.glbPath);
  const object = useMemo(() => {
    const inner = scene.clone(true) as Group;
    inner.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const next = mats.map((m: Material) => previewMaterial(m, obj.name, frame, variant));
      obj.material = Array.isArray(obj.material) ? next : next[0];
    });
    // Lenses face +Z (the camera), temples run back in −Z, then turn it.
    normalizeGlasses(inner, frame.fit);
    const turned = new Group();
    turned.add(inner);
    // Euler XYZ: turned about the vertical first, then tipped about the
    // screen's horizontal axis (camera slightly above).
    turned.rotation.set(PITCH, YAW, 0);
    const outer = new Group();
    outer.add(turned);
    outer.updateMatrixWorld(true);
    // Fit what the camera sees (front + arms after the turn): centred,
    // exactly 1 unit wide, so every frame fills its slot the same way.
    const box = new Box3().setFromObject(outer);
    const size = box.getSize(new Vector3());
    turned.position.sub(box.getCenter(new Vector3()));
    outer.scale.setScalar(1 / Math.max(size.x, 1e-4));
    return outer;
  }, [scene, frame, variant]);

  useEffect(
    () => () =>
      object.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m: Material) => m.dispose());
      }),
    [object],
  );

  return (
    <group position={[x, y, 0]} scale={width}>
      <primitive object={object} />
    </group>
  );
}

/** Hands the canvas's invalidate to the dial, so a turn renders frame by frame. */
function InvalidateBridge({ invalidateRef }: { invalidateRef: React.RefObject<(() => void) | null> }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidateRef.current = () => invalidate();
    return () => {
      invalidateRef.current = null;
    };
  }, [invalidate, invalidateRef]);
  return null;
}

/** A frame picture: centre (px from the canvas's top left) and width (px). */
export type PreviewItem = {
  key: string | number;
  frame: FrameSku;
  variant: FrameVariant;
  x: number;
  y: number;
  width: number;
};

/**
 * Draws the frames at given pixel positions on one transparent canvas (W × H
 * px). Rendered on demand only — when an item moves, changes colour or
 * finishes loading — so a still screen costs nothing.
 */
export function FramePreviews({
  W,
  H,
  items,
  invalidateRef,
}: {
  W: number;
  H: number;
  items: PreviewItem[];
  invalidateRef?: React.RefObject<(() => void) | null>;
}) {
  return (
    <Canvas
      orthographic
      frameloop="demand"
      dpr={[1, 1.25]}
      camera={{ zoom: 1, position: [0, 0, 600], near: 1, far: 2000 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => {
        gl.outputColorSpace = SRGBColorSpace;
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.setClearColor(0x000000, 0);
      }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {invalidateRef ? <InvalidateBridge invalidateRef={invalidateRef} /> : null}
      <ambientLight intensity={0.35} />
      <directionalLight position={[200, 300, 500]} intensity={1.3} />
      <Suspense fallback={null}>
        <Environment files={SHOP_HDRI} background={false} />
      </Suspense>
      {items.map((it) => (
        <PreviewBoundary key={it.key}>
          <Suspense fallback={null}>
            {/* Pixels → orthographic world units (origin at the centre, y up). */}
            <PreviewModel frame={it.frame} variant={it.variant} x={it.x - W / 2} y={H / 2 - it.y} width={it.width} />
          </Suspense>
        </PreviewBoundary>
      ))}
    </Canvas>
  );
}

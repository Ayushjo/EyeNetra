// Real frames 3D-scanned by the scanner vendor's demo (9 Dec 2026), converted
// with Blender: auto-aligned to the try-on convention (mm, X width, Y up,
// front at z=0, temples toward -Z), decimated to ~60k triangles, exported GLB.
// - Rockit Colour: textured colour scan (OBJ + JPG). The scan has no lens
//   surfaces (open rims), so clear lenses are added from the measured rim
//   openings (51.5 × 32.5 mm — matches the "51" on the temple: 51□22-143).
// - Einstar 2: geometry-only STL of a half-rim frame with lenses; scanned with
//   one temple, so the complete half was mirrored. Lens / frame split by
//   geometry (forward-facing surface below the top bar). Colour is not in the
//   scan — the variants below are choices, not the real frame's colour.
import type { FrameSku } from "./frames";

export const SCANNED_FRAMES: FrameSku[] = [
  {
    id: "scan-rockit",
    name: "Rockit (3D scan)",
    glbPath: "/models/scans/rockit-colour.glb",
    thumbnailColor: "#1a1a1a",
    fit: {
      lensMaterialNames: ["Lens"],
      frameWidthMm: 148,
      lensSpanMm: 124,
      templeLengthMm: 143,
      bridgeWidthMm: 22,
      nosePadOffsetMm: 2,
      modelEuler: [0, 0, 0],
      scaleMul: 1.3,
      yOffsetFrac: 0.055,
      perspYOffsetCm: 0,
      perspScaleTune: 1.0,
    },
    variants: [
      {
        // White = show the scanned texture as captured.
        id: "scan-rockit-original",
        name: "As scanned",
        frameColor: "#ffffff",
        lensColor: "#8a96a3",
        lensOpacity: 0.2,
        metalness: 0.05,
        roughness: 0.45,
      },
    ],
  },
  {
    id: "scan-einstar",
    name: "Half-rim (3D scan)",
    glbPath: "/models/scans/einstar-halfrim.glb",
    thumbnailColor: "#3a3d42",
    fit: {
      lensMaterialNames: ["Lens"],
      frameWidthMm: 136,
      lensSpanMm: 122,
      templeLengthMm: 140,
      bridgeWidthMm: 18,
      nosePadOffsetMm: 2,
      modelEuler: [0, 0, 0],
      scaleMul: 1.3,
      yOffsetFrac: 0.055,
      perspYOffsetCm: 0,
      perspScaleTune: 1.0,
    },
    variants: [
      {
        id: "scan-einstar-gunmetal",
        name: "Gunmetal",
        frameColor: "#3a3d42",
        lensColor: "#9aa6b2",
        lensOpacity: 0.22,
        // Scans keep a little surface texture: strong metal reflections exaggerate it.
        metalness: 0.3,
        roughness: 0.5,
      },
      {
        id: "scan-einstar-black",
        name: "Matte Black",
        frameColor: "#1c1c1c",
        lensColor: "#9aa6b2",
        lensOpacity: 0.22,
        metalness: 0.1,
        roughness: 0.55,
      },
    ],
  },
];

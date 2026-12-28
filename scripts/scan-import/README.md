# Importing 3D-scanned frames into the try-on

Blender (headless) scripts used for the scanner vendor's demo scans (Dec 2026).
`B=/Applications/Blender.app/Contents/MacOS/Blender`

1. Align to the try-on convention (mm, X = width, Y = up, front at z = 0, temples toward −Z):
   - complete, symmetric scan: `$B -b --python 1_align_symmetric.py -- scan.obj out/rockit_al`
     (thinnest PCA axis = up, mirror-symmetry sweep = width, heavier end = front)
   - scan with lenses / a missing temple: `$B -b --python 1_align_by_lens.py -- scan.stl out/einstar_al`
     (dominant flat surface = lens plane)
2. Fix-ups:
   - one temple missing → `2_mirror_half_split_lens.py -- out/einstar` keeps the complete half,
     bisects at x = 0, mirrors, welds the seam, and splits Lens / Frame materials
     (lens = front sheet below the arched top bar; per-column bar edge; majority-vote clean-up),
     then smooths scanner noise on the frame. Flip / BAR height are scan-specific — check renders.
   - open rims (no lens surfaces) → `2_add_lenses_to_open_rims.py -- out/rockit` flood-fills each
     rim opening in the front projection and adds a lens sheet 1.5 mm larger, tucked under the rim.
3. `$B -b --python 3_decimate_export_glb.py -- in.blend public/models/scans/x.glb 60000`
   (strips scanner vertex colours, decimates, exports Y-up as-is with JPEG textures).
4. `python3 4_set_lens_blend.py public/models/scans/x.glb` — Blender exports the lens as solid;
   the try-on test needs it see-through.
5. Add a SKU in `src/data/scannedFrames.ts` (lensSpanMm from the frame's size marking, e.g. 51□22 → 124).

`check_render.py -- file.blend prefix` writes front / top / side workbench renders for checking.

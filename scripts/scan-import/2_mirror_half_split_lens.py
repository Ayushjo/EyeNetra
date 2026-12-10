import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector
out = sys.argv[sys.argv.index("--")+1]
bpy.ops.wm.open_mainfile(filepath=out + "_al.blend")
ob = [o for o in bpy.data.objects if o.type == "MESH"][0]
me = ob.data
# 1) flip upside-down: rotate 180° about Z (x→-x, y→-y)
for v in me.vertices: v.co.x, v.co.y = -v.co.x, -v.co.y
me.update()
X = np.array([v.co[:] for v in me.vertices])
# which side has the temple? (points far behind the front)
far = X[X[:, 2] < -40]
side = 1 if far[:, 0].mean() > 0 else -1
print("temple side", side, "far pts", len(far))
# Frames are mirror-symmetric: keep the complete half (with the temple), mirror it.
bm = bmesh.new(); bm.from_mesh(me)
# cut exactly on x = 0 so both halves share the seam vertices
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), dist=1e-4)
kill = [v for v in bm.verts if v.co.x * side < -1e-3]
bmesh.ops.delete(bm, geom=kill, context="VERTS")
half = list(bm.faces)
dup = bmesh.ops.duplicate(bm, geom=half)
for g in dup["geom"]:
    if isinstance(g, bmesh.types.BMVert): g.co.x = -g.co.x
bmesh.ops.reverse_faces(bm, faces=[g for g in dup["geom"] if isinstance(g, bmesh.types.BMFace)])
seam = [v for v in bm.verts if abs(v.co.x) < 1e-3]
bmesh.ops.remove_doubles(bm, verts=seam, dist=1e-3)
print("mirrored half faces", len(half), "seam verts", len(seam))
bm.to_mesh(me); bm.free(); me.update()
# 2) split lens vs frame by face: lens = forward-facing, inside the lens zone (below the top bar, outside the bridge)
X = np.array([v.co[:] for v in me.vertices])
front = X[X[:, 2] > -8]
top = front[:, 1].max()
frame_mat = bpy.data.materials.new("Frame"); lens_mat = bpy.data.materials.new("Lens")
me.materials.clear(); me.materials.append(frame_mat); me.materials.append(lens_mat)
# front surface height map: max z per 1 mm (x, y) cell over the front region
FR = X[X[:, 2] > -16]
ix = np.floor(FR[:, 0]).astype(int); iy = np.floor(FR[:, 1]).astype(int)
zmax = {}
for a_, b_, z_ in zip(ix, iy, FR[:, 2]):
    k = (a_, b_)
    if z_ > zmax.get(k, -1e9): zmax[k] = z_
# top edge of the bar per 1 mm column (the bar is arched, so a straight cut is ragged)
topx = {}
for p_ in FR:
    k = math.floor(p_[0])
    if p_[1] > topx.get(k, -1e9): topx[k] = p_[1]
BAR = 2.8
n_lens = 0
for p in me.polygons:
    c = p.center
    zf = zmax.get((math.floor(c.x), math.floor(c.y)), None)
    t = topx.get(math.floor(c.x), top)
    is_lens = (c.z > -16 and c.y < t - BAR and abs(c.x) > 9.5 and zf is not None and c.z > zf - 3.0)
    p.material_index = 1 if is_lens else 0
# clean the boundary: two passes of majority vote over edge-neighbours
import bmesh as _bm
b = _bm.new(); b.from_mesh(me); b.faces.ensure_lookup_table()
for _ in range(2):
    new = []
    for f in b.faces:
        nb = {g.index for e in f.edges for g in e.link_faces if g.index != f.index}
        votes = sum(b.faces[i].material_index for i in nb)
        new.append(1 if votes * 2 > len(nb) else 0 if votes * 2 < len(nb) else f.material_index)
    for f, m in zip(b.faces, new): f.material_index = m
b.to_mesh(me); b.free(); me.update()
n_lens = sum(1 for p in me.polygons if p.material_index == 1)
print("lens faces", n_lens, "of", len(me.polygons))
# smooth scanner surface noise on the frame (the lens is already smooth)
b = bmesh.new(); b.from_mesh(me)
fv = list({v for f in b.faces if f.material_index == 0 for v in f.verts})
for _ in range(4):
    bmesh.ops.smooth_vert(b, verts=fv, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
b.to_mesh(me); b.free(); me.update()
bpy.ops.wm.save_as_mainfile(filepath=out + "_fixed.blend")

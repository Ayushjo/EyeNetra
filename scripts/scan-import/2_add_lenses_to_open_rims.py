import bpy, bmesh, sys
import numpy as np
from collections import deque
pre = sys.argv[sys.argv.index("--")+1]
bpy.ops.wm.open_mainfile(filepath=pre + "_al.blend")
for o in list(bpy.data.objects):
    if o.type != "MESH": bpy.data.objects.remove(o)
ob = [o for o in bpy.data.objects if o.type == "MESH"][0]
X = np.array([v.co[:] for v in ob.data.vertices])
F = X[X[:, 2] > -10]                       # the frame front
G = 0.5
x0, y0 = F[:, 0].min(), F[:, 1].min()
W = int((F[:, 0].max() - x0) / G) + 2; H = int((F[:, 1].max() - y0) / G) + 2
occ = np.zeros((W, H), bool)
occ[((F[:, 0] - x0) / G).astype(int), ((F[:, 1] - y0) / G).astype(int)] = True
# close pinholes in the scanned rim
from itertools import product
occ2 = occ.copy()
for dx, dy in product((-1, 0, 1), repeat=2):
    occ2 |= np.roll(np.roll(occ, dx, 0), dy, 1)
def flood(cx, cy):
    i, j = int((cx - x0) / G), int((cy - y0) / G)
    seen = np.zeros_like(occ2); q = deque([(i, j)]); seen[i, j] = True
    while q:
        a, b = q.popleft()
        for da, db in ((1,0),(-1,0),(0,1),(0,-1)):
            u, v = a + da, b + db
            if 0 <= u < W and 0 <= v < H and not seen[u, v] and not occ2[u, v]:
                seen[u, v] = True; q.append((u, v))
    return seen
lens_mat = bpy.data.materials.new("Lens")
me = bpy.data.meshes.new("LensMesh"); bm = bmesh.new()
for side in (-1, 1):
    m = flood(side * 36.0, 0.0)
    if m.sum() > W * H * 0.4:
        raise SystemExit("flood leaked — rim not closed")
    # grow 1.5 mm so the lens edge tucks under the rim
    for _ in range(3):
        g = m.copy()
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)): g |= np.roll(np.roll(m, dx, 0), dy, 1)
        m = g
    ii, jj = np.nonzero(m)
    print("lens", side, "cells", len(ii), "x", round(x0 + ii.min()*G,1), round(x0 + ii.max()*G,1), "y", round(y0 + jj.min()*G,1), round(y0 + jj.max()*G,1))
    verts = {}
    def V(a, b):
        k = (a, b)
        if k not in verts: verts[k] = bm.verts.new((x0 + a * G, y0 + b * G, -3.0))
        return verts[k]
    for a, b in zip(ii, jj):
        bm.faces.new((V(a, b), V(a + 1, b), V(a + 1, b + 1), V(a, b + 1)))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.01)
bm.to_mesh(me); bm.free()
lo = bpy.data.objects.new("Lens", me); bpy.context.scene.collection.objects.link(lo)
me.materials.append(lens_mat)
for m in ob.data.materials:
    if m.name.startswith("_texture"): m.name = "Frame"
# join into one object so export carries both materials
bpy.ops.object.select_all(action="DESELECT")
ob.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.join()
bpy.ops.wm.save_as_mainfile(filepath=pre + "_lens.blend")

import bpy, sys, math, json
import numpy as np
from mathutils import Vector, Matrix, kdtree
args = sys.argv[sys.argv.index("--")+1:]
path, out_prefix = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
if path.endswith(".obj"): bpy.ops.wm.obj_import(filepath=path)
else: bpy.ops.wm.stl_import(filepath=path)
ob = bpy.context.selected_objects[0]
bpy.context.view_layer.objects.active = ob
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
P = np.array([v.co[:] for v in ob.data.vertices])
c = P.mean(0); Q = P - c
w, V = np.linalg.eigh(np.cov(Q.T))         # ascending
up = V[:, 0]                                 # thinnest = vertical
a, b = V[:, 2], V[:, 1]
# sample for speed
rng = np.random.default_rng(0); S = Q[rng.choice(len(Q), min(6000, len(Q)), replace=False)]
kd = kdtree.KDTree(len(S))
for i, p in enumerate(S): kd.insert(p, i)
kd.balance()
best = None
for deg in range(0, 180, 2):
    t = math.radians(deg); ax = math.cos(t)*a + math.sin(t)*b
    # mirror about plane through the centroid along ax, but allow a shift
    proj = S @ ax
    for shift in np.linspace(-15, 15, 13):
        M = S - 2*np.outer(proj - shift, ax)
        d = np.mean([kd.find(p)[2] for p in M[::6]])
        if best is None or d < best[0]: best = (d, deg, shift, ax)
d, deg, shift, xax = best
zax = np.cross(xax, up); zax /= np.linalg.norm(zax)
yax = up
R = np.stack([xax, yax, zax])               # rows = new axes
X = Q @ R.T
X[:,0] -= shift
# front = end of z with more mass near the extreme
zmin, zmax = X[:,2].min(), X[:,2].max()
n_hi = np.sum(X[:,2] > zmax - 15); n_lo = np.sum(X[:,2] < zmin + 15)
if n_lo > n_hi: X[:,2] *= -1; X[:,0] *= -1
# up: temples (back half) sit above the front's centre
front = X[X[:,2] > X[:,2].max() - 12]; back = X[X[:,2] < X[:,2].max() - 40]
if back[:,1].mean() < front[:,1].mean(): X[:,1] *= -1; X[:,0] *= -1
# origin: x centred, y = centre of front, z = front at 0
front = X[X[:,2] > X[:,2].max() - 12]
X[:,1] -= (front[:,1].min()+front[:,1].max())/2
X[:,2] -= X[:,2].max()
for v, p in zip(ob.data.vertices, X): v.co = Vector(p)
ob.data.update()
print("SYM", round(d,3), "deg", deg, "shift", round(shift,1))
print("SIZE", np.round(X.max(0)-X.min(0),1), "MIN", np.round(X.min(0),1), "MAX", np.round(X.max(0),1))
# orientation was decided; save .blend for later steps
bpy.ops.wm.save_as_mainfile(filepath=out_prefix + ".blend")
# quick renders (workbench) front / top / side
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"; sc.render.resolution_x = 900; sc.render.resolution_y = 600
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE" if path.endswith(".obj") else "MATERIAL"
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 200
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
for name, loc, rot in [("front",(0,0,400),(0,0,0)),("top",(0,400,-70),(-math.pi/2,0,0)),("side",(400,0,-70),(0,math.pi/2,0)),("persp",(260,140,260),None)]:
    co.location = loc
    if rot: co.rotation_euler = rot
    else:
        d = Vector((0,0,-60)) - Vector(loc); co.rotation_euler = d.to_track_quat('-Z','Y').to_euler(); cam.type="PERSP"
    sc.render.filepath = f"{out_prefix}_{name}.png"; bpy.ops.render.render(write_still=True)

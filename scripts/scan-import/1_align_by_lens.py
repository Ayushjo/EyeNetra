import bpy, sys, math
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index("--")+1:]
path, out_prefix = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(filepath=path)
ob = bpy.context.selected_objects[0]
me = ob.data
P = np.array([v.co[:] for v in me.vertices])
F = np.array([p.normal[:] for p in me.polygons]); A = np.array([p.area for p in me.polygons]); C = np.array([p.center[:] for p in me.polygons])
# dominant normal direction (sign-agnostic): area-weighted 3x3 scatter of normals
S = (F * A[:, None]).T @ F
w, V = np.linalg.eigh(S); fwd = V[:, 2]
mask = np.abs(F @ fwd) > math.cos(math.radians(20))
L = C[mask]; Lc = L - L.mean(0)
Lp = Lc - np.outer(Lc @ fwd, fwd)
w2, V2 = np.linalg.eigh(np.cov(Lp.T))
xax = V2[:, 2]; xax -= fwd * (xax @ fwd); xax /= np.linalg.norm(xax)
yax = np.cross(fwd, xax)
R = np.stack([xax, yax, fwd])
X = (P - L.mean(0)) @ R.T
# forward sign: temples go back (negative z)
if np.median(X[:, 2]) > 0: X[:, 2] *= -1; X[:, 0] *= -1
front = X[X[:, 2] > -8]; back = X[X[:, 2] < -40]
if back[:, 1].mean() < front[:, 1].mean(): X[:, 1] *= -1; X[:, 0] *= -1
front = X[X[:, 2] > -8]
X[:, 0] -= (front[:, 0].min() + front[:, 0].max()) / 2
X[:, 1] -= (front[:, 1].min() + front[:, 1].max()) / 2
X[:, 2] -= X[:, 2].max()
for v, p in zip(me.vertices, X): v.co = Vector(p)
me.update()
print("LENSFACES", int(mask.sum()), "SIZE", np.round(X.max(0) - X.min(0), 1), "MIN", np.round(X.min(0), 1), "MAX", np.round(X.max(0), 1))
print("FRONT width", round(front[:,0].max()-front[:,0].min(),1))
bpy.ops.wm.save_as_mainfile(filepath=out_prefix + ".blend")
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"; sc.render.resolution_x = 900; sc.render.resolution_y = 600
sc.display.shading.light = "STUDIO"
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 220
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
for name, loc, rot in [("front",(0,0,400),(0,0,0)),("top",(0,400,-70),(-math.pi/2,0,0))]:
    co.location = loc; co.rotation_euler = rot
    sc.render.filepath = f"{out_prefix}_{name}.png"; bpy.ops.render.render(write_still=True)

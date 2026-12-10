import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index("--")+1:]
bpy.ops.wm.open_mainfile(filepath=a[0]); pre = a[1]
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == "CAMERA": bpy.data.objects.remove(o)
sc.render.engine = "BLENDER_WORKBENCH"; sc.render.resolution_x = 900; sc.render.resolution_y = 600
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = a[2] if len(a) > 2 else "MATERIAL"
for m in bpy.data.materials:
    if m.name.startswith("Lens"): m.diffuse_color = (0.3, 0.6, 0.9, 1)
    elif m.name.startswith("Frame"): m.diffuse_color = (0.15, 0.15, 0.17, 1)
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 220
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
for name, loc, rot in [("front",(0,0,400),(0,0,0)),("top",(0,400,-70),(-math.pi/2,0,0)),("side",(400,0,-70),(0,math.pi/2,0))]:
    co.location = loc; co.rotation_euler = rot
    sc.render.filepath = f"{pre}_{name}.png"; bpy.ops.render.render(write_still=True)

import bpy, sys
a = sys.argv[sys.argv.index("--")+1:]
src, out, target = a[0], a[1], int(a[2])
bpy.ops.wm.open_mainfile(filepath=src)
for o in list(bpy.data.objects):
    if o.type != "MESH": bpy.data.objects.remove(o)
ob = [o for o in bpy.data.objects if o.type == "MESH"][0]
ob.name = "Glasses"
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
for m in ob.data.materials:
    if m.name.startswith("_texture") or m.name.startswith("Rockit"): m.name = "Frame"
print("color attrs", [a.name for a in ob.data.color_attributes])
for a in list(ob.data.color_attributes):
    ob.data.color_attributes.remove(a)   # scanner colour noise; the variant sets the colour
n0 = len(ob.data.polygons)
mod = ob.modifiers.new("dec", "DECIMATE"); mod.ratio = min(1.0, target / n0)
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.object.shade_smooth()
print("faces", n0, "->", len(ob.data.polygons), "materials", [m.name for m in ob.data.materials])
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=False, use_selection=True,
                          export_image_format="JPEG", export_apply=True)

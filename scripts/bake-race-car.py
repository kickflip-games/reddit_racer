import bpy, sys, math
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
source=Path(sys.argv[sys.argv.index('--')+1]).resolve()
dest=Path(sys.argv[sys.argv.index('--')+2]).resolve()
bpy.ops.import_scene.gltf(filepath=str(source))
palette=bpy.data.images.load(str(source.parent/'Textures'/'colormap.png'),check_existing=True)
w,h=palette.size
rgba=list(palette.pixels[:])
def linear(v):
    return v/12.92 if v <= 0.04045 else ((v+0.055)/1.055)**2.4
paint=bpy.data.materials.new('Baked Kenney palette')
paint.use_nodes=True
shader=paint.node_tree.nodes.get('Principled BSDF')
shader.inputs['Metallic'].default_value=0
shader.inputs['Roughness'].default_value=1
v=paint.node_tree.nodes.new('ShaderNodeVertexColor')
v.layer_name='Paint'
paint.node_tree.links.new(v.outputs['Color'],shader.inputs['Base Color'])
for ob in tuple(bpy.context.scene.objects):
    if ob.type != 'MESH':continue
    mesh=ob.data
    # Keep the silhouette and all four wheel pivots; simplify the tread and hubs.
    if ob.name.startswith('wheel-'):
        dec=ob.modifiers.new('Simplify wheel', 'DECIMATE')
        dec.ratio=0.23
        dec.use_collapse_triangulate=True
        bpy.context.view_layer.objects.active=ob
        bpy.ops.object.modifier_apply(modifier=dec.name)
        mesh=ob.data
    uv=mesh.uv_layers.active
    color=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='CORNER')
    for i, loop in enumerate(uv.data):
        x=min(w-1,max(0,math.floor(loop.uv.x*w)))
        y=min(h-1,max(0,math.floor(loop.uv.y*h)))
        r,g,b,a=rgba[4*(y*w+x):4*(y*w+x+1)]
        color.data[i].color=(linear(r),linear(g),linear(b),a)
    while mesh.uv_layers:mesh.uv_layers.remove(mesh.uv_layers[0])
    mesh.materials.clear()
    mesh.materials.append(paint)
    print(ob.name,len(mesh.polygons))
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_texcoords=False,export_vertex_color='ACTIVE',export_normals=True,export_materials='EXPORT',export_image_format='NONE')

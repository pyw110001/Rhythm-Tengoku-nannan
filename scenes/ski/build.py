"""Build from repository artwork. See NOTES.md for the standalone command."""
import sys, tempfile, subprocess, json
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(HERE))
import bpy
from mathutils import Vector, geometry
from reference_camera import ReferenceCamera
from layout import parts,W,H

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene = bpy.context.scene
scene.view_settings.view_transform='Standard'
scene.render.engine='BLENDER_EEVEE'
rig = ReferenceCamera(1920,1080,1310*1920/W,eye=(0,0,0))
cam = rig.create(name='SkiCamera')
def point(x,y,d): return rig.point(1920*x/W,1080*y/H,d)

def material(name,img):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    links=mat.node_tree.links
    nodes.clear()
    surf=nodes.new('ShaderNodeOutputMaterial')
    surf.location=(300,0)
    bg=nodes.new('ShaderNodeBackground')
    links.new(bg.outputs[0],surf.inputs['Surface'])
    tex=nodes.new('ShaderNodeTexImage')
    tex.location=(-340,40)
    tex.image=img
    tex.interpolation='Closest'
    links.new(tex.outputs[0],bg.inputs[0])
    return mat

with tempfile.TemporaryDirectory(dir=HERE) as tmp:
    subprocess.run(['python',str(HERE/'layout.py'),tmp],check=True)
    img=bpy.data.images.load(str(Path(tmp)/'Alpine.png'))
    img.pack()
    atlas=material('Alpine',img=img)
    uvmap=json.loads((Path(tmp)/'uv.json').read_text())
    aw,ah=img.size
    img.filepath='//Alpine.png'
groups={}
for name,col,poly,dep,step,depth in parts:
    if name not in uvmap: continue
    u0,v0,w,h=uvmap[name]
    xs,ys=zip(*poly)
    minx,maxx,miny,maxy=min(xs),max(xs),min(ys),max(ys)
    left,top=max(0,minx),max(0,miny)
    raw=[]
    for idx,(x,y) in enumerate(poly):
        a,b=poly[idx-1]
        n=1+max(abs(a-x),abs(b-y))//step
        raw.extend([Vector((a+(x-a)*j/n,b+(y-b)*j/n)) for j in range(n)])
    outer=list(range(len(raw)))
    if name.endswith('Cable') or name.startswith(('Twig','Garland','Crossbar')):
        # Long thin profiles only need samples along the edge.
        pass
    else:
        for y in range(miny+step,maxy,step):
            for x in range(minx+step,maxx,step):
                raw.append(Vector((x,y)))
    vertices,_,triangles,*_=geometry.delaunay_2d_cdt(raw,[],[outer],1,.0001,False)
    # The CDT can include unused points outside the traced perimeter.
    remap={i:n for n,i in enumerate(sorted(set(i for tri in triangles for i in tri)))}
    verts=[]
    uv=[]
    def texel(pos,start,size):
        # Continue the texture into overscan instead of stretching the last
        # texel into a long streak when a foreground branch exits the frame.
        x=pos-start
        if size<50: return min(size-.5,max(.5,x))
        return min(size-.5,max(.5,size-abs(x% (2*size)-size)))
    for i in remap:
        x,y=vertices[i]
        d=dep(x,y) if callable(dep) else dep
        verts.append(point(x,y,d))
        uv.append(((u0+texel(x,left,w))/aw,1-(v0+texel(y,top,h))/ah))
    faces=[[remap[i] for i in reversed(tri)] for tri in triangles]
    if depth:
        n=len(verts)
        boundary={}
        for tri in faces:
            for j,b in enumerate(tri):
                a=tri[j-1]
                if (b,a) in boundary: del boundary[b,a]
                else: boundary[a,b]=True
        # Rays define the two ends of each return. The back side uses a
        # separate paint chip, the narrow side walls inherit the local edge.
        verts.extend([v*(1+depth/v.y) for v in verts])
        uv*=2
        front=len(faces)
        faces.extend([[b,a,a+n,b+n] for a,b in boundary])
        paint_start=len(faces)
        faces.extend([[i+n for i in reversed(tri)] for tri in faces[:front]])
    group = ('01 Skyline' if name in ('Alps','PineBasin','Aurora') else
             '02 Lift' if name.startswith(('Mast','Chairlift','Crossbar')) or name.endswith('Cable') else
             '03 Lodge' if name in ('Gable','CabinWall','Chimney','Smoke','Roof','Deck') else
             '04 Lights' if name.startswith(('Lamp','Bunting','Garland')) else
             '05 Snowman' if name.startswith(('Twig','Scarf','Snowman')) else '06 Piste')
    if group not in groups:
        groups[group]=bpy.data.collections.new(group)
        scene.collection.children.link(groups[group])
    mesh=bpy.data.meshes.new(name)
    origin = Vector((sum(v.x for v in verts)/len(verts), sum(v.y for v in verts)/len(verts),min(v.z for v in verts)))
    mesh.from_pydata([v-origin for v in verts],[],faces)
    tex=mesh.uv_layers.new()
    mesh.materials.append(atlas)
    values=[c for l in mesh.loops for c in uv[l.vertex_index]]
    if depth:
        x,y=uvmap['chips'][col]
        start=mesh.polygons[paint_start].loop_start*2
        values[start:]=[x/aw,1-y/ah]*((len(values)-start)//2)
    tex.data.foreach_set('uv',values)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    obj.location=origin
    groups[group].objects.link(obj)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.type='MATERIAL'
        area.spaces.active.overlay.show_overlays=False
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'ski.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(HERE.parents[1]/'public/worlds/ski.glb'),export_format='GLB',export_cameras=True,export_animations=False,export_normals=False,export_yup=True)

"""Build an editable morning dance studio from the supplied empty-room painting.

blender --background --factory-startup --python-exit-code 1 --python scenes/aerobics/build.py
"""
import json
import math
import struct
import sys
from pathlib import Path
from math import sin, cos, pi, radians

import bpy
from mathutils import Vector, geometry

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from reference_camera import ReferenceCamera

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rig = ReferenceCamera(1920, 1080, 1500 * 1920 / 1672, eye=(0, 0, 2.30), tilt_deg=16.5)
cam = rig.create(name='CAM_REFERENCE', near=.05, far=75)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.use_denoising = False
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'PNG'
scene.render.resolution_percentage = 100
bpy.context.preferences.filepaths.save_version = 0

# All landmarks are in the 1672 by 941 painting. Render to the same aspect as
# the 960 by 540 logical game camera, including its tiny non-square correction.
image = bpy.data.images.load(str(ROOT / 'art-source/aerobics-bg.png'))
W, H = image.size
assert (W, H) == (1672, 941)
image.name = 'Morning_studio_atlas'
image.pack()
image.filepath = '//../../art-source/aerobics-bg.png'
material = bpy.data.materials.new('Dance_studio_painted')
material.use_nodes = True
nodes = material.node_tree.nodes
nodes.clear()
tex = nodes.new('ShaderNodeTexImage')
tex.image = image
tex.extension = 'EXTEND'
tex.location = (-360, 100)
em = nodes.new('ShaderNodeEmission')
em.location = (0, 100)
out = nodes.new('ShaderNodeOutputMaterial')
out.location = (220, 100)
material.node_tree.links.new(tex.outputs['Color'], em.inputs['Color'])
material.node_tree.links.new(em.outputs[0], out.inputs['Surface'])
material.use_backface_culling = False

def collection(label):
    global active
    active = bpy.data.collections.new(label)
    scene.collection.children.link(active)

def ray(x,y):
    return rig.ray(x * rig.w/W, y * rig.h/H)

def depth(x,y,d):
    return rig.eye + ray(x,y)*d

def floor(x,y,z=0):
    r = ray(x,y)
    return rig.eye + r*((z-rig.eye.z)/r.z)

def front(ypos):
    def locate(x,y):
        r = ray(x,y)
        return rig.eye + r*(ypos/r.y)
    return locate

def rec(x,y,a,b):
    return [(x,y),(a,y),(a,b),(x,b)]

def ellipse(x,y,w,h,n=32):
    return [(x+w*cos(2*pi*i/n),y+h*sin(2*pi*i/n)) for i in range(n)]

def contains(p,x,y):
    odd = False
    for i,(u,v) in enumerate(p):
        a,b = p[i-1]
        if (v>y) != (b>y) and x < (a-u)*(y-v)/(b-v)+u:
            odd = not odd
    return odd

def mesh(name,vs,faces,uvs,pivot=None):
    if pivot is None:
        pivot=sum(vs,Vector()) / len(vs)
    data=bpy.data.meshes.new(name)
    data.from_pydata([v-pivot for v in vs], [], faces)
    data.update()
    layer=data.uv_layers.new(name='Painting')
    for poly,coords in zip(data.polygons,uvs):
        for loop,(x,y) in zip(poly.loop_indices,coords):
            layer.data[loop].uv=(max(.5,min(W-.5,x))/W,1-max(.5,min(H-.5,y))/H)
    data.materials.append(material)
    obj=bpy.data.objects.new(name,data)
    active.objects.link(obj)
    obj.location=pivot
    return obj

def at(x,y):
    return lambda a,b:(x,y)

def bleed(poly,pixels):
    # Hide the thin, antialiased ink outline too when a foreground prop moves.
    p=list(map(Vector,poly))
    result=[]
    for i,v in enumerate(p):
        t=(v-p[i-1]).normalized()+(p[(i+1)%len(p)]-v).normalized()
        result.append(tuple(v+pixels*Vector((t.y,-t.x)).normalized()))
    return result

# Use a constrained screen-space triangulation for each different physical
# surface. A masked region either becomes a true hole or receives UVs sampled
# from adjoining paint. This keeps the original subject off its backing wall.
def sheet(name, poly, locate, back=None, masks=(), step=58, side=(810,359), pivot=None, uv=None):
    points=[]
    edges=[]
    for outline in [poly]+[p for p,_ in masks]:
        a=len(points)
        for j,p in enumerate(outline):
            q=outline[(j+1)%len(outline)]
            count=max(1,math.ceil(math.dist(p,q)/step))
            points.extend(Vector(p).lerp(Vector(q),i/count) for i in range(count))
        size=len(points)-a
        edges.extend((a+i,a+(i+1)%size) for i in range(size))
    xs,ys=zip(*poly)
    for y in range(int(min(ys))+step,int(max(ys)),step):
        for x in range(int(min(xs))+step,int(max(xs)),step):
            if contains(poly,x,y): points.append(Vector((x,y)))
    pts,_,tri,*_=geometry.delaunay_2d_cdt(points,edges,[],0,0.0001,False)
    vs=[]; faces=[]; uvs=[]; indices={}; boundary={}
    def vid(i):
        if i not in indices:
            indices[i]=len(vs)
            vs.append(locate(*pts[i]))
        return indices[i]
    for t in tri:
        x=sum(pts[i].x for i in t)/len(t)
        y=sum(pts[i].y for i in t)/len(t)
        if not contains(poly,x,y): continue
        sampler=next((fn for area,fn in masks if contains(area,x,y)),uv or (lambda u,v:(u,v)))
        if sampler is None: continue
        face=tuple(vid(i) for i in reversed(t))
        faces.append(face)
        uvs.append([sampler(*pts[i]) for i in reversed(t)])
        if back is not None:
            for i,j in zip(face,face[1:]+face[:1]):
                if (j,i) in boundary: del boundary[j,i]
                else: boundary[i,j]=True
    if back is not None:
        count=len(vs)
        if back[1]:
            # Keep the reverse silhouette inside the reference contour. The
            # near face is what the artist drew; the return follows its rays.
            vs.extend(v+(v-rig.eye)*(back[1]/v.y) for v in vs[:count])
        else:
            vs.extend(v+Vector(back) for v in vs[:count])
        for face in faces[:]:
            faces.append(tuple(i+count for i in reversed(face)))
            uvs.append([side]*len(face))
        for i,j in boundary:
            faces.append((j,i,i+count,j+count))
            uvs.append([side]*4)
    return mesh(name,vs,faces,uvs,pivot)

wall=floor(836,577).y
def solid(name,poly,ypos,thick=.045,side=(319,305),**kw):
    return sheet(name,poly,front(ypos),(0,thick,0),side=side,**kw)

# Profiles of the windows, ruched curtains, hanging plants and props.
def arch(cx,cy,rx,ry,left,right,sill):
    top=[(cx-rx*cos(pi*j/48),cy-ry*sin(pi*j/48)) for j in range(49)]
    if left < cx-rx-.1: top.insert(0,(left,cy))
    if right > cx+rx+.1: top.append((right,cy))
    return top+[(right,sill),(left,sill)]

left=arch(426,307,213,191,51,639,495)
right=arch(1281,307,249,200,1032,1620,495)
left_trim=arch(426,307,240,214,40,666,509)
right_trim=arch(1281,307,275,222,1006,1630,509)
curtains=[
 [(-145,-100),(329,-100),(307,82),(292,151),(268,219),(247,253),(213,285),(159,317),(116,337),(74,371),(83,431),(92,560),(51,570),(-145,575)],
 [(1444,-100),(1820,-100),(1820,572),(1607,566),(1604,496),(1594,449),(1608,366),(1551,332),(1519,294),(1491,247),(1468,167),(1457,112)]
]
ivy=[
 [(-72,-54),(322,-54),(318,30),(303,28),(288,63),(260,54),(243,94),(188,72),(157,102),(149,163),(112,180),(109,267),(96,296),(71,272),(90,184),(51,179),(59,116),(24,115),(17,159),(-60,158)],
 [(1176,-35),(1301,-35),(1293,29),(1253,23),(1246,92),(1220,82),(1203,47),(1178,31)],
 [(1364,-39),(1774,-39),(1774,147),(1639,133),(1646,230),(1628,282),(1614,286),(1613,217),(1576,205),(1554,172),(1553,133),(1533,121),(1540,72),(1506,62),(1494,31),(1458,38),(1439,66),(1403,53),(1375,31)],
 [(351,-35),(393,-35),(388,30),(372,47),(355,42)]
]
plants=[
 [(89,482),(89,443),(104,426),(114,410),(131,403),(154,403),(168,425),(186,427),(196,446),(184,455),(188,481),(172,478),(168,517),(116,518),(112,474)],
 [(1490,525),(1496,469),(1513,451),(1541,426),(1585,423),(1613,451),(1631,435),(1655,452),(1653,521),(1618,525),(1612,576),(1556,576),(1550,520),(1534,518),(1523,557),(1507,547),(1516,489)]
]
lamps=[(193,116),(284,115),(380,85),(479,38),(1313,40),(1399,86),(1495,110)]
def star(x,y):
    return [(x+sin(i*pi/5)*(26 if i%2==0 else 17), y-cos(i*pi/5)*(26 if i%2==0 else 17)) for i in range(10)]
stars=[star(*p) for p in lamps]
mirror=ellipse(853,36,87,87,72)
masks=[(p,at(790,376)) for p in curtains+ivy]+[(mirror,at(859,137))]
masks += [(p,lambda x,y:(x,y+36)) for p in stars]

collection('01 | Ballroom shell')
sheet('Plaster',rec(-160,-112,1832,578),front(wall),(0,.18,0),
      [(left,None),(right,None)]+masks,step=46,side=(740,387))
solid('Skirting',rec(-100,564,1770,578),wall-.02,.025,(564,566),
      masks=[(p,at(563,567)) for p in curtains+plants])
collection('02 | Recessed windows')
for k,(window,trim,x0,x1,xs,cols) in enumerate([
    (left,left_trim,60,668,[172,278,378,482,562],[313,195,111,117,156]),
    (right,right_trim,1002,1620,[1125,1218,1314,1414,1518],[146,110,109,131,313])
]):
    suffix='West' if not k else 'East'
    mullions=[rec(x-5,top,x+5,502) for x,top in zip(xs,cols)]
    mullions += [rec(129 if not k else 1062,198,608 if not k else 1548,211),
                 rec(x0,302,x1,314)]
    clear=[(p,lambda u,v:(320 if not k else 1275,v)) for p in curtains+plants+ivy]
    # Opaque muntin backs are finished in the original plum paint.
    solid('Arch_'+suffix,trim,wall-.065,.22,(376,345),
          masks=[(window,None)]+[(p,at(666,357)) for p in curtains+plants]+masks)
    for j,p in enumerate(mullions):
        solid(f'GlazingBar_{suffix}_{j}',p,wall-.076,.094,(376,345),
              masks=[(o,at(376,345)) for o in curtains+plants])
    solid('Sill_'+suffix,rec(x0,502,x1,524),wall-.18,.24,(591,516),
          masks=[(p,at(598,511)) for p in curtains+plants])
    # Background is visible only through a real arched opening. Rays through
    # the seven bars sample adjacent landscape rather than a second frame.
    occluded=[(p,(lambda u,v:(u+13,v)) if j<5 else (lambda u,v:(u,v+16))) for j,p in enumerate(mullions)]
    # The window reveal hides the extreme border of the painted glass. Clamp
    # open-sky samples just inside the arch when seen from a side position.
    cx,rx,ry=(426,213,191) if not k else (1281,249,200)
    def glass(u,v):
        arc=307-ry*math.sqrt(max(0,1-((u-cx)/rx)**2))
        if (u>cx) != bool(k) or v<308:
            return max(cx-rx+6,min(u,cx+rx-6)), max(arc+5,min(v,491))
        return u,min(v,491)
    sky=rec(x0-35,69,x1+29,362)
    trees=rec(x0-35,350,x1+29,536)
    for label,poly,yoff in [('Vista',sky,2.1),('Hills',trees,1.12)]:
        sheet(label+'_'+suffix,poly,front(wall+yoff),masks=clear+occluded,step=16,uv=glass)

collection('03 | Soft furnishings and hanging lights')
for k,p in enumerate(curtains):
    name='L' if not k else 'R'
    anchor=((50,360),(1630,361))[k]
    def fold(x,y):
        billow=.055*cos((x-836)*.085+y*.021)
        return front(wall-.36+billow)(x,y)
    sheet('Velvet_'+name,p,fold,(0,.09,0),[(o,at(41,263)) for o in ivy+plants]+[(o,at(226,130)) for o in stars],
          step=16,side=(46,295),pivot=fold(*anchor))
    tie=[(21,344),(79,361),(76,382),(19,366)] if not k else [(1599,361),(1656,343),(1661,362),(1605,381)]
    solid('Brass_tie_'+name,tie,wall-.455,.112,(49,364))
for j,p in enumerate(ivy):
    sheet(f'Canopy_{j}',p,lambda u,v:front(wall-.59+.05*sin(.06*u)*cos(.09*v))(u,v),(0,.1,0),
          step=19,side=(85,105),pivot=front(wall-.59)(p[0][0],-12))
for j,p in enumerate(plants):
    solid(f'Planter_{j}',p,wall-(.31 if not j else .62),.14,(142,485))
for i,((x,y),p) in enumerate(zip(lamps,stars)):
    solid(f'Bulb_{i}',p,wall-.79,.048,(493,39),pivot=front(wall-.79)(x,y-25))
    solid(f'Drop_{i}',rec(x-3,y-35,x+3,y-21),wall-.76,.035,(192,86))

# The silver lamp has a full sphere with mirrored UVs on its hidden back.
# Its rotation axis runs through its centre, along the vertical hanging wire.
collection('04 | Kaleidoscope')
def disco():
    center=depth(853,36,4.78)
    size=.263
    vs=[]; coords=[]; faces=[]
    for j in range(25):
        phi=pi*(j/24-.5)
        for i in range(48):
            theta=2*pi*i/48
            q=Vector((cos(phi)*sin(theta),-cos(phi)*cos(theta),sin(phi)))
            vs.append(center+q*size)
            wrap=math.asin(sin(theta))*2/pi*cos(phi)
            coords.append((853+84*(.62*wrap+.38*q.x),max(1,36-83*q.z)))
    for j in range(24):
        for i in range(48):
            a=j*48+i; b=j*48+(i+1)%48
            faces.append((a,b,b+48,a+48))
    mesh('MirrorBall',vs,faces,[[coords[i] for i in f] for f in faces],center)
disco()

collection('05 | Maple boards and ribbed mat')
mat=[(327,831),(375,709),(388,695),(408,686),(438,684),(1237,684),(1257,687),(1276,696),(1287,712),
     (1352,816),(1346,839),(1315,852),(369,852),(348,848),(332,841)]
radio=[(26,763),(42,754),(80,749),(71,714),(78,704),(226,690),(240,694),(255,732),(306,731),
       (332,739),(338,748),(339,849),(329,859),(77,896),(28,875)]
bottle=[(1502,715),(1510,703),(1507,694),(1509,674),(1528,664),(1528,648),(1534,644),(1563,644),
       (1565,656),(1585,651),(1604,657),(1619,680),(1614,696),(1601,706),(1581,710),(1594,720),
       (1595,861),(1582,873),(1513,873),(1502,866)]
towel=[(1346,835),(1352,803),(1373,778),(1414,762),(1452,758),(1518,770),(1629,795),(1638,805),
       (1634,828),(1638,842),(1630,851),(1468,871),(1372,860)]
weights=[(1208,840),(1220,823),(1249,821),(1260,828),(1279,824),(1282,810),(1298,801),(1321,805),
         (1335,815),(1337,835),(1353,836),(1365,823),(1394,814),(1415,822),(1424,850),(1416,875),
         (1401,884),(1373,880),(1353,898),(1327,902),(1307,892),(1299,869),(1269,865),(1258,883),(1229,887),(1208,876)]
under=[(bleed(p,1.6),lambda u,v:(u,593+(v-630)*.3)) for p in [mat,radio,bottle,towel,weights]]
sheet('Maple',rec(-220,576,1892,1070),floor,(0,0,-.06),under,step=32,side=(540,626))
sheet('MintMat',mat,lambda u,v:floor(u,v,.045),(0,0,-.045),
      [(p,lambda u,v:(670,min(838,v))) for p in [radio,weights,towel]],step=28,side=(713,856))
# A second shaped bevel preserves the visible dark edge and the thickness of the pad.
lip=[(333,833),(350,844),(384,846),(1345,846),(1340,856),(1324,864),(365,864),(349,861),(333,854)]
solid('Mat_edge',lip,floor(836,863).y-.004,.04,(601,855),
      masks=[(p,at(612,854)) for p in [radio,weights,towel]])

collection('06 | Cassette boombox')
def box_face(x,y):
    return front(floor(x,908-.138*x).y)(x,y)
case=[(69,766),(322,736),(336,744),(338,753),(338,846),(332,856),(320,860),(78,896),(68,888)]
speaker_pos=[(121,823,43,51),(290,803,39,47)]
disks=[ellipse(*p) for p in speaker_pos]
sheet('Radio_case',case,box_face,(0,.23,0),[(p,at(209,765)) for p in disks],step=21,side=(55,829))
side=[(25,767),(36,756),(70,764),(75,895),(31,878),(25,871)]
sheet('Radio_left',side,lambda x,y:front(floor(72,900).y+.0014*(72-x))(x,y),(0,.04,0),side=(56,822))
lid=[(34,757),(285,730),(329,737),(321,743),(72,770)]
sheet('Radio_lid',lid,lambda x,y:front(floor(x,904-.138*x).y+max(0,766-y-.116*(x-70))*.012)(x,y),(0,0,-.012),side=(141,761))
handle=[(82,756),(71,715),(77,704),(224,690),(239,695),(254,736),(233,739),(225,712),(95,726),(104,758)]
solid('Radio_handle',handle,box_face(189,724).y+.039,.09,(89,725),step=22)
for i,(x,y,w,h) in enumerate(speaker_pos):
    def cone(u,v):
        d=((u-x)/w)**2+((v-y)/h)**2
        return front(floor(u,908-.138*u).y-.015-.018*(1-d))(u,v)
    sheet(f'Woofer_{i}',disks[i],cone,(0,.035,0),step=11,side=(287,810),pivot=cone(x,y))
for j,(x,y) in enumerate([(121,741),(154,737),(181,734),(208,731),(262,728)]):
    solid(f'TapeKey_{j}',[(x,y),(x+23,y-3),(x+24,y+10),(x,y+13)],box_face(x,y).y-.02,.056,(139,742))
sheet('TapeDeck',[(168,789),(244,780),(248,831),(168,840)],lambda x,y:box_face(x,y)-Vector((0,.018,0)),
      (0,.023,0),side=(192,791))

collection('07 | Towels, dumbbells and drink')
sheet('Towel',towel,lambda u,v:front(floor(1456,868).y+.029*cos(.08*u+.13*v))(u,v),(0,.23,0),
      [(rec(1505,760,1593,875),at(1445,794)),(weights,at(1438,848))],step=11,side=(1414,800))
def flask(x,y):
    curve=math.sqrt(max(0,1-((x-1548)/46)**2))
    return front(floor(1548,879).y-.044-.075*curve)(x,y)
bottlebody=[(1504,720),(1517,704),(1581,704),(1592,721),(1592,861),(1582,873),(1516,873),(1504,865)]
sheet('Flask',bottlebody,flask,(0,.14,0),step=9,side=(1550,840))
solid('FlaskLid',[(1508,678),(1519,667),(1529,667),(1529,649),(1539,645),(1561,646),(1564,666),
      (1583,670),(1588,684),(1584,706),(1514,704),(1507,698)],floor(1548,879).y-.123,.16,(1556,685))
loop=[(1557,664),(1579,651),(1602,654),(1617,669),(1618,690),(1604,708),(1575,709),(1575,694),
      (1597,692),(1602,678),(1596,669),(1585,667),(1564,675)]
solid('FlaskLoop',loop,floor(1548,856).y-.025,.045,(1589,660))
for j,(x,y) in enumerate([(1238,855),(1331,868)]):
    yi=floor(x,y+35).y-.061
    tint=(1251,863) if not j else (1331,863)
    solid(f'WeightGrip_{j}',[(x+5,y-16),(x+71,y-33),(x+74,y-11),(x+5,y+10)],yi+.008,.065,tint)
    for k in (0,1):
        xx=x+71*k; yy=y-19*k
        def weight(u,v):
            d=((u-xx)/31)**2+((v-yy)/33)**2
            return front(yi+.068*k-.045*max(0,1-d))(u,v)
        sheet(f'WeightHead_{j}_{k}',ellipse(xx,yy,31,33,16),weight,(0,.083,0),step=13,side=tint)

dest=ROOT/'public/worlds/aerobics.glb'
dest.parent.mkdir(exist_ok=True,parents=True)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'aerobics.blend'))
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_cameras=True,
    export_lights=False,export_animations=False,export_yup=True,export_texcoords=True,
    export_normals=True,export_image_format='AUTO',export_materials='EXPORT')
# All light and colour is authored in sRGB. Normalize Blender's emitted shader
# variants to a single portable unlit material without requiring runtime lights.
data=dest.read_bytes()
length=struct.unpack_from('<I',data,12)[0]
doc=json.loads(data[20:20+length])
assert len(doc['images'])==1
for mat in doc['materials']:
    mat.clear()
    mat.update(name='Dance_studio_painted',doubleSided=True,
               pbrMetallicRoughness={'baseColorTexture':{'index':0},'metallicFactor':0},
               extensions={'KHR_materials_unlit':{}})
doc['extensionsUsed']=['KHR_materials_unlit']
content=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
content+=b' '*(-len(content)%4)
binary=data[20+length:]
dest.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(content)+len(binary),len(content),b'JSON')+content+binary)
print(len(doc['meshes']),'meshes',len(doc['images']),'packed image',dest)

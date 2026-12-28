"""Mango Bay. Run with Blender 5.1 --background --factory-startup --python build.py."""
from pathlib import Path
import sys
import math
from math import sin, cos, pi
import bpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from reference_camera import ReferenceCamera

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.view_settings.view_transform = 'Standard'
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.render.engine = 'CYCLES'
scene.cycles.samples = 2
scene.cycles.use_denoising = False
W, H = 1670, 941
# The art is 1670 × 941. The game uses a 16:9 gate with the same visible edges.
f = 1300
rig = ReferenceCamera(1920, 1080, f * 1080 / H, eye=(0,0,1.8),
                      tilt_deg=math.degrees(math.atan((H/2 - 378) / f)))
cam = rig.create(name='MangoBayCamera', far=800)

def point(x,y,d):
    return rig.point(x * 1920 / W, y * 1080 / H, float(d))

def uv(x,y):
    # Fold a narrow texture margin around the outer edge of the camera gate.
    # The game never needs more than 45 extra pixels on any side.
    if x < 0: x = -x * .84
    if y < 0: y = -y * .72
    if x > W: x = W - (x-W)*.66
    if y > H: y = H - (y-H)*.75
    return (x / W, 1 - y / H)

def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

sky = collection('01  Beyond the horizon')
island = collection('02  Mango point')
water = collection('03  Tidal surfaces')
animals = collection('04  Wildlife')
garden = collection('05  Reef garden')

def material(name, image):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nodes = m.node_tree.nodes
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    tex = nodes.new('ShaderNodeTexImage')
    tex.location.x = -320
    tex.image = image
    tex.extension = 'EXTEND'
    tex.interpolation = 'Linear'
    m.node_tree.links.new(tex.outputs['Color'],output.inputs['Surface'])
    return m

source = bpy.data.images.load(str(ROOT / 'art-source' / 'surf-bg.png'))
source.pack()
paint = material('Mango Bay | pigment',source)

def mesh(name, col, pts, faces, coords, mat, pivot=(0,0,0)):
    data = bpy.data.meshes.new(name)
    data.from_pydata([p-Vector(pivot) for p in pts], [], faces)
    data.update()
    layer = data.uv_layers.new(name='Camera gate')
    for loop in data.loops:
        layer.data[loop.index].uv = uv(*coords[loop.vertex_index])
    data.materials.append(mat)
    obj = bpy.data.objects.new(name,data)
    obj.location = pivot
    col.objects.link(obj)
    return obj

def pairs(values):
    return list(zip(values[::2],values[1::2]))

# Boundaries follow the painted silhouette. The second wall of the hollow wave
# is constructed in optical depth, with a shallow lip and a deep concave face.
curl = pairs([-300,-160,762,-160,679,0,688,28,660,50,689,90,704,123,697,148,661,153,
    640,124,608,119,591,108,571,120,550,119,531,128,508,123,488,105,428,116,381,135,
    363,148,361,178,323,182,298,192,270,223,258,252,241,259,232,307,228,357,236,388,
    249,436,270,462,308,479,318,503,342,528,406,561,453,596,448,640,366,651,
    316,681,272,726,165,737,43,706,-220,674])
# Visible sky rim of the headland and waterline.
coast = pairs([1011,390,1053,376,1075,375,1106,355,1128,342,1158,335,1198,333,
    1245,327,1280,311,1325,302,1362,305,1390,287,1414,285,1439,294,1475,278,1493,270,
    1520,257,1540,241,1571,219,1600,223,1630,210,1669,225,1870,227,1870,460,
    1670,436,1603,424,1535,415,1453,411,1375,410,1271,405,1231,401,1151,403,1106,400,1110,393])
ridge = pairs([1094,400,1126,386,1145,386,1162,365,1194,345,1219,340,1272,355,
                1283,377,1261,399,1202,401])
tern = pairs([1114,34,1138,33,1164,40,1176,47,1187,66,1220,50,1243,47,1264,52,
              1262,57,1225,61,1205,71,1213,75,1205,78,1192,88,1177,91,1172,99,
              1154,95,1151,82,1173,74,1152,48,1115,38])
tern2 = pairs([1210,120,1230,111,1248,116,1258,126,1285,114,1307,122,1307,127,
               1284,128,1262,139,1253,142,1247,147,1229,143,1242,134,1225,124,1211,124])
turtle = pairs([37,815,46,793,69,779,102,771,128,775,141,782,151,765,174,755,197,757,
                214,769,224,790,219,807,202,825,174,833,154,847,127,850,99,846,91,835,
                66,838,46,829])
tang = pairs([947,886,955,886,965,873,984,862,1007,860,1027,868,1033,884,1045,880,
              1045,904,1032,900,1018,915,1001,922,976,919,956,909,948,906])
blue = pairs([1155,851,1166,849,1180,830,1198,819,1216,818,1234,824,1231,836,1235,845,
              1248,838,1246,860,1236,855,1224,876,1208,881,1190,883,1179,875,1157,866])
clown = pairs([1358,816,1368,813,1381,801,1389,800,1390,791,1403,789,1411,797,1428,799,
               1439,807,1440,815,1451,814,1456,826,1453,838,1444,841,1439,836,1423,849,
               1404,848,1396,855,1387,850,1381,841,1361,833])
clown2 = pairs([1267,873,1277,869,1289,854,1294,852,1296,844,1310,843,1319,850,
                1342,857,1348,865,1358,866,1357,884,1350,891,1343,887,1326,897,
                1309,898,1305,905,1290,899,1283,892,1269,888])
petals = [pairs(p) for p in [
    [1568,626,1596,613,1618,602,1630,608,1623,627,1612,639,1587,643,1570,637],
    [1487,800,1503,778,1539,770,1573,751,1581,755,1578,780,1559,802,1542,810,1501,808,1489,815],
    [270,877,286,864,307,860,326,868,347,874,364,876,372,891,354,902,333,911,303,910,282,899,268,887]]]
coral = pairs([1491,917,1514,901,1508,887,1519,884,1527,889,1523,865,1536,869,
    1548,891,1567,898,1587,892,1571,875,1541,862,1540,850,1553,850,1567,855,
    1564,829,1574,820,1586,829,1582,851,1596,870,1603,862,1614,855,1610,839,
    1597,819,1598,795,1606,793,1619,807,1616,782,1621,777,1634,780,1630,807,
    1641,815,1656,804,1654,789,1665,786,1685,800,1714,818,1730,784,1757,791,1756,997,1521,993])
# Crown pivots are on the petioles. The trunks remain attached to dry ground.
crown = pairs([1382,261,1383,238,1396,222,1416,214,1432,217,1411,204,1383,210,1392,194,
    1420,187,1431,190,1443,200,1456,180,1477,171,1499,175,1509,184,1483,187,
    1464,202,1493,195,1511,203,1523,220,1505,217,1490,218,1513,233,1516,260,
    1500,252,1486,241,1478,268,1466,268,1459,279,1449,281,1437,267,1439,248,
    1416,284,1409,263,1413,238,1395,246])
trunk = pairs([1454,235,1471,230,1484,266,1497,306,1518,359,1501,373,1482,314,1473,276])
far_crown = pairs([1279,296,1284,279,1306,274,1281,268,1292,254,1314,253,1323,263,
    1336,246,1351,243,1339,260,1351,255,1369,273,1346,271,1364,296,1347,289,
    1340,301,1329,302,1322,314,1312,298,1314,285,1298,308,1297,286])
far_trunk = pairs([1321,282,1333,277,1366,344,1355,346])
near_crown = pairs([1481,138,1486,112,1511,83,1545,70,1571,71,1600,87,1588,64,
    1605,62,1570,49,1538,46,1546,31,1572,21,1600,23,1626,35,1642,62,
    1652,46,1674,33,1850,22,1850,201,1677,199,1651,169,1632,175,1611,202,
    1598,197,1584,189,1588,165,1578,173,1572,214,1563,195,1561,162,1538,188,
    1534,220,1523,208,1525,172,1538,142,1571,118,1596,111,1550,106,1515,118])
near_trunk = pairs([1620,124,1645,116,1664,194,1686,280,1708,363,1683,374,1659,288,1645,198])
tower = pairs([1200,347,1206,298,1202,296,1202,289,1207,288,1206,284,1204,282,1208,277,
    1214,273,1216,266,1223,268,1225,275,1229,279,1226,283,1226,288,1232,289,
    1231,296,1227,299,1231,347])

# Build an occlusion atlas in Blender. Hidden texels continue adjacent sea and
# sky, so a moving object never uncovers a copy of itself on the surface behind.
pixels = np.empty(W*H*4,dtype='f')
source.pixels.foreach_get(pixels)
rgb = pixels.reshape((H,W,4))[::-1]
atlas = rgb.copy()

def under(poly, sample, pad=0):
    a = np.asarray(poly)
    left,top = np.maximum(np.min(a,axis=0)-pad,0)
    right,bottom = np.minimum(np.max(a,axis=0)+1+pad,[W,H])
    yy,xx=np.mgrid[top:bottom,left:right]
    mask=np.zeros(xx.shape,dtype=bool)
    for ((x,y),(u,v)) in zip(poly,poly[1:]+poly[:1]):
        if v==y: continue
        mask ^= ((y>yy+.5)!=(v>yy+.5)) & ((xx+.5)<x+(u-x)*(yy+.5-y)/(v-y))
    for _ in range(pad):
        expanded=mask.copy()
        expanded[1:] |= mask[:-1]
        expanded[:-1] |= mask[1:]
        expanded[:,1:] |= mask[:,:-1]
        expanded[:,:-1] |= mask[:,1:]
        mask=expanded
    row,col = yy[mask],xx[mask]
    sx,sy = sample(col,row)
    atlas[row,col] = rgb[np.clip(sy,0,H-1),np.clip(sx,0,W-1)]

def barrel_margin(x,y):
    sx=np.where(y<110,745+x%16,np.where(y<205,539+x%16,366+x%15))
    sy=np.where((y>=110)&(y<205),144+(y-110)*.64,y).astype(int)
    return np.where(y<387,sx,np.where(y<505,650+x%200,x)),sy
under(curl,barrel_margin,1)
under(coast,lambda x,y:(np.where(y<387,930+x%58,680+x%165),y))
for p in [crown,near_crown,trunk,near_trunk,far_trunk,far_crown,tower]:
    under(p,lambda x,y:(np.where(y<170,1070+x%38,936+x%45),y))
under(tern,lambda x,y:(1103+x%8,y),4)
under(tern2,lambda x,y:(1170+x%14,y),4)
under(turtle,lambda x,y:(226+x%17,795+y%32),3)
for p in [tang,blue,clown,clown2,petals[1]]:
    under(p,lambda x,y:(1030+x%33,839+y%20),5)
under(coral,lambda x,y:(1030+x%33,839+y%20))
under(petals[0],lambda x,y:(x-137,y-31),3)
under(petals[2],lambda x,y:(x-118,y),3)
back = bpy.data.images.new('Lagoon occlusion atlas', width=W, height=H, alpha=False)
back.pixels.foreach_set(np.ascontiguousarray(atlas[::-1]).ravel())
back.update()
back.pack()
base = material('Paint | distant surfaces',back)

def grid(name,col,rows,depth,mat):
    pts, coords, faces = [], [], []
    n=len(rows[0])
    for j,row in enumerate(rows):
        for i,(x,y,s,t) in enumerate(row):
            pts.append(point(x,y,depth(x,y)))
            coords.append((s,t))
            if i and j:
                k = j*n+i
                faces.append((k-n-1,k-1,k,k-n))
    return mesh(name,col,pts,faces,coords,mat)

def body(name,col,poly,d,thick,step=9,pivot=None,mat=paint):
    # Constrained cells respect every concavity, including the overturned lip.
    lo=np.min(poly,axis=0)
    hi=np.max(poly,axis=0)
    center=(lo+hi)/2
    verts=[]
    for (x,y),(u,v) in zip(poly,poly[1:]+poly[:1]):
        n=max(1,int(math.hypot(u-x,v-y)/step))
        verts.extend(Vector((x+(u-x)*i/n,y+(v-y)*i/n)) for i in range(n))
    ring=list(range(len(verts)))
    for y in range(int(lo[1])+step,int(hi[1]),step):
        for x in range(int(lo[0])+step,int(hi[0]),step):
            verts.append(Vector((x+.25,y+.25)))
    for x in (0,W):
        if lo[0] < x < hi[0]:
            verts.extend(Vector((x,y)) for y in range(int(lo[1]),int(hi[1]),4))
    for y in (0,H):
        if lo[1] < y < hi[1]:
            verts.extend(Vector((x,y)) for x in range(int(lo[0]),int(hi[0]),4))
    vertices,_,cells,_,_,_ = delaunay_2d_cdt(verts,[],[ring],1,1e-5,False)
    ids=sorted({i for cell in cells for i in cell})
    compact={i:k for k,i in enumerate(ids)}
    coords=[tuple(vertices[i]) for i in ids]
    if callable(d):
        depth=d
    else:
        cx,cy=center
        rx,ry=(hi-lo)*.5
        def depth(x,y):
            return float(d)-.62*thick*math.sqrt(max(0,1-((x-cx)/rx)**2-((y-cy)/ry)**2))
    if pivot is None: pivot=tuple(center)
    pivot=point(*pivot,depth(*pivot))
    n=len(coords)
    front=[point(x,y,depth(x,y)) for x,y in coords]
    backpts=[point(x,y,depth(x,y)+thick) for x,y in coords]
    boundary=set()
    faces=[]
    for cell in cells:
        a,b,c = (compact[i] for i in cell)
        faces.extend([(c,b,a),(n+a,n+b,n+c)])
        for edge in [(a,b),(b,c),(c,a)]:
            reverse=edge[::-1]
            if reverse in boundary: boundary.remove(reverse)
            else: boundary.add(edge)
    for a,b in sorted(boundary):
        faces.append((a,b,n+b,n+a))
    return mesh(name,col,front+backpts,faces,coords*2,mat,pivot)

def mirror(x,width):
    return width-abs(x-width) if x>=width else abs(x)

# Distant sky canopy.
grid('CloudVault',sky, [[(x,y,mirror(x,W), min(385,abs(y))) for x in range(-180,1861,30)]
                        for y in list(range(-120,391,10))+[420,515]],
     lambda x,y: 425 / math.sqrt(1+((x-W/2)/f)**2+((y-H/2)/f)**2),base)
# One continuous sea. Depth follows intersections with a horizontal plane;
# fixed projection at each sampled point retains painted wave highlights.
def sea(x,y):
    flat=1.8/(-rig.ray(x*1920/W,y*1080/H).z)
    amount=min(1,max(0,(y-425)/170))
    shoal=max(0,min(1,(y-710)/160))
    return flat*(1+amount*(.008*sin(.019*x+.032*y)+.007*sin(.059*y-.004*x))
                 +.025*shoal*sin(.016*x+.031*y))

ys=sorted({387,388,390,393,397,402,408,415,423,432,442,453,H,*range(465,1090,11)})
xs=sorted({-245,0,W,*range(-60,W+120,14),1940})
grid('TradeWindSea',water, [[(x,y,mirror(x,W),mirror(y,H)) for x in xs] for y in ys],sea,base)

def breaker(x,y):
    distance=math.hypot((x-454)*.93,(y-317)*1.15)
    barrel=7.0+1.45*math.cos(min(pi,abs(distance-332)*.013))
    # Roll the upper edge back over the hollow and join the low wash to sea level.
    barrel-=1.15*math.exp(-((y-72)/78)**2)
    if y<530:return barrel
    t=min(1,(y-530)/126)
    return barrel*(1-t)+t*(sea(x,y)-.62)

body('HollowBreaker',water,curl,breaker,.43,14)
# Seaward ridge, shelves of dark rock and sandy cay. The edge follows the
# intersection with the sea, rather than one flat vertical cutout.
waterline=[(1011,390),(1106,400),(1231,401),(1271,405),(1375,410),(1453,411),(1535,415),
           (1603,424),(1670,436),(1870,460)]
def beach(x,y):
    sy=np.interp(x,[v[0] for v in waterline],[v[1] for v in waterline])
    return .945*sea(x,max(y,sy))+max(0,sy-y)*.18+sin(x*.022)*1.1

body('MangoPoint',island,coast,beach,5,12)
body('BasaltOutcrop',island,ridge,lambda x,y: beach(x,y)-3.1+1.3*cos(x*.12),4,9)
# Small rotating lighthouse lantern and stone tower.
body('CapeTower',island,tower,lambda x,y:95.5-1.3*math.sqrt(max(0,1-((x-1216)/15)**2)),2.4,4)
body('Beacon',island,[(1209,282),(1225,282),(1225,290),(1209,290)],92.8,.38,3)
for i,(p,t,d,root) in enumerate([
  (far_crown,far_trunk,73,(1324,279)),(crown,trunk,54,(1454,225)),(near_crown,near_trunk,36,(1633,110))]):
    body(f'PalmStem{i}',island,t,d+.9,.8,7)
    body(f'PalmLeaf{i}',island,p,d,1.4,7,root)
for i,(x,y,w,h,d) in enumerate([(1336,333,39,24,77),(1427,311,52,32,66)]):
    shell=[(x-w,y+h),(x-w,y+h-7),(x-5,y),(x+4,y),(x+w,y+h-7),(x+w,y+h)]
    body(f'Parasol{i}',island,shell,d,2,5)
    body(f'ParasolPost{i}',island,[(x-2,y+h),(x+2,y+h),(x+2,394),(x-2,394)],d+1,.3,5)
# Interlocking roof, beam and counter of the thatched drink stand.
body('ShakeBar',island,[(1514,305),(1654,290),(1663,389),(1517,389)],41,2.6,9)
body('PandanusRoof',island,[(1496,309),(1538,269),(1567,264),(1618,254),
    (1669,294),(1666,314),(1653,310),(1500,318)],38,3.1,7)
body('Counter',island,[(1511,353),(1614,348),(1617,383),(1516,387)],38.4,1.1,6)
# Pivots in camera space keep animal silhouettes free of parent transforms.
body('Tern0',animals,tern,97,.85,6,(1187,77))
body('Tern1',animals,tern2,118,.95,5,(1259,135))
body('LagoonTurtle',animals,turtle,4.37,.17,6)
for i,(p,d) in enumerate([(tang,3.98),(blue,4.22),(clown,4.55),(clown2,4.11)]):
    body(f'ReefFish{i}',animals,p,d,.093,5)
for i,(p,d) in enumerate(zip(petals,[7.15,4.48,3.98])):
    body(f'TropicalPetal{i}',garden,p,d,.041,6)
body('CoralGarden',garden,coral,3.78,.24,6)

scene['Reference artwork']='art-source/surf-bg.png'
scene['Lens focus']='7 m | calibrated viewing arc +/- 0.16 m horizontally and 0.08 m vertically'
scene['Animation']='src/worlds/surf.ts'
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'surf.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(ROOT / 'public/worlds/surf.glb'),export_format='GLB',
    export_cameras=True,export_animations=False,export_normals=False,export_yup=True)

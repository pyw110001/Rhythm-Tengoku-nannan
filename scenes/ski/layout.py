"""Pixel-space construction plan, in back to front order."""
from math import sin, cos, sqrt
from pathlib import Path
W, H = 1670, 941
parts = []

def patch(name, color, points, distance, step=14, thickness=0):
    coords = list(map(int, points.split()))
    parts.append((name, color, list(zip(coords[::2], coords[1::2])), distance, step, thickness))

def mound(cx, cy, rx, ry, depth, radius):
    return lambda x,y: depth-radius*sqrt(max(0.,1-((x-cx)/rx)**2-((y-cy)/ry)**2))

def spruce(cx, width, base, depth, radius):
    def shape(x,y):
        tier = (base-y) % (width*.7) / (width*.7)
        return depth - radius * sqrt(max(0,1-((x-cx)/width)**2)) * (.96-tier*.5)
    return shape

def snow_depth(x,y):
    return 4800/(max(150,y)+4) + .25*sin(x/230+y/82)

patch('Aurora','1a2566','-210 -130 1880 -130 1880 600 -210 600',lambda x,y:115-22*((x-835)/1050)**2,33)
patch('Alps','302d76','-180 152 144 153 220 168 295 148 364 188 420 172 474 193 549 165 591 143 629 169 714 208 745 213 774 199 842 229 918 210 944 194 1010 236 1037 218 1113 248 1134 234 1180 251 1280 272 1860 254 1860 592 -180 606',
      lambda x,y:76-9*cos((x-590)/47)-.12*(y-140),28,2)
patch('PineBasin','2d2f70','-130 220 190 192 260 248 300 248 362 284 508 294 648 292 736 311 805 306 963 299 1061 278 1104 272 1161 258 1231 227 1265 240 1283 208 1301 239 1349 201 1368 155 1388 192 1402 144 1441 190 1467 213 1680 180 1840 212 1840 590 -130 580',
      lambda x,y:41-3*cos(x/48)-.044*(y-236),27,2)

# Each line is a closed ribbon, with an independent catenary and a shaded return.
def strand(name, points, width, depth, color='18174d'):
    upper = [(x,y-width) for x,y in points]
    lower = [(x,y+width) for x,y in reversed(points)]
    patch(name,color,' '.join(f'{x} {y}' for x,y in upper+lower),depth,7,.035)

def cable(x,y):
    return 29.5/(1+(x-1070)*.0019)
strand('UpperCable',[(760,307),(830,291),(926,263),(1007,235),(1075,203),(1150,168),(1237,125),(1340,69),(1438,0),(1550,-80)],2,cable)
strand('LowerCable',[(747,314),(812,302),(932,267),(1008,239),(1078,209),(1165,167),(1270,113),(1380,60),(1492,0),(1620,-70)],2,cable)
patch('MastWest','181748','1061 283 1071 206 1078 206 1068 283',29,6,.14)
patch('MastEast','181748','1076 205 1083 205 1094 283 1087 283',29,6,.14)
for i,y in enumerate([213,223,235]):
    strand('Crossbar'+str(i),[(1070,y),(1084,y)],1,28.9)
patch('Chairlift','191a4d','1055 198 1069 198 1073 193 1088 193 1087 199 1094 199 1096 209 1056 210',28.6,4,.31)
patch('WestGrove','322d71','-128 178 105 158 173 205 244 268 303 276 320 232 345 299 358 267 386 319 462 307 496 363 529 332 570 386 598 341 667 399 708 455 726 549 -128 550',lambda x,y:29-5*x/700+sin(x/13)*.45,12,1)
patch('EastGrove','262459','713 475 768 428 791 369 810 411 843 348 858 409 891 331 916 401 936 379 970 341 995 394 1044 319 1060 362 1084 301 1101 338 1121 300 1135 311 1153 288 1164 310 1186 269 1205 301 1229 250 1250 290 1284 254 1327 301 1360 458 1110 480 705 543',lambda x,y:22-2.4*(x-700)/600+sin(x/11)*.38,11,1)
patch('EastFir','1e2148','1285 316 1286 262 1305 244 1297 234 1314 213 1326 184 1340 220 1356 231 1354 253 1369 275 1376 316',spruce(1326,47,314,19,.66),6,.82)
patch('CrownFir','1e2148','1501 254 1519 169 1541 121 1555 105 1569 71 1588 116 1612 153 1636 241',spruce(1569,55,245,18.2,.86),7,1)
patch('Smoke','8683c6','1489 127 1488 102 1470 89 1465 62 1473 42 1493 29 1524 25 1512 -32 1618 -42 1611 17 1580 33 1543 55 1495 71 1515 93 1508 131',16.2,6,.09)
patch('Chimney','36233e','1472 121 1501 117 1526 124 1521 180 1476 164',lambda x,y:16.05+abs(x-1501)*.013,5,.27)
patch('Gable','2c1633','1393 224 1448 167 1518 212 1519 266 1395 292',lambda x,y:14.5+(x-1393)*.002,8,1.8)
patch('CabinWall','35172b','1516 212 1597 214 1598 281 1517 296',lambda x,y:14.74+(x-1516)*.018,7,.36)
patch('Roof','362450','1365 216 1434 151 1449 145 1555 170 1611 209 1597 227 1518 217 1448 170 1374 243 1365 239',
      lambda x,y:14.22 + .024*max(0,x-1448-(y-163)*1.28),6,.19)
patch('Deck','311c39','1323 282 1339 275 1512 256 1561 267 1546 281 1457 292 1327 313',lambda x,y:13.97+.002*(x-1323),6,.25)
patch('RightPine','1c1d49','1564 267 1554 255 1587 227 1553 226 1567 197 1591 178 1572 184 1576 162 1627 104 1618 93 1632 75 1615 72 1621 49 1642 16 1659 40 1700 79 1778 270 1655 283 1596 290',spruce(1645,116,342,14,.88),9,1.32)
patch('WestPine','1e1e49','-114 -92 132 -92 164 26 187 56 181 75 152 69 164 88 144 85 200 133 215 159 211 181 173 177 178 192 142 185 131 171 116 165 115 196 104 195 102 220 64 214 54 180 12 168 3 194 -90 172',spruce(86,133,220,20,1.63),8,1.7)
patch('FarBank','473779','-144 151 0 189 85 218 169 242 252 275 360 332 513 386 657 437 764 454 843 457 944 441 1050 416 1179 372 1347 313 1453 297 1551 284 1750 275 1795 662 -144 706',
      lambda x,y:snow_depth(x,y)+.42,22)
patch('BankFir','252755','1298 467 1304 407 1322 357 1337 372 1356 321 1375 374 1387 344 1408 424',spruce(1352,46,446,10.89,.43),5,.52)
patch('BankFirTwin','252755','1435 424 1442 357 1464 342 1473 302 1497 354 1529 257 1553 299 1574 392',spruce(1529,63,421,11.8,.66),6,.82)

lamps = [(1003,360,430,13),(1130,339,392,11),(1273,292,347,10),(1411,368,453,15),(1594,316,407,18)]
def post_depth(x,y):
    return snow_depth(x,y)+.21
for i,(x,y,base,w) in enumerate(lamps):
    d = post_depth(x,base)
    a,b,c = int(w*.52), int(w*1.8), int(w*1.13)
    patch(f'Lamp{i}','442444',f'{x-a} {base} {x-a} {y+w} {x-w} {y+w} {x-c} {y-w+3} {x} {y-b} {x+c} {y-w+3} {x+w} {y+w} {x+a} {y+w} {x+a} {base}',lambda u,v,x=x,d=d:d+abs(u-x)*.003,4,.12)
for i,path in enumerate([[(1011,368),(1041,372),(1070,373),(1094,369),(1124,354)],[(1137,343),(1172,343),(1200,337),(1231,325),(1268,305)],[(1421,371),(1464,373),(1505,362),(1546,349),(1584,326)],[(1607,317),(1639,319),(1705,306)]]):
    x0,x1=path[0][0],path[-1][0]
    d0=post_depth(lamps[i][0],lamps[i][2]) if i<2 else post_depth(lamps[i+1][0],lamps[i+1][2])
    d1=post_depth(lamps[i+1][0],lamps[i+1][2]) if i<2 else post_depth(1594,407)
    def line(x,y,p=x0,q=x1,a=d0,b=d1):return a+(b-a)*(x-p)/(q-p)-.08
    upper = [(x,y-5) for x,y in path]
    lower = [(x,y+(15 if i<2 else 24)) for x,y in reversed(path)]
    patch(f'Garland{i}','c66255',' '.join(f'{x} {y}' for x,y in upper+lower),line,4,.02)
patch('Piste','7773be','-188 182 0 189 85 218 169 242 252 275 360 332 513 386 657 437 764 454 843 457 969 464 1118 473 1227 458 1343 438 1434 434 1581 401 1714 348 1872 315 1870 1130 -188 1130',snow_depth,23)
patch('SnowmanBody','6d619d','1504 550 1509 514 1535 495 1583 497 1601 515 1605 549 1597 563 1529 566',mound(1554,535,52,40,8.17,.3),5,.41)
patch('SnowmanFace','8b7cb9','1520 495 1522 469 1533 456 1550 450 1577 450 1595 462 1600 486 1591 503 1564 510 1532 506',mound(1560,481,41,32,8.1,.26),4,.32)
patch('Scarf','741738','1518 495 1549 504 1595 497 1608 528 1595 539 1584 526 1583 543 1564 543 1563 522 1520 516',mound(1557,509,54,21,7.89,.13),4,.13)
for i,path in enumerate([[(1488,469),(1514,492),(1522,502)],[(1510,432),(1530,438),(1537,458)],[(1515,402),(1529,433)],[(1573,456),(1580,430),(1592,418)],[(1590,510),(1617,484),(1645,455)],[(1613,490),(1638,486)]]):
    strand('Twig'+str(i),path,5,8.03,'432540')
patch('Granite','46416f','1347 574 1376 553 1423 525 1450 522 1490 557 1512 563 1589 571 1615 540 1664 531 1770 525 1777 616 1523 578 1464 566 1415 578',mound(1429,553,71,35,8,.55),6,.45)
patch('Drift','625387','1343 686 1407 664 1419 642 1477 625 1526 632 1554 651 1554 620 1583 585 1617 578 1663 594 1755 560 1787 743 1645 741 1514 709 1438 696',mound(1518,674,179,76,6.29,.36),8,.7)
patch('Juniper','242244','-72 708 29 762 57 748 82 730 98 736 90 755 119 738 131 757 107 773 114 786 76 801 46 830 84 806 102 805 141 794 159 806 192 784 216 769 231 782 222 805 193 815 183 822 216 818 236 821 248 844 232 858 202 851 208 877 176 890 156 871 121 900 148 897 178 881 212 885 254 861 280 855 307 836 349 843 393 873 403 892 448 878 483 901 508 896 499 926 555 904 608 920 706 1026 -44 1081',lambda x,y:3.65+.09*sin(x/61)+.08*cos(y/44),8,.29)

if __name__ == '__main__':
    import cv2, numpy as np, sys
    out = Path(sys.argv[1])
    img = cv2.imread(str(Path(__file__).resolve().parents[2]/'art-source/ski-bg.png'))
    labels = np.zeros((H,W),np.uint16)
    for i,(_,_,p,*_) in enumerate(parts):
        cv2.fillPoly(labels,[np.int32(p)],i)
    # Preserve only the visible texels of each object, dilating those to form
    # colour gutters under occluders. No second copy of trees on the terrain.
    for i,(name,_,p,*_) in enumerate(parts):
        x,y,w,h=cv2.boundingRect(np.int32(p))
        sy,sx = slice(max(0,y),min(H,y+h)),slice(max(0,x),min(W,x+w))
        mask=(labels[sy,sx]!=i).astype('uint8')
        if not mask.size or mask.all(): continue
        source=img[sy,sx]
        dist,indices=cv2.distanceTransformWithLabels(mask,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
        color=source[mask==0][indices-1]
        if name in ('Aurora','Alps','EastGrove','WestGrove','PineBasin','Piste','FarBank'):
            blur=cv2.GaussianBlur(color,(27,27),8)
            color[mask>0]=blur[mask>0]
        # Fully hidden texels behind the margins need no high-frequency detail.
        color[dist>50]=list(bytes.fromhex(parts[i][1]))[::-1]
        cv2.imwrite(str(out/f'{name}.png'),color)
    import json
    sizes=[]
    for name,*_ in parts:
        path=out/f'{name}.png'
        if path.is_file():
            a=cv2.imread(str(path))
            sizes.append((a.shape[0],name,a))
    rows=[]
    coords={}
    atlas=np.zeros((3600,3370,3),np.uint8)
    for h,name,a in sorted(sizes,reverse=True):
        w=a.shape[1]
        for row in rows:
            if row[0]+w+6 <= atlas.shape[1]:break
        else:
            row=[0,sum(r[2] for r in rows),h+6]
            rows.append(row)
        x,y=row[:2]
        row[0]+=w+6
        atlas[y:y+h+6,x:x+w+6]=cv2.copyMakeBorder(a,3,3,3,3,cv2.BORDER_REPLICATE)
        coords[name]=[x+3,y+3,w,h]
    h=sum(r[2] for r in rows)
    atlas=atlas[:h+16]
    coords['chips']={}
    for i,col in enumerate(sorted({c for _,c,*_ in parts})):
        atlas[h:h+16,i*16:i*16+16]=list(bytes.fromhex(col))[::-1]
        coords['chips'][col]=[i*16+8,h+8]
    cv2.imwrite(str(out/'Alpine.png'),atlas)
    (out/'uv.json').write_text(json.dumps(coords))

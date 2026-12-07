"""Draw cards using the scored geometry and replay locations."""
from pathlib import Path
from bisect import bisect_left
from PIL import Image, ImageDraw, ImageFont
import json
import math
import sys

width, height = 1200, 1880
canvas = Image.new('RGB', (width, height), '#14231b')
pen = ImageDraw.Draw(canvas)
font_root = Path('/usr/share/fonts/truetype/dejavu')
def font(size, bold=False, mono=False):
    name = ('DejaVuSansMono' if mono else 'DejaVuSans') + ('-Bold' if bold else '') + '.ttf'
    return ImageFont.truetype(font_root / name, size)
def text(x, y, s, size, color='#f2ecd7', bold=False, mono=False, anchor=None):
    pen.text((x, y), s, fill=color, font=font(size, bold, mono), anchor=anchor)
def mix(a,b,t):
    return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
samples = [
    ('2027-02-06','Paperclip','#e5ca8e',('Two tight U-turns.', 'A crest between', 'the braking zones.')),
    ('2027-02-08','Lightning Bolt','#ade4d6',('Alternate the lifts', 'through the zigzag.', 'Unwind on the', 'sweeping return.')),
    ('2027-02-11','Pretzel','#eab4bc',('Fold across the', 'infield on an', 'overpass. Brake', 'for the tight exit.')),
]
text(55,39,'THE DAILY LAP  /  COURSE LAB',25,'#b5d59d',True,True)
text(50,81,'Three freeform tracks',65,bold=True)
text(57,174,'Draft rotation  ·  top-down geometry from the game',28,'#b6c6b0')
for i, (day, title, accent, blurb) in enumerate(samples):
    r = json.loads((Path(sys.argv[1]) / (day+'.json')).read_text())
    y = 235 + 520*i
    pen.rounded_rectangle((50,y,1150,y+487),radius=32,fill='#20382b',outline='#405f4c',width=2)
    text(79,y+24,title,45,accent,True)
    text(1115,y+39,day[5:].replace('01-','JAN ').replace('02-','FEB '),24,'#d4e0cb',True,True,'ra')
    sc = r['track']['samples']
    xs = [p['x'] for p in sc]; zs = [p['z'] for p in sc]
    roads = min(655 / (max(xs)-min(xs)), 335 / (max(zs)-min(zs)))
    centerx=(min(xs)+max(xs))*0.5; centerz=(min(zs)+max(zs))*0.5
    ps=[(437+(p['x']-centerx)*roads, y+271+(p['z']-centerz)*roads) for p in sc]
    offsets=[p['s'] for p in sc]
    def ix(s): return min(len(sc)-1, bisect_left(offsets, s))
    pen.line(ps+[ps[0]], fill='#14271e', width=25, joint='curve')
    pen.line(ps+[ps[0]], fill='#e2d9b8', width=16, joint='curve')
    for a, b, p in zip(ps, ps[1:]+ps[:1], sc):
        pen.line([a,b],fill=mix((89,117,108),(235,205,131),min(1,(p.get('y') or 0)/11)), width=10)
    for c in r['crossings']:
        s=ix(c['upperS'])
        d0=max(0,s-16); d1=min(len(ps),s+17)
        color='#efb5c6' if title=='Pretzel' else '#f4ce84'
        pen.line(ps[d0:d1],fill='#14271e',width=29,joint='curve')
        pen.line(ps[d0:d1],fill=color,width=19,joint='curve')
        pen.line(ps[d0:d1],fill='#8c775e',width=9,joint='curve')
    for j in r['jumps']:
        a=ix(j['takeoff']); b=ix(j['landing'])
        pen.line(ps[a:b+1],fill='#20382b',width=24)
        u,v=ps[a],ps[b]
        for frac in [0.12,0.36,0.60,0.84]:
            cx=u[0]+frac*(v[0]-u[0]); cy=u[1]+frac*(v[1]-u[1])
            pen.ellipse((cx-3,cy-3,cx+3,cy+3),fill='#ade4d6')
    for d in r['lifts']:
        xx, yy = ps[ix(d)]
        pen.ellipse((xx-3,yy-3,xx+3,yy+3),fill='#ffab65')
    a,b=ps[:2]
    dx=b[0]-a[0];dy=b[1]-a[1]; length=math.hypot(dx,dy) or 1
    dx/=length;dy/=length
    u,v=a
    pen.polygon([(u+dx*15,v+dy*15),(u-dx*8-dy*10,v-dy*8+dx*10),(u-dx*8+dy*10,v-dy*8-dx*10)],fill='#b8eacb')
    pen.line((815,y+115,815,y+446), fill='#4d6853',width=2)
    for j, line in enumerate(blurb):
        text(848,y+144+j*39,line,29)
    m=r['metrics']
    text(849,y+342,f"{m['fast']['seconds']:.2f}s",40,accent,True,True)
    text(850,y+401,f"{m['meaningfulLifts']} lifts",26,'#dee7ce',True,True)
text(58,1810,'▲  Start     •  Lift off throttle     Pink: upper deck',24,'#c4d4b9')
text(57,1850,'Times and lift markers from the fast replay, not a player score.',20,'#a7b8a2')
canvas.save(sys.argv[2],quality=94,subsampling=0)

"""Draw the actual accepted geometry and bot stats; no decorative game-state claims."""
from datetime import date
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
import math
import sys

data = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
labels = {
    'classic': ('Classic', '#ddd1a5'),
    'cloverleaf': ('Cloverleaf', '#b2d388'),
    'ridge-switchbacks': ('Ridge switchbacks', '#f2b17a'),
    'accordion': ('Accordion', '#8fcbb1'),
    'folded-eight': ('Folded eight', '#c4b7f7'),
    'figure-eight': ('Figure eight', '#a9bbf6'),
    'lobe-and-hook': ('Lobe & hook', '#dfafc3'),
    'stem-loop': ('Lollipop', '#ffd37f'),
}
W, H = 1360, 2020
font_root = '/usr/share/fonts/truetype/dejavu/'
def font(size, bold=False, mono=False):
    return ImageFont.truetype(font_root + ('DejaVuSansMono' if mono else 'DejaVuSans') + ('-Bold' if bold else '') + '.ttf', size)
def label(day):
    return date.fromisoformat(day).strftime('%b %-d').upper()
def center_range(a,b): return (a+b)/2
def where_at(samples,s):
    return min(range(len(samples)), key=lambda i: abs(samples[i]['s']-s))

for page,start in enumerate(range(0,len(data),10), 1):
    rows=data[start:start+10]
    image=Image.new('RGB',(W,H),'#101d18')
    d=ImageDraw.Draw(image)
    d.text((60,45),'THE DAILY LAP   /   COURSE LAB',font=font(25,True,True),fill='#bad59b')
    d.text((56,83),'30 days, no weekly loop',font=font(59,True),fill='#f5eed7')
    d.text((60,163),f'{label(rows[0]["day"])} – {label(rows[-1]["day"])}  •  DRAFT UTC CALENDAR',font=font(24,True,True),fill='#b6c5ad')
    d.text((1300,166),f'{page:02}/03',anchor='ra',font=font(24,True,True),fill='#b6c5ad')
    for k,r in enumerate(rows):
        xx=60+(k%2)*636; yy=225+(k//2)*337
        w,h=604,312
        d.rounded_rectangle((xx,yy,xx+w,yy+h), radius=20, fill='#20352a',outline='#496454',width=2)
        title,color=labels[r['family']]
        d.text((xx+19,yy+14),label(r['day']),font=font(25,True,True),fill='#ede3ca')
        d.text((xx+w-18,yy+13),title,anchor='ra',font=font(26,True),fill=color)
        sc=r['track']['samples']
        xs=[p['x'] for p in sc]; zs=[p['z'] for p in sc]
        scale=min((w-107)/max(20,max(xs)-min(xs)),195/max(20,max(zs)-min(zs)))
        cx=center_range(min(xs),max(xs)); cz=center_range(min(zs),max(zs))
        ps=[(xx+w/2+(p['x']-cx)*scale, yy+151+(p['z']-cz)*scale) for p in sc]
        def track_line(segment):
            d.line(segment,fill='#111b17',width=max(11,round(12*scale)),joint='curve')
            d.line(segment,fill='#d8d0aa',width=max(8,round(9*scale)),joint='curve')
            d.line(segment,fill='#728682',width=max(5,round(6.5*scale)),joint='curve')
        track_line(ps+[ps[0]])
        for c in r['crossings']:
            j=where_at(sc,c['upperS']); radius=max(7,round(15*scale))
            ids=[(j+i)%len(sc) for i in range(-radius,radius+1)]
            segment=[ps[i] for i in ids]
            d.line(segment,fill='#15221b',width=max(17,round(18*scale)),joint='curve')
            d.line(segment,fill='#f6d281',width=max(11,round(11*scale)),joint='curve')
            d.line(segment,fill='#9b7955',width=max(6,round(7*scale)),joint='curve')
        for j in r['track'].get('jumps',[]):
            a=where_at(sc,j['takeoff']); b=where_at(sc,j['landing'])
            d.line(ps[a:b+1],fill='#c3eee7',width=6)
        u,v=ps[0]; a,b=ps[min(10,len(ps)-1)]
        dist=max(math.hypot(a-u,b-v),0.001); tx=(a-u)/dist; ty=(b-v)/dist
        d.polygon([(u+tx*13,v+ty*13),(u-tx*8-ty*8,v-ty*8+tx*8),(u-tx*8+ty*8,v-ty*8-tx*8)],fill='#f56e55')
        d.line((xx+20, yy+263,xx+w-20,yy+263),fill='#4e6656',width=1)
        m=r['quality']; air=(m['fast'].get('airborneTicks') or 0)/120
        d.text((xx+19,yy+275),f'{m["meaningfulLifts"]} lifts   ·   {air:.1f}s air',font=font(23,True,True),fill='#ebe4cf')
        extra = '2 BRIDGES' if len(r['crossings'])==2 else 'OVERPASS' if r['crossings'] else 'GAP' if r['track'].get('jumps') else ''
        if extra:
            d.text((xx+w-19, yy+278),extra,anchor='ra',font=font(21,True,True),fill='#f6d281')
    d.text((60,1934),'▲ Start   •   Gold: upper deck   •   Mint: gap',font=font(24),fill='#dddfc8')
    d.text((60,1970),'Lifts and airtime from the validated fast run, not a player score.',font=font(22),fill='#aabda9')
    image.save(out/f'daily-lap-calendar-{page}.jpg',quality=94,subsampling=0)

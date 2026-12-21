import os,sys
from PIL import Image, ImageDraw, ImageFont
K='public/assets/city/kit'; O='docs/art/previews/city-kit'; os.makedirs(O,exist_ok=True)
def L(n):
    p=f'{K}/{n}.png'
    return Image.open(p).convert('RGBA') if os.path.exists(p) else None
try: F=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',22)
except: F=ImageFont.load_default()
BG=(58,58,62,255)
# levels
types=['wall','farm','house','barracks','granary','market','academy','beacon']
C=320; sh=Image.new('RGBA',(160+C*3,len(types)*C+60),BG); d=ImageDraw.Draw(sh)
for j in range(3): d.text((160+j*C+C//2-20,18),f'{j+1} 級',fill='white',font=F)
for i,t in enumerate(types):
    y=60+i*C; d.text((20,y+C//2-12),t,fill='white',font=F)
    for j in range(3):
        im=L(f'{t}_{j+1}'); x=160+j*C
        if im: sh.alpha_composite(im.resize((C,C),Image.LANCZOS),(x,y))
        else: d.rectangle([x+20,y+20,x+C-20,y+C-20],outline=(110,110,110)); d.text((x+C//2-30,y+C//2-12),'待補',fill=(150,150,150),font=F)
sh.convert('RGB').save(f'{O}/levels.png')
props=['well','pond','tree_a','tree_b','flowerbed','lamp','cart','statue']
sh=Image.new('RGBA',(256*4,(256+40)*2),BG); d=ImageDraw.Draw(sh)
for i,n in enumerate(props):
    x,y=(i%4)*256,(i//4)*296; sh.alpha_composite(L(n),(x,y)); d.text((x+90,y+258),n,fill='white',font=F)
sh.convert('RGB').save(f'{O}/props.png')
# scenes: place by foot point (x,y) = bottom-center of tile; S scale for 512 tiles, props scaled S too
def scene(items,out):
    g=L('ground').copy()
    for n,x,y,s in sorted(items,key=lambda a:a[2]):
        im=L(n); w=int(im.width*s); im=im.resize((w,w),Image.LANCZOS)
        g.alpha_composite(im,(int(x-w/2),int(y-w*0.965)))
    g.convert('RGB').save(f'{O}/{out}.png')
S=0.55; P=0.55
def town(lv,extra):
    lv2=lambda t:f'{t}_{lv}' if L(f'{t}_{lv}') else f'{t}_1'
    base=[(lv2('wall'),960,330,S),(lv2('house'),760,470,S),(lv2('house'),1160,470,S),
          (lv2('farm'),560,620,S),(lv2('farm'),1360,620,S),(lv2('barracks'),960,620,S),(lv2('house'),960,800,S)]
    return base+extra
scene(town(1,[('tree_a',640,330,P),('tree_b',1290,330,P),('well',860,700,P)]),'before')
scene(town(3,[('tree_a',640,330,P),('tree_b',1290,330,P),('tree_b',1350,380,P),('well',860,700,P),('pond',1090,880,P),
  ('statue',660,760,P),('lamp',850,560,P),('lamp',1070,560,P),('flowerbed',760,880,P),('cart',1180,730,P),('tree_a',480,820,P)]),'after')
print('ok')

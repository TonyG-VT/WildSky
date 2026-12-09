"""Compose the actual WebGPU frame and the matching source take on a fixed 1080p board.
Run with Pillow and scipy. Input movies are decoded in their native frame order.
"""
from functools import lru_cache
import json
import math
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps
from scipy.interpolate import PchipInterpolator

ROOT=Path(__file__).resolve().parents[4]
RUN=Path.home()/'ai-runs/aetherwild-demo/run/child-moves-2/verification'
BEFORE=RUN.parents[2]/'look/cast-3d/for-user/child-moves'
MANIFEST=json.loads((ROOT/'public/child-moves-2/moves.json').read_text())
BG='#f5f1e7'; INK='#173d40'; MUTED='#526362'; RULE='#c6caba'
FONTS=Path('/System/Library/Fonts/Supplemental')
@lru_cache(None)
def font(name,size): return ImageFont.truetype(str(FONTS/name),size)
def text(canvas,xy,value,size,face='Arial.ttf',color=INK):
    ImageDraw.Draw(canvas).text(xy,value,font=font(face,size),fill=color,anchor='lt')

# short line for the overview, full note for the film, and frame to inspect
ROWS={
 'pickup-ground':('Ground pickup','The back knee dips before the lift.','The child steps into a low lunge and closes the left hand around the bead.',64),
 'pickup-waist':('Bench pickup','The reach clears the bench edge.','The stone pickup supplies the weight shift. A shallower bend brings the hand to bench height.',38),
 'carry-small':('Small carry','One hand holds. The free arm swings.','The bead follows the working palm while the free arm keeps the captured walking rhythm.',33),
 'carry-large':('Two-handed carry','The crate rolls with the shoulders.','Both hands stay on the crate handles. The slower steps move its weight from side to side.',47),
 'carry-long':('Long carry','The staff tips gently with each step.','The child carries the staff beside the hip and leaves room for the near knee to pass.',39),
 'put-down':('Ground set-down','The fingers open after touchdown.','The child lowers the bead to the ground, lets go and rises from the lunge.',58),
 'place-exact':('Precise placement','The hand slows and lifts off the cup.','The approach slows over the brass cup. The hand opens while the seated bead stays still.',47),
 'push':('Cart push','A forward lean loads the handle.','A forward walk supplies the feet. The torso leans into the rail and the wheels follow the hands.',43),
 'pull':('Cart pull','The child steps backward under load.','The performer walks backward. The child counters the pull through both hands on the rail.',44),
 'climb-ladder':('Ladder climb','One hand holds as the other reaches.','The captured ascent is fitted to the child’s arm span and the spacing of the brass rungs.',25)}
SOURCES={'pickup-ground':'Survival Stand to Kneel  /  Pitch Tent01','put-down':'Pitch Tent01  /  Survival Stand to Kneel',
 'pickup-waist':'Stone Skipping C1','place-exact':'Stone Skipping C1','pull':'Mobility Pro · Walk B Loop',
 'climb-ladder':'Ladder Pro · O12 ascent, left side up'}

def decode(path):
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',str(path)]))['streams'][0]
    w,h=info['width'],info['height']
    cmd=['ffmpeg','-v','error','-i',str(path),'-map','0:v:0','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24','-']
    with subprocess.Popen(cmd,stdout=subprocess.PIPE) as process:
        while data:=process.stdout.read(w*h*3):
            if len(data)!=w*h*3: raise ValueError(f'Truncated frame in {path}')
            yield Image.frombytes('RGB',(w,h),data)
        if process.wait(): raise RuntimeError(f'Decode failed on {path}')

@lru_cache(None)
def public_gif(name):
    im=Image.open(RUN/'catalog'/(name+'.gif'))
    frames=[]
    for f in range(im.n_frames):
        im.seek(f); frames.append(im.convert('RGB').copy())
    return frames

@lru_cache(None)
def movie(name):return list(decode(BEFORE/name))

@lru_cache(None)
def backwards():
    path=RUN/'public-backstep'
    meta=json.loads((path/'source.json').read_text())
    if meta['title']!='MOB1_Walk_B_Loop' or meta['frames']!=37:raise ValueError('Wrong reference take')
    return [Image.open(p).convert('RGB').crop((208,32,592,352)) for p in sorted(path.glob('frame-*.png'))]

DESC=PchipInterpolator([0,14,40,58,66],[0,8,52,96,112])
RISE=PchipInterpolator([0,12,40,52],[0,12,42,59])
def lerp_keys(f,x,y):
    for j in range(1,len(x)):
        if f<=x[j]:return y[j-1]+(f-x[j-1])/(x[j]-x[j-1])*(y[j]-y[j-1])
    return y[-1]
def frame_at(arr,n):return arr[max(0,min(len(arr)-1,round(n)))]

def public_at(name, frame):
    # Preserve the vendor's 10 fps sample times and dissolve between them at 30 fps.
    images=public_gif(name)
    t=max(0,min(len(images)-1,frame))
    return Image.blend(images[math.floor(t)],images[math.ceil(t)],t-math.floor(t))

def source(kind,f,F):
    if kind in ('pickup-ground','put-down'):
        t=f if kind=='pickup-ground' else lerp_keys(f,[0,24,55,76,107],[111,88,62,43,0])
        down=public_at('survival-stand-to-kneel',(110+float(DESC(min(66,t))))/3)
        up=public_at('pitch-tent01',(74+float(RISE(max(0,t-59))))/3)
        w=max(0,min(1,(t-58.5)/8));w=w*w*(3-2*w)
        return Image.blend(down,up,w)
    if kind in ('pickup-waist','place-exact'):
        t=f if kind=='pickup-waist' else lerp_keys(f,[0,18,38,50,64,91],[77,53,39,35,29,0])
        return public_at('stone-skipping-c1',(90+t)/3)
    if kind=='climb-ladder':
        return frame_at(movie('before-ladder-mocap.mp4'),42*f/(F-1)).crop((202,16,548,429))
    if kind=='pull':return frame_at(backwards(),(72*f/(F-1))%36)
    # The source walks across a wide, empty stage. A constant-speed crop keeps
    # the original footfalls and floor marks visible at child-comparison scale.
    progress=f/(F-1)
    image=frame_at(movie('before-carries-walking-mocap.mp4'),156*progress)
    left=round(-33+423*progress)
    window=(left,69,left+294,365)
    canvas=Image.new('RGB',(294,296),image.getpixel((0,70)))
    visible=(max(0,left),window[1],min(image.width,window[2]),window[3])
    canvas.paste(image.crop(visible),(visible[0]-left,0))
    return canvas

def paste_fit(board,pic,box,background):
    x,y,w,h=box
    ImageDraw.Draw(board).rectangle((x,y,x+w-1,y+h-1),fill=background)
    im=ImageOps.contain(pic,(w,h),Image.Resampling.LANCZOS)
    board.paste(im,(x+(w-im.width)//2,y+(h-im.height)//2))

def compose(out, engine):
    out.mkdir(parents=True,exist_ok=True)
    tiles=[]
    for row in MANIFEST['clips']:
        kind=row['id'];F=row['frames'];short,one,description,pick=ROWS[kind]
        title=row['label']; src=SOURCES.get(kind,'Walk Normal')
        actorcore=kind not in ('climb-ladder','pull')
        labels='ActorCore' if actorcore else 'MoCap Online'
        base=Image.new('RGB',(1920,1080),BG)
        text(base,(42,28),title,46,'Georgia.ttf')
        text(base,(44,94),'SKYWRIGHT',21,'Arial Bold.ttf')
        text(base,(1200,94),'SOURCE PERFORMANCE',21,'Arial Bold.ttf')
        text(base,(1200,865),src,25,'Arial Bold.ttf')
        rate='10 fps preview, blended to 30 fps' if kind in ('pickup-ground','put-down','pickup-waist','place-exact') else 'recorded performance'
        text(base,(1200,908),labels+'   /   '+rate,21,color=MUTED)
        ImageDraw.Draw(base).line((42,995,1878,995),fill=RULE,width=2)
        text(base,(42,1015),description,25)
        cmd=['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','30','-i','-','-c:v','libx264','-threads','4','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(out/(kind+'.mp4'))]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as enc:
            count=0
            for f,child in enumerate(decode(engine/('face-'+kind+'-whole.mp4'))):
                board=base.copy()
                paste_fit(board,child,(42,130,1120,848),'#e4d9bd')
                ref=source(kind,f,F);bg=ref.getpixel((1,1))
                paste_fit(board,ref,(1200,130,676,696),bg)
                enc.stdin.write(board.tobytes());count+=1
                if f==pick:tiles.append((short,one,child.copy()))
            enc.stdin.close()
            if enc.wait() or count!=F:raise RuntimeError(f'{kind} exported {count} of {F} frames')
        print('Composed',kind,flush=True)
    sheet=Image.new('RGB',(1920,1080),BG)
    text(sheet,(34,20),'The Skywright’s ten moves',47,'Georgia.ttf')
    for i,(label,caption,child) in enumerate(tiles):
        x=34+(i%5)*375;y=92+(i//5)*484
        # Same fixed camera as the corresponding film.
        paste_fit(sheet,child,(x,y,354,326),'#e3d8bd')
        text(sheet,(x,y+347),label,26,'Georgia Bold.ttf')
        text(sheet,(x,y+396),caption,17,color=MUTED)
    sheet.save(out/'ten-moves.jpg',quality=94,subsampling=0)
if __name__=='__main__':compose(Path(sys.argv[1]),Path(sys.argv[2]))

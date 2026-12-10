"""Adapted from ~/ai-runs/char-proof/tripo/check_shape.py. Compare Look C's entire cutout against the
alpha of a full Blender render. After the *one* camera fit, nothing is shifted, cropped or scaled by label.
Use coacd's python -I check_shape.py LABEL. See camera.json and calibrate_camera.py for calibration."""
from pathlib import Path
import sys,json
import numpy as np
from scipy import ndimage as nd
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from pixels import read,write
def stats(b):
 y,x=np.where(b)
 return [int(x.min()),int(y.min()),int(x.max()),int(y.max())]
def padded(a, fill=0):
 kwargs=((150,150),(120,120))+(((0,0),) if a.ndim>2 else ())
 return np.pad(a,kwargs,constant_values=fill)
def score(model,ref):
 intersection=int((model&ref).sum());union=int((model|ref).sum())
 return {'iou':intersection/union,'intersection_px':intersection,'union_px':union,
         'reference_only_px':int((ref&~model).sum()),'model_only_px':int((model&~ref).sum())}
def down(a, h, w):
    factor=a.shape[0]//h
    assert a.shape[:2]==(h*factor,w*factor)
    other=a.shape[2:]
    return a.astype(np.float32).reshape(h,factor,w,factor,*other).mean(axis=(1,3))
def run(label):
 ref=padded(read(HERE/'look-c-mask.png',1)>127)
 art=read(HERE/f'{label}-beauty.png')
 yy,xx=ref.shape;raw_alpha=down(art[:,:,3],yy,xx)
 model=raw_alpha>=128
 assert not any((model[0].any(),model[-1].any(),model[:,0].any(),model[:,-1].any())), 'Padding must be widened equally for both revisions; model touches the edge.'
 full=score(model,ref)
 overlay=np.full((*ref.shape,3),245,dtype=np.uint8)
 overlay[ref&model]=(80,83,85)
 overlay[ref&~model]=(206,78,48)
 overlay[model&~ref]=(41,109,185)
 write(HERE/f'{label}-overlay.png',overlay)
 write(HERE/f'{label}-alpha.png',model*255)
 write(HERE/'look-c-alpha.png',ref*255)
 # Neutral plain canvas. RGB values are premultiplied only after conversion to display space by the Blender PNG reader.
 a=art[:,:,3:4].astype(np.float32)/255
 small=down(art[:,:,:3]*a+231*(1-a),yy,xx)
 write(HERE/f'{label}-neutral.png',np.rint(small))
 measures={'model':label,'camera':'camera.json','pixel_frame':{'width':xx,'height':yy,'source_offset':[120,150]},**full,
  'reference_bounds':stats(ref),'model_bounds':stats(model),'edge_pixels_on_canvas':0,
  'model_alpha_threshold_sensitivity':{str(threshold):score(raw_alpha>=threshold,ref)['iou'] for threshold in [96,128,160]},
  'reference_contour_1px_sensitivity':{'eroded':score(model,nd.binary_erosion(ref))['iou'],'dilated':score(model,nd.binary_dilation(ref))['iou']},
  'comparison':'Every foreground pixel counts; actual internal gaps, hoses and scoop included. Ground shadow excluded. No bounding-box normalization or per-model fit.'}
 eyes=HERE.parent/'eyes'/f'{label}-full.json'
 if eyes.exists():measures['eye_evidence']=str(eyes)
 (HERE/f'{label}.json').write_text(json.dumps(measures,indent=2)+'\n')
 print(json.dumps(measures,indent=1))
if __name__=='__main__':run(sys.argv[1])

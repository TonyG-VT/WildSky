"""Extract the real digger from the approved Look C individual panel, preserving holes and excluding its cast shadow."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from pixels import read, write
from scipy import ndimage as nd
import numpy as np
W=Path(__file__).resolve().parent
a=read(W.parents[1]/'ref/digger-big.png',3).astype(float)
lo=a.min(2); hi=a.max(2)
mask=(hi-lo>12)|(hi<159)
y,x=np.indices(mask.shape)
# The panel also contains lettering at the far left, a bottom graphic rule, and a ground shadow touching each tread.
# Stop at the visible edge of the bottom-most metal/teeth. All vertices in reference coordinates, never model coordinates.
under = [(0,617),(26,621),(37,641),(50,651),(335,741),(362,750),(373,751),(407,742),(440,728),(457,710),(466,689),
         (469,662),(493,661),(571,682),(595,685),(611,683),(649,671),(674,655),(693,628),(703,610),(705,505),(900,506)]
mask &= y <= np.interp(x,np.array(under)[:,0],np.array(under)[:,1])
mask &= x>15
# Colour alone misses highlights inside the painted bucket, eye glass and shell. Fill bounded holes within these pieces.
large_hull=nd.binary_fill_holes(mask)
mask |= large_hull & (((x>705)&(y>375)&(y<485))|((x>90)&(x<575)&(y>280)&(y<505)))
mask=nd.binary_closing(mask,iterations=1)
labels,n=nd.label(mask,structure=np.ones((3,3)))
counts=np.bincount(labels.ravel()); counts[0]=0
mask=labels==counts.argmax()
write(W/'look-c-mask.png',mask*255)
art=np.full_like(a,247,dtype='uint8')
art[mask]=a[mask].astype('uint8')
write(W/'look-c-cutout.png',art)
rgba=np.dstack([a.astype('uint8'),mask.astype('uint8')*255])
write(W/'look-c-rgba.png',rgba)
print('Reference mask pixel area:',mask.sum())

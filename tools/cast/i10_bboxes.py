import bpy, sys
import numpy as np
for o in sorted(bpy.data.objects, key=lambda o: o.name):
    if o.type != 'MESH': continue
    co = np.array([o.matrix_world @ v.co for v in o.data.vertices])
    print('BB %-28s v%6d f%6d  x %.3f %.3f  y %.3f %.3f  z %.3f %.3f' % (o.name, len(co), len(o.data.polygons), co[:,0].min(), co[:,0].max(), co[:,1].min(), co[:,1].max(), co[:,2].min(), co[:,2].max()))

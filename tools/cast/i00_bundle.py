"""i00_bundle.py: list the Human Base Meshes bundle's objects (read only; the bundle is loaded with libraries.load, never opened or saved)."""
import bpy, sys
p = sys.argv[sys.argv.index('--')+1]
with bpy.data.libraries.load(p, link=False) as (src, dst):
    names = list(src.objects)
print('OBJECTS', len(names))
for n in names:
    print('OBJ', n)

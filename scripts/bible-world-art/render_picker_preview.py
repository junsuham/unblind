"""Render a transparent in-app portrait from a saved Bible World Blender rig.

Open the authored .blend in background mode, with its idle pose and studio camera:
Blender -b model.blend --python render_picker_preview.py -- /abs/path/preview.png
The source .blend is never resaved.
"""

from pathlib import Path
import sys

import bpy
from mathutils import Vector

destination = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
scene = bpy.context.scene
if not scene.camera:
    raise RuntimeError('The saved Blender file needs its studio camera.')

for obj in scene.objects:
    if obj.type == 'MESH' and obj.name.lower().startswith('studio floor'):
        obj.hide_render = True

camera = scene.camera
focus = Vector((0, 0, .88))
camera.location = (1.30, -5.7, 1.00)
camera.rotation_euler = (focus - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 1.96
scene.frame_set(1)
scene.render.resolution_x = 384
scene.render.resolution_y = 480
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(destination)
if scene.render.engine == 'CYCLES':
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
bpy.ops.render.render(write_still=True)

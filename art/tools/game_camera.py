"""Sets the GAME cameras to the cameras of mission 2 in the browser, one for each window shape.

Run `node art/tools/game-camera.mjs` first. It writes game_camera.json out of the running game.
Then, with art/source/lab.blend open, run this file in Blender. It changes nothing but these cameras.
"""
import json
import os
import bpy
from mathutils import Matrix, Vector

# Three.js has y up, Blender has z up: (x, y, z) becomes (x, -z, y).
Y_UP_TO_Z_UP = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def by_columns(numbers):
    return Matrix([numbers[i::4] for i in range(4)])


def apply(folder):
    with open(os.path.join(folder, "game_camera.json"), encoding="utf-8") as file:
        cameras = json.load(file)["cameras"]
    return {name: apply_one(name, data) for name, data in cameras.items()}


def apply_one(name, data):
    view, projection = by_columns(data["view"]), by_columns(data["projection"])
    aspect = data["width"] / data["height"]
    camera = bpy.data.objects.get(name)
    if not camera:
        camera = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        bpy.data.collections["CAMERAS"].objects.link(camera)
        camera.data.clip_start, camera.data.clip_end = 0.05, 300
    if name != "GAME":
        camera["aspect"] = aspect
    camera.matrix_world = Y_UP_TO_Z_UP @ view.inverted()
    lens = camera.data
    lens.sensor_fit = "HORIZONTAL"
    lens.sensor_width = 36
    lens.lens = projection[0][0] * 36 / 2
    # The sliders cover a part of the picture, so the view of the game is off centre.
    lens.shift_x = projection[0][2] / 2
    lens.shift_y = projection[1][2] / 2 / aspect
    bpy.context.view_layer.update()

    # How far apart are the two pictures, in pixels? Tried with points all over the lane.
    mine = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=data["width"], y=data["height"])
    mine = mine @ camera.matrix_world.inverted()
    theirs = projection @ view @ Y_UP_TO_Z_UP.inverted()
    worst = 0
    for x in range(-4, 15, 2):
        for y in (-3.4, 0, 2.5):
            for z in (0, 1.4):
                a, b = (m @ Vector((x, y, z, 1)) for m in (mine, theirs))
                worst = max(worst, abs(a.x / a.w - b.x / b.w) * data["width"] / 2, abs(a.y / a.w - b.y / b.w) * data["height"] / 2)
    return {"lens_mm": lens.lens, "shift": [lens.shift_x, lens.shift_y], "location": list(camera.location), "worst_error_px": worst}


if __name__ == "__main__":
    print(apply(bpy.path.abspath("//../tools")))

# Art rules

SCENE
- One long walled workshop yard, 60 x 24 m, small Indian industrial town,
  30 minutes before sunset, just after rain. Original place, no real brands.
- Sun is low, warm, from the left (west), 8 degrees above the horizon.
- Mood: quiet, used, believable. Not post-apocalyptic, not a showroom.

SCALE
- 1 Blender unit = 1 metre. Apply scale and rotation before export.
- Origin: at the floor for fixed objects, at the centre of mass for moving ones.
- Forward for vehicles is -Y in Blender. Check it in the game after export.

GEOMETRY
- No perfectly sharp edges. Bevel visible edges 2 to 10 mm, then use
  weighted normals.
- Spend triangles on the silhouette. Put small details in the normal map.
- No overlapping faces, loose vertices, flipped normals or n-gons on curves.

MATERIALS
- Metal/roughness workflow only. Metallic is 0 or 1, never in between,
  except where dirt covers metal.
- Base colour stays between sRGB 40 and 240. No pure black or white.
- Roughness must vary across every surface. This matters more than colour.
- Texture density: 512 px per metre, 1024 for the car and hero objects.
- Wear follows a cause: edges get knocked, hands polish handles, rain runs
  down from bolts, dust collects in corners and on top faces.
- No two copies may look identical. Vary rotation, tint and dirt.

TEXTURES
- Max 2048 px for hero objects, 1024 for others, 512 for small props.
- Pack occlusion, roughness and metallic into one image.
- Only CC0 or clearly licensed sources. Record each in CREDITS.md with its URL.

COLLIDERS
- Every moving object gets a separate simple collider named COL_<name>.
  Use boxes, spheres, cylinders or convex shapes. Never the visible mesh.
- Physics sizes in sim/ are the truth. The model must match them within 1 cm.

FILES
- art/source/<name>.blend, exported to public/models/<name>.glb

extends Node3D

var heights: PackedFloat32Array
var width: int
var extent: float
var step: float
var metadata: Dictionary
var material: ShaderMaterial

func load_world() -> bool:
 var raw = FileAccess.get_file_as_string("res://generated/aurelia.json")
 var parsed = JSON.parse_string(raw)
 if not parsed is Dictionary:
  return false
 metadata = parsed
 width = int(metadata.width)
 extent = float(metadata.extent)
 step = float(metadata.step)
 if width < 2 or width > 2048 or step <= 0.0:
  return false
 var bytes = FileAccess.get_file_as_bytes("res://generated/aurelia.f32")
 if bytes.size() != width * width * 4:
  return false
 heights = bytes.to_float32_array()
 material = ShaderMaterial.new()
 material.shader = preload("res://shaders/geology.gdshader")
 return true

func height(x: float, z: float) -> float:
 var px = clampf((x + extent) / step, 0.0, width - 1.0)
 var pz = clampf((z + extent) / step, 0.0, width - 1.0)
 var ix = mini(int(px), width - 2)
 var iz = mini(int(pz), width - 2)
 return lerpf(lerpf(heights[iz * width + ix], heights[iz * width + ix + 1], px - ix), lerpf(heights[(iz + 1) * width + ix], heights[(iz + 1) * width + ix + 1], px - ix), pz - iz)

func build() -> void:
 # Fixed 64-metre chunks. Every boundary uses the same canonical height samples.
 var count = int(ceil(extent * 2.0 / 64.0))
 for tz in range(count):
  for tx in range(count):
   make_chunk(-extent + tx * 64.0, -extent + tz * 64.0)

func make_chunk(x0: float, z0: float) -> void:
 var n = 32
 var vertices = PackedVector3Array()
 var normals = PackedVector3Array()
 var indices = PackedInt32Array()
 for z in range(n + 1):
  for x in range(n + 1):
   var wx = x0 + x * 2.0
   var wz = z0 + z * 2.0
   vertices.append(Vector3(wx, height(wx,wz), wz))
   normals.append(Vector3(height(wx-2.0,wz)-height(wx+2.0,wz),4.0,height(wx,wz-2.0)-height(wx,wz+2.0)).normalized())
 for z in range(n):
  for x in range(n):
   var a = z * (n+1) + x
   indices.append_array(PackedInt32Array([a,a+1,a+n+1,a+1,a+n+2,a+n+1]))
 var arrays = []
 arrays.resize(Mesh.ARRAY_MAX)
 arrays[Mesh.ARRAY_VERTEX] = vertices
 arrays[Mesh.ARRAY_NORMAL] = normals
 arrays[Mesh.ARRAY_INDEX] = indices
 var mesh = ArrayMesh.new()
 mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
 var instance = MeshInstance3D.new()
 instance.mesh = mesh
 instance.material_override = material
 add_child(instance)

extends Node3D

const Terrain = preload("res://scripts/terrain.gd")
const Network = preload("res://scripts/network.gd")
var terrain = Terrain.new()
var net = Network.new()
var camera = Camera3D.new()
var actor = Node3D.new()
var remote: Dictionary = {}
var ui = CanvasLayer.new()
var status_label = Label.new()
var hud = Label.new()
var menu = VBoxContainer.new()
var target = Vector3.ZERO
var heading = 0.0
var ready_world = false
var clock = 0.0
var shot_clock = 0.0
var confirmed_shot = -1
var confirmed_damage = -1
var hit_flash = 0.0
var damage_flash = 0.0
var mouse_turn = 0.0
var weapon = Node3D.new()
var crosshair = Label.new()
var network_smoke = false
var smoke_seq = -1

func _ready() -> void:
 add_child(ui)
 make_ui()
 add_child(terrain)
 if not terrain.load_world():
  status_label.text = "Canonical terrain missing. Run node desktop/tools/export-terrain.mjs"
  if "--smoke" in OS.get_cmdline_user_args() or "--network-smoke" in OS.get_cmdline_user_args():
   get_tree().quit(1)
  return
 terrain.build()
 build_lighting()
 add_child(actor)
 actor.add_child(camera)
 camera.position.y = 1.8
 camera.fov = 75
 camera.near = 0.05
 camera.far = 2200
 camera.current = true
 camera.add_child(weapon)
 build_weapon()
 actor.position = Vector3(0,terrain.height(0,20),20)
 add_child(net)
 net.changed.connect(apply_snapshot)
 net.status.connect(func(message): status_label.text = message)
 ready_world = true
 if "--smoke" in OS.get_cmdline_user_args():
  if terrain.get_child_count() != 400 or not is_finite(terrain.height(0,0)):
   get_tree().quit(1)
  else:
   print("ASHEN_NATIVE_SMOKE_OK")
   get_tree().quit(0)
 elif "--network-smoke" in OS.get_cmdline_user_args():
  network_smoke = true
  get_tree().create_timer(20.0).timeout.connect(func(): get_tree().quit(1))
  net.join_faction("Lantern Guild")

func build_lighting() -> void:
 var environment = Environment.new()
 var sky = Sky.new()
 var atmosphere = PhysicalSkyMaterial.new()
 atmosphere.rayleigh_coefficient = 2.1
 atmosphere.mie_coefficient = 0.009
 sky.sky_material = atmosphere
 environment.background_mode = Environment.BG_SKY
 environment.sky = sky
 environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
 environment.fog_enabled = true
 environment.fog_light_color = Color(.65,.48,.34)
 environment.fog_density = .0015
 var world_env = WorldEnvironment.new()
 world_env.environment = environment
 add_child(world_env)
 var sun = DirectionalLight3D.new()
 sun.rotation_degrees = Vector3(-28,-45,0)
 sun.light_color = Color(1.0,.79,.57)
 sun.light_energy = 1.3
 sun.shadow_enabled = true
 sun.directional_shadow_max_distance = 180.0
 add_child(sun)

func make_ui() -> void:
 var root = Control.new()
 root.mouse_filter = Control.MOUSE_FILTER_IGNORE
 ui.add_child(root)
 root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
 hud.position = Vector2(24,24)
 hud.add_theme_font_size_override("font_size",20)
 root.add_child(hud)
 status_label.position = Vector2(24,120)
 status_label.add_theme_font_size_override("font_size",18)
 root.add_child(status_label)
 menu.position = Vector2(24,180)
 root.add_child(menu)
 var title = Label.new()
 title.text = "ASHEN REACH / AURELIA"
 title.add_theme_font_size_override("font_size",28)
 menu.add_child(title)
 for faction in ["Lantern Guild","Wakekeepers","Free Captains"]:
  var b = Button.new()
  b.text = "Enlist / resume · " + faction
  b.pressed.connect(func():
   if ready_world:
    net.join_faction(faction)
  )
  menu.add_child(b)
 crosshair.text = "+"
 crosshair.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
 crosshair.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
 crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
 crosshair.hide()
 root.add_child(crosshair)
 crosshair.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
 status_label.text = "Start the shared server with npm run multiplayer."

func box(parent: Node3D, size: Vector3, pos: Vector3, color: Color) -> MeshInstance3D:
 var instance = MeshInstance3D.new()
 var mesh = BoxMesh.new()
 mesh.size = size
 instance.mesh = mesh
 var mat = StandardMaterial3D.new()
 mat.albedo_color = color
 mat.metallic = .35
 mat.roughness = .48
 instance.material_override = mat
 instance.position = pos
 parent.add_child(instance)
 return instance

func build_weapon() -> void:
 var dark = Color(.12,.15,.18)
 box(weapon,Vector3(.13,.16,.50),Vector3(.31,-.29,-.61),dark)
 box(weapon,Vector3(.18,.08,.32),Vector3(.31,-.19,-.57),Color(.49,.43,.34))
 box(weapon,Vector3(.055,.065,.23),Vector3(.31,-.26,-.95),Color(.2,.24,.28))
 box(weapon,Vector3(.05,.028,.09),Vector3(.31,-.14,-.55),Color(.12,.75,.9))

func make_entity(kind: String, faction: String) -> Node3D:
 var node = Node3D.new()
 var color = Color(.82,.39,.18) if faction != str(net.snapshot.self.faction) else Color(.18,.68,.82)
 if kind == "player":
  box(node,Vector3(.56,.72,.34),Vector3(0,1.14,0),color)
  box(node,Vector3(.38,.34,.34),Vector3(0,1.73,0),Color(.13,.18,.21))
  for side in [-1,1]:
   box(node,Vector3(.22,.72,.25),Vector3(side*.18,.42,0),Color(.18,.22,.25))
   box(node,Vector3(.18,.55,.22),Vector3(side*.39,1.1,0),color)
  box(node,Vector3(.14,.16,.62),Vector3(.37,1.15,-.28),Color(.15,.17,.19))
 elif kind == "loot":
  box(node,Vector3(.85,.45,.65),Vector3(0,.24,0),Color(.9,.64,.18))
 else:
  box(node,Vector3(.25,5.0,.25),Vector3(0,2.5,0),Color(.35,.42,.46))
  box(node,Vector3(1.6,.65,.25),Vector3(0,4.8,0),color)
 add_child(node)
 return node

func apply_snapshot(data: Dictionary) -> void:
 if data.is_empty():
  menu.show()
  crosshair.hide()
  Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
  return
 var p: Dictionary = data.self
 var serial = int(p.get("shotSerial",0))
 var damage = int(p.get("damageSerial",0))
 if confirmed_shot >= 0 and serial != confirmed_shot:
  shot_clock = .14
  if p.get("lastShotResult","") in ["Hit","Defeated"]:
   hit_flash = .18
 if confirmed_damage >= 0 and damage != confirmed_damage:
  damage_flash = .3
 confirmed_shot = serial
 confirmed_damage = damage
 if network_smoke:
  if smoke_seq < 0:
   smoke_seq = int(p.seq)
  elif int(p.seq) > smoke_seq:
   print("ASHEN_NATIVE_NETWORK_OK")
   get_tree().quit(0)
 target = Vector3(float(p.x),terrain.height(float(p.x),float(p.z)),float(p.z))
 heading = float(p.yaw)
 if menu.visible:
  actor.position = target
  actor.rotation.y = -heading
  menu.hide()
  crosshair.show()
  Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
 hud.text = "%s | HP %d | Kills %d\n%s\nWASD move · Mouse aim · Shift sprint · Fire LMB · F loot · C capture · R recharge/respawn · B carbine · H heal · 1/2 equip" % [p.faction,p.hp,p.score,JSON.stringify(p.inventory)]
 hud.text += "\n%s  %s / %s" % [p.weapon,p.get("charge",0),p.get("capacity",0)]
 var wanted = {}
 for q in data.players:
  if int(q.hp)>0:
   wanted[q.id] = [q,"player"]
 for l in data.loot:
  wanted[l.id] = [l,"loot"]
 for c in data.control:
  var item = c.duplicate()
  item["faction"] = data.territory.get(c.id,"Neutral")
  wanted[c.id] = [item,"control"]
 for id in remote.keys():
  if not wanted.has(id):
   remote[id].node.queue_free()
   remote.erase(id)
 for id in wanted:
  var q: Dictionary = wanted[id][0]
  var kind: String = wanted[id][1]
  var faction = str(q.get("faction",""))
  if remote.has(id) and remote[id].faction != faction:
   remote[id].node.queue_free()
   remote.erase(id)
  var pos = Vector3(float(q.x),terrain.height(float(q.x),float(q.z)),float(q.z))
  if not remote.has(id):
   var entity = make_entity(kind,faction)
   entity.position = pos
   remote[id] = {"node":entity,"target":pos,"yaw":0.0,"faction":faction}
  remote[id].target = pos
  remote[id].yaw = -float(q.get("yaw",0.0))

func _unhandled_input(event: InputEvent) -> void:
 if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
  mouse_turn = clampf(mouse_turn+event.relative.x*.012,-1.0,1.0)
 if event is InputEventKey and event.pressed and not event.echo:
  if event.keycode == KEY_ESCAPE:
   Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED else Input.MOUSE_MODE_CAPTURED
  if net.snapshot.is_empty():
   return
  if event.keycode == KEY_C:
   net.enqueue("capture")
  elif event.keycode == KEY_R:
   net.enqueue("respawn" if int(net.snapshot.self.hp)<=0 else "reload")
  elif event.keycode == KEY_B:
   net.enqueue("supply",{"item":"carbine"})
  elif event.keycode == KEY_H:
   net.enqueue("supply",{"item":"repair"})
  elif event.keycode == KEY_1:
   net.enqueue("equip",{"item":"pulse"})
  elif event.keycode == KEY_2:
   net.enqueue("equip",{"item":"carbine"})
  elif event.keycode == KEY_F:
   var p = net.snapshot.self
   for l in net.snapshot.loot:
    if Vector2(float(l.x)-float(p.x),float(l.z)-float(p.z)).length()<=4.0:
     net.enqueue("loot",{"id":l.id})
     break

func _process(delta: float) -> void:
 if not ready_world or net.snapshot.is_empty():
  return
 if network_smoke:
  if not net.busy:
   net.tick(.5,0.0,false)
  return
 actor.position = actor.position.lerp(target,1.0-exp(-delta*15.0))
 actor.rotation.y = lerp_angle(actor.rotation.y,-heading,1.0-exp(-delta*18.0))
 for item in remote.values():
  item.node.position = item.node.position.lerp(item.target,1.0-exp(-delta*12.0))
  item.node.rotation.y = lerp_angle(item.node.rotation.y,item.yaw,1.0-exp(-delta*12.0))
 clock += delta
 shot_clock = maxf(0.0,shot_clock-delta)
 hit_flash = maxf(0.0,hit_flash-delta)
 damage_flash = maxf(0.0,damage_flash-delta)
 crosshair.text = "×" if hit_flash>0.0 else "+"
 crosshair.modulate = Color(1.0,.4,.3) if damage_flash>0.0 else (Color(1.0,.75,.35) if hit_flash>0.0 else Color.WHITE)
 weapon.position.z = shot_clock*.3
 weapon.position.y = -.15 if int(net.snapshot.self.get("reloadMs",0))>0 else 0.0
 if clock < .125:
  return
 clock = 0.0
 var captured = Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
 var turn = mouse_turn if captured else 0.0
 var strafe = (float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A))) if captured else 0.0
 var drive = (float(Input.is_physical_key_pressed(KEY_W))-float(Input.is_physical_key_pressed(KEY_S))) if captured else 0.0
 var firing = captured and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
 if not net.busy:
  net.tick(clampf(turn,-1.0,1.0),drive,firing,strafe,captured and Input.is_physical_key_pressed(KEY_SHIFT))
  mouse_turn=0.0

extends Node

signal changed(snapshot: Dictionary)
signal status(message: String)
var base = "http://127.0.0.1:4178"
var token = ""
var snapshot: Dictionary = {}
var busy = false
var http: HTTPRequest
var request_kind = ""
var queued: Dictionary = {}

func _ready() -> void:
 http = HTTPRequest.new()
 http.timeout = 5.0
 http.max_redirects = 0
 add_child(http)
 http.request_completed.connect(completed)
 var configured = OS.get_environment("ASHEN_SERVER")
 if not configured.is_empty():
  base = configured.trim_suffix("/")
 if not (base.begins_with("https://") or base.begins_with("http://127.0.0.1:") or base.begins_with("http://localhost:")):
  status.emit("Use HTTPS for remote servers.")
  base = ""
 var key = "user://war_" + base.sha256_text() + ".session"
 if FileAccess.file_exists(key):
  token = FileAccess.get_file_as_string(key).strip_edges()

func send(path: String, payload: Dictionary = {}, post: bool = false) -> void:
 if busy or base.is_empty():
  return
 busy = true
 request_kind = path
 var headers = PackedStringArray(["Content-Type: application/json"])
 if not token.is_empty():
  headers.append("Authorization: Bearer " + token)
 var err = http.request(base+"/api/war/"+path,headers,HTTPClient.METHOD_POST if post else HTTPClient.METHOD_GET,JSON.stringify(payload) if post else "")
 if err != OK:
  busy = false
  status.emit("Connection unavailable.")

func join_faction(faction: String) -> void:
 if not token.is_empty():
  send("state")
 else:
  send("join",{"faction":faction},true)

func enqueue(kind: String, extra: Dictionary = {}) -> void:
 if queued.is_empty():
  queued = extra.duplicate()
  queued["type"] = kind

func tick(turn: float, drive: float, fire: bool, strafe: float = 0.0, sprint: bool = false) -> void:
 if busy or snapshot.is_empty():
  return
 var cmd = queued
 queued = {}
 if cmd.is_empty() and int(snapshot.self.hp)>0:
  if fire or absf(turn)>0.001 or absf(drive)>0.001 or absf(strafe)>0.001:
   cmd = {"type":"input","turn":turn,"drive":drive,"fire":fire,"strafe":strafe,"sprint":sprint}
 if cmd.is_empty():
  send("state")
 else:
  cmd["seq"] = int(snapshot.self.seq)+1
  send("command",cmd,true)

func completed(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
 busy = false
 if result != HTTPRequest.RESULT_SUCCESS:
  status.emit("Connection lost; retrying when available.")
  return
 var data = JSON.parse_string(body.get_string_from_utf8())
 if not data is Dictionary:
  status.emit("Invalid server response.")
  return
 if code == 401:
  token = ""
  snapshot = {}
  status.emit("Session expired. Select a faction again.")
  changed.emit(snapshot)
  return
 if data.has("token"):
  token = str(data.token)
  var f = FileAccess.open("user://war_"+base.sha256_text()+".session",FileAccess.WRITE)
  if f:
   f.store_string(token)
 if data.has("self"):
  snapshot = data
  changed.emit(snapshot)
 if data.has("event"):
  status.emit(str(data.event))
 elif data.has("error"):
  status.emit(str(data.error))
 elif request_kind == "join":
  status.emit("Connected to the shared universe.")

extends Node2D
## Runtime reference for SpriteProofAtlas/1. No editor import or addons needed.
## The two sides draw the same atlas region at different registration points.

const GROUND := 431
const CENTERS := [300, 852]
const MINT := Color("62edc0")
const CORAL := Color("ff8d85")
const MUTED := Color("a8afc4")
const WHITE := Color("f0f3fc")
var atlas := Image.new()
var texture: ImageTexture
var manifest: Dictionary
var frames: Array[Dictionary] = []
var index := 0
var playing := true
var elapsed := 0.0
var zoom := 1.0
var capture := ""
var compare := ""
var checking := false
var problem := ""

func _ready() -> void:
    texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    for arg in OS.get_cmdline_user_args():
        if arg == "--check":
            checking = true
        if arg.begins_with("--capture="):
            capture = arg.trim_prefix("--capture=")
        if arg.begins_with("--compare="):
            compare = arg.trim_prefix("--compare=")
    if not _load_data():
        _fail(problem)
        return
    if not compare.is_empty() and not _compare_previous():
        _fail("Reimport changed frame IDs, dimensions, order, reference, contact or anchors")
        return
    print("SPRITEPROOF ATLAS OK  frames=%d  actions=%d  scale=%.3f" % [frames.size(), manifest.actions.size(), zoom])
    if not capture.is_empty() and DisplayServer.get_name() == "headless":
        _fail("Capturing requires a display and rendering device")
    elif not capture.is_empty():
        playing = false
        _capture_frames()
    elif checking:
        get_tree().quit(0)

func _fail(message: String) -> void:
    playing = false
    push_error("SpriteProof: " + message)
    get_tree().quit(1)

func _point(d: Dictionary) -> Vector2:
    return Vector2(d.x, d.y)

func _rect(d: Dictionary) -> Rect2i:
    return Rect2i(int(d.x), int(d.y), int(d.w), int(d.h))

func _load_data() -> bool:
    problem = "Cannot read spriteproof.json"
    var doc = JSON.parse_string(FileAccess.get_file_as_string("res://spriteproof.json"))
    if not doc is Dictionary or doc.get("format") != "SpriteProofAtlas/1":
        return false
    manifest = doc
    problem = "Atlas dimensions or file invalid"
    var result := atlas.load_png_from_buffer(FileAccess.get_file_as_bytes("res://atlas.png"))
    if result != OK or atlas.get_size() != Vector2i(int(doc.atlas.width), int(doc.atlas.height)):
        return false
    if doc.fps < 1 or doc.fps > 30:
        return false
    texture = ImageTexture.create_from_image(atlas)
    var reach := Vector3.ONE
    var common := _point(doc.pivot)
    var reference := _point(doc.base)
    var sheet := Rect2i(Vector2i.ZERO, atlas.get_size())
    for action in doc.actions:
        var number := 0
        for f in action.frames:
            number += 1
            problem = "Bad rectangle or anchor for " + str(f.id)
            var cell := _rect(f.rect)
            var offset := _point(f.offset)
            var anchor := _point(f.anchor)
            if not sheet.encloses(cell) or offset + anchor != common:
                return false
            var source := Rect2i(Vector2i(offset), Vector2i(int(f.size.w),int(f.size.h)))
            if not Rect2i(Vector2i.ZERO, cell.size).encloses(source):
                return false
            var area := atlas.get_region(cell).get_used_rect()
            if f.bounds == null:
                if area.has_area() or f.gap != null or f.beforeGap != null:
                    return false
            else:
                var b: Dictionary = f.bounds
                var expected := Rect2i(int(offset.x+b.left), int(offset.y+b.top), int(b.right-b.left), int(b.bottom-b.top))
                problem = "Source pixels or gap do not match metadata for " + str(f.id)
                if area != expected or common.y-area.end.y != f.gap or reference.y-b.bottom != f.beforeGap:
                    return false
                for point in [reference, anchor]:
                    reach.x = maxf(reach.x, maxf(point.x-b.left,b.right-point.x))
                    reach.y = maxf(reach.y, point.y-b.top)
                    reach.z = maxf(reach.z, b.bottom-point.y)
            frames.append({"frame":f, "action":action.name, "number":number, "count":action.frames.size()})
    var fit := minf(220.0/reach.x,minf(288.0/reach.y,48.0/reach.z))
    zoom = minf(12.0, floorf(fit) if fit >= 1 else fit)
    problem = "No frames"
    return not frames.is_empty()

func _compare_previous() -> bool:
    var old = JSON.parse_string(FileAccess.get_file_as_string(compare))
    if not old is Dictionary or old.get("format") != manifest.format or old.base != manifest.base:
        return false
    if old.actions.size() != manifest.actions.size():
        return false
    for ai in range(old.actions.size()):
        var a: Dictionary = old.actions[ai]
        var b: Dictionary = manifest.actions[ai]
        if a.name != b.name or a.source != b.source or a.frames.size() != b.frames.size():
            return false
        for fi in range(a.frames.size()):
            for field in ["id", "size", "anchor", "contact", "manual"]:
                if a.frames[fi][field] != b.frames[fi][field]:
                    return false
    print("SPRITEPROOF REIMPORT OK  frames=",frames.size())
    return true

func _process(delta: float) -> void:
    if not playing or frames.is_empty():
        return
    elapsed += delta
    if elapsed * manifest.fps >= 1.0:
        elapsed = fmod(elapsed,1.0/manifest.fps)
        index = (index+1) % frames.size()
        queue_redraw()

func _unhandled_key_input(event: InputEvent) -> void:
    if not event.pressed or event.echo or not capture.is_empty():
        return
    match event.keycode:
        KEY_SPACE:
            playing = not playing
        KEY_LEFT, KEY_RIGHT:
            playing = false
            index = posmod(index + (1 if event.keycode == KEY_RIGHT else -1), frames.size())
        KEY_TAB:
            for i in range(1,frames.size()+1):
                var j := (index+i)%frames.size()
                if frames[j].action != frames[index].action:
                    index = j
                    break
        KEY_R:
            get_tree().reload_current_scene()
            return
    elapsed = 0.0
    queue_redraw()

func _label(text: String, x: float, y: float, color: Color, size := 17, width := -1.0) -> void:
    draw_string(ThemeDB.fallback_font, Vector2(x,y), text, HORIZONTAL_ALIGNMENT_LEFT, width, size, color)

func _origin(f: Dictionary, side: int) -> Vector2:
    var registration := _point(manifest.pivot)
    if side == 0:
        registration += _point(manifest.base) - _point(f.anchor)
    return Vector2(CENTERS[side],GROUND) - (registration*zoom).round()

func _draw() -> void:
    if frames.is_empty():
        return
    var data := frames[index]
    var f: Dictionary = data.frame
    _label("SpriteProof",34,47,WHITE,27)
    _label("GODOT 4   /   FIXED CAMERA",213,45,MUTED,14)
    _label("%s    %02d / %02d" % [data.action,data.number,data.count],740,46,WHITE,21,375)
    for side in range(2):
        var center: int = CENTERS[side]
        var accent := MINT if side == 1 else CORAL
        var left := center-266
        draw_rect(Rect2(left,78,532,448),Color("191c29"))
        for k in range(-8,9):
            draw_line(Vector2(center+k*30,145),Vector2(center+k*30,481),Color("25293a"))
        for k in range(-9,2):
            draw_line(Vector2(left+17,GROUND+k*30),Vector2(left+516,GROUND+k*30),Color("25293a"))
        _label("ADJUSTED" if side == 1 else "ORIGINAL",left+22,116,accent,16)
        var gap = f.gap if side == 1 else f.beforeGap
        _label("EMPTY" if gap == null else "%+d px" % int(gap),left+425,116,accent,18)
        draw_line(Vector2(left+14,GROUND),Vector2(left+518,GROUND),accent,1.0)
        var region := Rect2(_rect(f.rect))
        var destination := Rect2(_origin(f,side),(region.size*zoom).round())
        draw_texture_rect_region(texture, destination, region)
        var base := _point(f.anchor if side == 1 else manifest.base)
        _label("Anchor  (%d, %d)" % [int(base.x),int(base.y)],left+22,505,MUTED,15)
        _label(str(f.contact).to_upper(),left+400,505,MUTED,15)
    _label("%02d / %02d     %s" % [index+1,frames.size(),f.id],34,567,WHITE,18,650)
    _label("%d FPS     %s" % [int(manifest.fps),"PLAY" if playing else "PAUSED"],941,567,MINT,16)
    _label("Space   Play / pause        Arrows   Step        Tab   Next action        R   Reload atlas",34,614,MUTED,16)

# Compare actual framebuffer colors against every fully opaque source pixel at
# integral magnification. A headless/dummy renderer cannot pass this check.
func _capture_frames() -> void:
    if DirAccess.make_dir_recursive_absolute(capture) != OK:
        _fail("Cannot create screenshot folder")
        return
    var samples := 0
    for i in range(frames.size()):
        index = i
        queue_redraw()
        await RenderingServer.frame_post_draw
        var shot := get_viewport().get_texture().get_image()
        if shot == null or shot.get_size() != Vector2i(1152,648):
            _fail("No rendered viewport")
            return
        var f: Dictionary = frames[i].frame
        var cell := _rect(f.rect)
        if zoom >= 1 and f.bounds != null:
            for y in range(cell.size.y):
                for x in range(cell.size.x):
                    var expected := atlas.get_pixelv(cell.position+Vector2i(x,y))
                    if expected.a < 1.0:
                        continue
                    for side in range(2):
                        var pos := Vector2i(_origin(f,side) + (Vector2(x,y)+Vector2(0.5,0.5))*zoom)
                        var actual := shot.get_pixelv(pos)
                        var diff := Vector3(expected.r-actual.r,expected.g-actual.g,expected.b-actual.b)
                        if diff.length() > 0.04:
                            _fail("Render mismatch at frame %d, side %d, pixel %s" % [i,side,pos])
                            return
                        samples += 1
        if shot.save_png(capture.path_join("frame_%03d.png" % (i+1))) != OK:
            _fail("Screenshot write failed")
            return
    print("SPRITEPROOF RENDER OK  frames=%d  opaque_samples=%d" % [frames.size(),samples])
    get_tree().quit(0)

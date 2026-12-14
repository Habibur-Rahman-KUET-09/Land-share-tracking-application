"""Turns record.mjs's output into the two videos and the voiceover script.

    python3 compose.py demo-out

Each shot: the phone screen (a stretch of a recording between two marks,
sped up when asked, held on its last frame while the words still need
time) in the brand stage, a ripple wherever a finger tapped, the caption
sliding in beside it and, in the tutorial, whose phone it is. Shots are cut
on the music's beat and joined with transitions (a soft wipe when the
recording changes, a dissolve within one). The music is made by music.py.
Out: kistify-{promo,tutorial}.mp4, their .srt, the music on its own (.m4a),
kistify-voiceover-script.md, kistify-facebook.mp4 (4:5, text-led, for the
feed, where most watch with the sound off) and kistify-reels.mp4 (the same
in 9:16).
"""
import json
import math
import os
import subprocess
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import music  # noqa: E402

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
FPS = 30
TL = json.load(open(os.path.join(HERE, "timeline.json"), encoding="utf-8"))
WORK = f"{OUT}/work"
os.makedirs(WORK, exist_ok=True)

STYLE = {
    # Upbeat, every cut on the beat, a different move each time, whooshes,
    # and a slow push in on every shot.
    "promo": dict(bpm=120, beats=1, zoom=True, badges=False, loud=-16, size=(1920, 1080), stage="stage", beat_from=1,
                  moves=["smoothleft", "zoomin", "smoothup", "smoothright", "radial", "smoothdown"]),
    # Calm, under a voice: dissolves within a recording, a wipe between them.
    "tutorial": dict(bpm=90, beats=1, zoom=False, badges=True, loud=-24, size=(1920, 1080), stage="stage", beat_from=1,
                     moves=None),
    # The post's story in 4:5: questions slide up, a flash to the answer,
    # then the features on the beat; the beat starts with the answer.
    "facebook": dict(bpm=120, beats=1, zoom=True, badges=False, loud=-16, size=(1080, 1350), stage="stage-fb",
                     beat_from="fb-reveal", moves=["smoothleft", "zoomin", "smoothup", "smoothright", "radial"]),
    # The same story in 9:16 for Reels and stories.
    "reels": dict(bpm=120, beats=1, zoom=True, badges=False, loud=-16, size=(1080, 1920), stage="stage-reels",
                  beat_from="fb-reveal", shots="facebook", card_tag="reels-",
                  moves=["smoothleft", "zoomin", "smoothup", "smoothright", "radial"]),
}


PORTRAIT = ("facebook", "reels")


def run(args):
    r = subprocess.run(args, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode:
        sys.exit(f"ffmpeg failed:\n{' '.join(args)}\n{r.stderr[-3000:]}")


def screen(kind):
    """Where the phone's screen sits on that video's stage."""
    name = {"facebook": "screen-fb", "reels": "screen-reels"}.get(kind, "screen")
    return json.load(open(f"{OUT}/art/{name}.json"))


def frame_png(kind):
    """The stage with a see-through, round-cornered hole where the screen shows."""
    stage = Image.open(f"{OUT}/art/{STYLE[kind]['stage']}.png").convert("RGBA")
    hole = Image.new("L", stage.size, 255)
    s = screen(kind)
    ImageDraw.Draw(hole).rounded_rectangle([s["x"], s["y"], s["x"] + s["w"] - 1, s["y"] + s["h"] - 1], radius=s["r"], fill=0)
    stage.putalpha(hole)
    stage.save(f"{WORK}/frame-{kind}.png")


RIPPLE = 120  # px, the ripple pictures' size


def ripple_pngs():
    """A tap: a dot that fades while a ring grows out of it (20 frames)."""
    os.makedirs(f"{WORK}/ripple", exist_ok=True)
    k = 4
    n = 20
    for i in range(n):
        p = i / (n - 1)
        ease = 1 - (1 - p) ** 3
        im = Image.new("RGBA", (RIPPLE * k, RIPPLE * k), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        c = RIPPLE * k / 2
        r = (14 + 42 * ease) * k
        d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, int(235 * (1 - p))), width=int(5 * k))
        if p < 0.6:
            r2 = 15 * k
            d.ellipse([c - r2, c - r2, c + r2, c + r2], fill=(20, 110, 90, int(150 * (1 - p / 0.6))), outline=(255, 255, 255, int(220 * (1 - p / 0.6))), width=int(3 * k))
        im.resize((RIPPLE, RIPPLE), Image.LANCZOS).save(f"{WORK}/ripple/r{i:02d}.png")


def scene_meta(name):
    return json.load(open(f"{OUT}/scenes/{name}/frames.json"))


def scene_video(name):
    """A recording's frames, each shown until the next arrived, as a 30 fps video."""
    path = f"{WORK}/{name}.mp4"
    if os.path.exists(path):
        return path
    d = f"{OUT}/scenes/{name}"
    meta = scene_meta(name)
    frames, end = meta["frames"], meta["marks"]["end"]
    lines = ["ffconcat version 1.0"]
    for i, f in enumerate(frames):
        start = 0 if i == 0 else f["t"]
        nxt = frames[i + 1]["t"] if i + 1 < len(frames) else end
        lines += [f"file '{os.path.abspath(d)}/{f['file']}'", f"duration {max(nxt - start, 1 / FPS):.3f}"]
    lines.append(f"file '{os.path.abspath(d)}/{frames[-1]['file']}'")
    open(f"{WORK}/{name}.txt", "w").write("\n".join(lines) + "\n")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", f"{WORK}/{name}.txt", "-vf", f"fps={FPS},format=yuv420p",
         "-c:v", "libx264", "-crf", "16", "-preset", "medium", path])
    return path


def say_time(text):
    """About how long the line takes to say, at an easy pace."""
    return len(text.split()) / 2.1 + 1.0


def push_in(n, W, H):
    """A slow zoom towards the centre over n frames (drawn at twice the size so it glides)."""
    return (f",scale={2 * W}:{2 * H},zoompan=z='1+0.035*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2'"
            f":d=1:s={W}x{H}:fps={FPS}")


def shot(kind, i, s, length, T):
    """Renders shot i, `length` seconds long, its first T seconds under the
    transition in."""
    st = STYLE[kind]
    W, H = st["size"]
    out = f"{WORK}/{kind}-{i:02d}.mp4"
    n = int(round(length * FPS))
    if s.get("card"):
        run(["ffmpeg", "-y", "-i", f"{OUT}/art/card-{st.get('card_tag', '')}{s['card']}.png",
             "-vf", f"scale={2 * W}:{2 * H},zoompan=z='1+0.06*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={n}:s={W}x{H}:fps={FPS},format=yuv420p",
             "-frames:v", str(n), "-c:v", "libx264", "-crf", "17", out])
        return out
    meta = scene_meta(s["scene"])
    m = meta["marks"]
    a, b, sp = m[s["from"]], m[s["to"]], s.get("speed", 1.0)
    clip = (b - a) / sp
    sc = screen(kind)
    x, y, w, h = sc["x"], sc["y"], sc["w"], sc["h"]
    vw, vh = meta.get("viewport", {"width": 412, "height": 892}).values()
    inputs = ["-i", scene_video(s["scene"]), "-loop", "1", "-i", f"{WORK}/frame-{kind}.png", "-loop", "1", "-i", f"{OUT}/art/cap-{kind}-{i}.png"]
    fc = [f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=(PTS-STARTPTS)/{sp},scale={w}:{h},"
          f"tpad=stop_mode=clone:stop_duration={length - clip + 0.2:.2f}[ph]",
          f"color=c=black:s={W}x{H}:r={FPS}:d={length:.3f}[base]",
          "[base][ph]overlay={x}:{y}:shortest=1[v0]".format(x=x, y=y)]
    cur = "v0"
    taps = [t for t in meta.get("taps", []) if a - 0.15 <= t["t"] <= b]
    if taps:
        inputs += ["-framerate", str(FPS), "-i", f"{WORK}/ripple/r%02d.png"]
        ri = 3
        fc.append(f"[{ri}:v]format=rgba,split={len(taps)}" + "".join(f"[r{j}]" for j in range(len(taps))))
        for j, t in enumerate(taps):
            ts = max(0.0, (t["t"] - a) / sp - 0.05)
            px = x + t["x"] * w / vw - RIPPLE / 2
            py = y + t["y"] * h / vh - RIPPLE / 2
            fc.append(f"[r{j}]setpts=PTS-STARTPTS+{ts:.3f}/TB[rs{j}]")
            fc.append(f"[{cur}][rs{j}]overlay={px:.0f}:{py:.0f}:eof_action=pass[t{j}]")
            cur = f"t{j}"
    fc.append(f"[{cur}][1:v]overlay=0:0[v1]")
    cur = "v1"
    if st["badges"] and s["scene"] in TL.get("badges", {}):
        inputs += ["-loop", "1", "-i", f"{OUT}/art/badge-{s['scene']}.png"]
        bi = inputs.count("-i") - 1
        fc.append(f"[{bi}:v]format=rgba[bd];[{cur}][bd]overlay=0:0[vb]")
        cur = "vb"
    c0 = T * 0.55
    fc.append(f"[2:v]format=rgba,fade=t=in:st={c0:.2f}:d=0.45:alpha=1[cp]")
    fc.append(f"[{cur}][cp]overlay=x='90*pow(1-min(max((t-{c0:.2f})/0.55\\,0)\\,1)\\,3)':y=0" +
              (push_in(n, W, H) if st["zoom"] else "") + ",format=yuv420p[v]")
    run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(fc), "-map", "[v]", "-frames:v", str(n), "-r", str(FPS),
         "-c:v", "libx264", "-crf", "17", out])
    return out


def stamp(t, srt=False):
    m, s = divmod(max(t, 0), 60)
    if srt:
        return f"00:{int(m):02d}:{int(s):02d},{int(round((s % 1) * 1000)) % 1000:03d}"
    return f"{int(m)}:{int(s):02d}"


def bn(s):
    return "".join("০১২৩৪৫৬৭৮৯"[int(c)] if c.isdigit() else c for c in s)


def move(kind, shots, k):
    """The transition into shot k."""
    prev, cur = shots[k - 1], shots[k]
    if kind in PORTRAIT:
        if cur.get("layout") == "question":
            return "slideup"
        if cur.get("layout") == "reveal":
            return "fadewhite"
        if prev.get("layout") == "reveal":
            return "circleopen"
        if cur.get("layout") in ("types", "close"):
            return "smoothup" if cur.get("layout") == "types" else "fade"
    if prev.get("card") == "intro":
        return "circleopen"
    if cur.get("card") == "outro":
        return "fadewhite" if kind == "promo" else "fade"
    moves = STYLE[kind]["moves"]
    if moves:
        return moves[(k - 2) % len(moves)]
    return "fade" if prev.get("scene") == cur.get("scene") else "smoothleft"


def build(kind):
    st = STYLE[kind]
    beat = 60 / st["bpm"]
    T = beat * st["beats"]
    shots = TL[st.get("shots", kind)]
    # How long each shot stays fully on screen: what the clip and the words
    # need, rounded up to whole beats so every cut lands on one.
    need = []
    for s in shots:
        words = s["hold"] if "hold" in s else say_time(s["vo"])
        if s.get("card"):
            want = words if "hold" in s else max(words, 3.5)
        else:
            m = scene_meta(s["scene"])["marks"]
            want = max((m[s["to"]] - m[s["from"]]) / s.get("speed", 1.0), words)
        need.append(math.ceil(want / beat - 1e-6) * beat)
    lengths = [nd + (T if k < len(shots) - 1 else 0) for k, nd in enumerate(need)]
    offsets = [0.0]
    for k in range(1, len(shots)):
        offsets.append(offsets[-1] + lengths[k - 1] - T)
    total = offsets[-1] + lengths[-1]

    parts = [shot(kind, k, s, lengths[k], T if k else 0) for k, s in enumerate(shots)]

    cuts = [offsets[k] + T / 2 for k in range(1, len(shots))]
    bf = st["beat_from"]
    beat_at = bf if isinstance(bf, int) else next(k for k, s in enumerate(shots) if s.get("card") == bf)
    wav = f"{WORK}/{kind}-music.wav"
    music.make(wav, total, st["bpm"], "tutorial" if kind == "tutorial" else "promo", start=offsets[beat_at],
               outro=cuts[-1] - T / 2, whooshes=cuts[1:-1] if kind == "promo" else cuts[:-1] if kind in PORTRAIT else ())
    norm = f"loudnorm=I={st['loud']}:TP=-1.5:LRA=11"
    if kind not in PORTRAIT:
        run(["ffmpeg", "-y", "-i", wav, "-af", norm, "-c:a", "aac", "-b:a", "192k", f"{OUT}/kistify-{kind}-music.m4a"])

    inputs = []
    for p in parts:
        inputs += ["-i", p]
    inputs += ["-i", wav]
    fc, cur = [], "0:v"
    for k in range(1, len(parts)):
        fc.append(f"[{cur}][{k}:v]xfade=transition={move(kind, shots, k)}:duration={T:.4f}:offset={offsets[k]:.4f}[x{k}]")
        cur = f"x{k}"
    # The social videos open on their question, the first frame its thumbnail.
    fc.append(f"[{cur}]fade=t=in:st=0:d={0.12 if kind in PORTRAIT else 0.5},fade=t=out:st={total - 0.8:.3f}:d=0.8,format=yuv420p[v]")
    fc.append(f"[{len(parts)}:a]{norm},afade=t=out:st={total - 1.2:.3f}:d=1.2[a]")
    run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-t", f"{total:.3f}",
         "-c:v", "libx264", "-crf", "19", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", f"{OUT}/kistify-{kind}.mp4"])

    # When each line is said: from the middle of the transition in to the
    # middle of the one out.
    rows = []
    for k, s in enumerate(shots):
        a = offsets[k] + (T / 2 if k else 0)
        b = offsets[k + 1] + T / 2 if k + 1 < len(shots) else total
        rows.append((a, b, s))
    if kind not in PORTRAIT:
        with open(f"{OUT}/kistify-{kind}.srt", "w", encoding="utf-8") as f:
            for n, (a, b, s) in enumerate(rows, 1):
                f.write(f"{n}\n{stamp(a, True)} --> {stamp(b, True)}\n{s['vo']}\n\n")
    print(kind, f"{total:.1f}s,", len(parts), "shots")
    return rows, total


ripple_pngs()
for k in STYLE:
    frame_png(k)
videos = {k: build(k) for k in ("facebook", "reels", "promo", "tutorial")}

names = {"promo": "ছোট promo ভিডিও", "tutorial": "পুরো টিউটোরিয়াল"}
with open(f"{OUT}/kistify-voiceover-script.md", "w", encoding="utf-8") as f:
    f.write("# Kistify ভিডিওর বাংলা ভয়েসওভার স্ক্রিপ্ট\n\n")
    f.write("প্রতিটা লাইন ভিডিওর পাশে লেখা সময়ে শুরু করুন। সময়গুলো স্বাভাবিক গতিতে পড়ার হিসাবে রাখা; একটু আগে শেষ হলে সমস্যা নেই, পরের লাইন তার সময়েই শুরু করুন।\n\n")
    f.write("**রেকর্ডিংয়ের টিপস:** শান্ত ঘরে, মোবাইল মুখ থেকে এক হাত দূরে রেখে রেকর্ড করুন। হাসিমুখে, আলাপের মতো করে বলুন। পুরোটা একবারে না বলে লাইন ধরে ধরে রেকর্ড করলে ভুল ঠিক করা সহজ। শেষে CapCut বা InShot-এ ভিডিওর সাথে কণ্ঠ মিলিয়ে নিন।\n\n")
    f.write("**মিউজিক:** ভিডিওতে ব্যাকগ্রাউন্ড মিউজিক দেওয়া আছে। কণ্ঠ বসানোর সময় ভিডিওর নিজের আওয়াজ promo-তে ৩০–৪০%, টিউটোরিয়ালে ৬০–৭০% রাখুন, যেন কথা পরিষ্কার শোনা যায়। শুধু মিউজিক আলাদা লাগলে `kistify-promo-music.m4a` আর `kistify-tutorial-music.m4a` আছে।\n\n")
    for kind in ("promo", "tutorial"):
        rows, total = videos[kind]
        f.write(f"## {names[kind]} (`kistify-{kind}.mp4`, মোট {bn(stamp(total))} মিনিট)\n\n")
        for a, b, s in rows:
            f.write(f"**{bn(stamp(a))} – {bn(stamp(b))}** · পর্দায়: *{s['cap']}*\n\n> {s['vo']}\n\n")
print("done")

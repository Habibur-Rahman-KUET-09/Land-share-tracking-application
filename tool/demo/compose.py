"""Turns record.mjs's output into the two videos and the voiceover script.

    python3 compose.py demo-out

Each shot: the phone screen (a stretch of a recording between two marks,
sped up when asked, held on its last frame while the words still need
time) inside the brand stage, with the step's caption beside it, faded in
and out; title cards before and after. Out: kistify-tutorial.mp4,
kistify-promo.mp4, kistify-voiceover-script.md and an .srt for each.
"""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
FPS = 30
TL = json.load(open(os.path.join(HERE, "timeline.json"), encoding="utf-8"))
SCREEN = json.load(open(f"{OUT}/art/screen.json"))
WORK = f"{OUT}/work"
os.makedirs(WORK, exist_ok=True)


def run(args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def frame_png():
    """The stage with a see-through, round-cornered hole where the screen shows."""
    stage = Image.open(f"{OUT}/art/stage.png").convert("RGBA")
    hole = Image.new("L", stage.size, 255)
    d = ImageDraw.Draw(hole)
    s = SCREEN
    d.rounded_rectangle([s["x"], s["y"], s["x"] + s["w"] - 1, s["y"] + s["h"] - 1], radius=s["r"], fill=0)
    stage.putalpha(hole)
    stage.save(f"{WORK}/frame.png")


def scene_video(name):
    """A recording's frames, each shown until the next arrived, as a 30 fps video."""
    path = f"{WORK}/{name}.mp4"
    if os.path.exists(path):
        return path
    d = f"{OUT}/scenes/{name}"
    meta = json.load(open(f"{d}/frames.json"))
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


def marks(name):
    return json.load(open(f"{OUT}/scenes/{name}/frames.json"))["marks"]


def say_time(text):
    """About how long the line takes to say, at an easy pace."""
    return len(text.split()) / 2.1 + 1.0


def shot(kind, i, s):
    out = f"{WORK}/{kind}-{i:02d}.mp4"
    words = say_time(s["vo"])
    if s.get("card"):
        dur = max(words, 3.5)
        n = int(dur * FPS)
        # A slow push in, so a card that stays up a while isn't a still.
        run(["ffmpeg", "-y", "-i", f"{OUT}/art/card-{s['card']}.png",
             "-vf", f"scale=3840:2160,zoompan=z='1+0.06*on/{n}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={n}:s=1920x1080:fps={FPS},"
                    f"format=yuv420p,fade=t=in:st=0:d=0.4,fade=t=out:st={dur - 0.4:.2f}:d=0.4",
             "-c:v", "libx264", "-crf", "18", "-r", str(FPS), out])
        return out, dur
    m = marks(s["scene"])
    a, b, sp = m[s["from"]], m[s["to"]], s.get("speed", 1.0)
    clip = (b - a) / sp
    dur = max(clip, words)
    x, y, w, h = SCREEN["x"], SCREEN["y"], SCREEN["w"], SCREEN["h"]
    fc = (f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=(PTS-STARTPTS)/{sp},scale={w}:{h},"
          f"tpad=stop_mode=clone:stop_duration={dur - clip + 0.1:.2f}[ph];"
          f"color=c=black:s=1920x1080:r={FPS}:d={dur:.2f}[base];"
          f"[base][ph]overlay={x}:{y}:shortest=1[v1];[v1][1:v]overlay=0:0[v2];[v2][2:v]overlay=0:0,"
          f"fade=t=in:st=0:d=0.3,fade=t=out:st={dur - 0.3:.2f}:d=0.3,format=yuv420p[v]")
    run(["ffmpeg", "-y", "-i", scene_video(s["scene"]), "-loop", "1", "-i", f"{WORK}/frame.png", "-loop", "1", "-i",
         f"{OUT}/art/cap-{kind}-{i}.png", "-filter_complex", fc, "-map", "[v]", "-t", f"{dur:.2f}", "-r", str(FPS),
         "-c:v", "libx264", "-crf", "18", out])
    return out, dur


def stamp(t, srt=False):
    m, s = divmod(t, 60)
    if srt:
        return f"00:{int(m):02d}:{int(s):02d},{int((s % 1) * 1000):03d}"
    return f"{int(m)}:{int(s):02d}"


def bn(s):
    return "".join("০১২৩৪৫৬৭৮৯"[int(c)] if c.isdigit() else c for c in s)


def build(kind):
    parts, t, rows = [], 0.0, []
    for i, s in enumerate(TL[kind]):
        path, dur = shot(kind, i, s)
        parts.append(path)
        rows.append((t, t + dur, s))
        t += dur
    open(f"{WORK}/{kind}.txt", "w").write("".join(f"file '{os.path.abspath(p)}'\n" for p in parts))
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", f"{WORK}/{kind}.txt", "-f", "lavfi", "-i",
         "anullsrc=channel_layout=stereo:sample_rate=48000", "-shortest", "-c:v", "libx264", "-crf", "20",
         "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
         f"{OUT}/kistify-{kind}.mp4"])
    with open(f"{OUT}/kistify-{kind}.srt", "w", encoding="utf-8") as f:
        for n, (a, b, s) in enumerate(rows, 1):
            f.write(f"{n}\n{stamp(a, True)} --> {stamp(b, True)}\n{s['vo']}\n\n")
    print(kind, f"{t:.1f}s,", len(parts), "shots")
    return rows, t


frame_png()
videos = {k: build(k) for k in ("promo", "tutorial")}

names = {"promo": "ছোট promo ভিডিও", "tutorial": "পুরো টিউটোরিয়াল"}
with open(f"{OUT}/kistify-voiceover-script.md", "w", encoding="utf-8") as f:
    f.write("# Kistify ভিডিওর বাংলা ভয়েসওভার স্ক্রিপ্ট\n\n")
    f.write("প্রতিটা লাইন ভিডিওর পাশে লেখা সময়ে শুরু করুন। সময়গুলো স্বাভাবিক গতিতে পড়ার হিসাবে রাখা; একটু আগে শেষ হলে সমস্যা নেই, পরের লাইন তার সময়েই শুরু করুন।\n\n")
    f.write("**রেকর্ডিংয়ের টিপস:** শান্ত ঘরে, মোবাইল মুখ থেকে এক হাত দূরে রেখে রেকর্ড করুন। হাসিমুখে, আলাপের মতো করে বলুন। পুরোটা একবারে না বলে লাইন ধরে ধরে রেকর্ড করলে ভুল ঠিক করা সহজ। শেষে CapCut বা InShot-এ ভিডিওর সাথে কণ্ঠ মিলিয়ে নিন।\n\n")
    for kind in ("promo", "tutorial"):
        rows, total = videos[kind]
        f.write(f"## {names[kind]} (`kistify-{kind}.mp4`, মোট {bn(stamp(total))} মিনিট)\n\n")
        for a, b, s in rows:
            f.write(f"**{bn(stamp(a))} – {bn(stamp(b))}** · পর্দায়: *{s['cap']}*\n\n> {s['vo']}\n\n")
print("done")

#!/usr/bin/env python3
"""SnapEdit launch demo, step 2: the camera pass.

Reads a capture (frames/*.jpg + timeline.json from capture.js) and renders a polished screen-recording
video: the app sits in a rounded window on cream, and a spring-smoothed camera zooms into whatever each
marker points at, with a slow push-in, a drawn cursor with click ripples, and labels.

Usage: python3 compose.py <captureDir> <land|vert> <out.mp4>
Needs: Pillow, numpy, ffmpeg, Inter fonts.
"""
import json, math, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

CAP, MODE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
tl = json.load(open(os.path.join(CAP, 'timeline.json')))
FR, MK, FPS, SW, SH, DSF = tl['frames'], tl['markers'], tl['fps'], tl['width'], tl['height'], tl['dsf']

CREAM, INK, MUTED, RUST = (246, 242, 234), (10, 10, 10), (138, 132, 122), (180, 83, 42)
FONT_DIR = '/usr/share/fonts/opentype/inter/'
def font(name, size): return ImageFont.truetype(FONT_DIR + name, size)

if MODE == 'land':
    OW, OH = 1920, 1080
    INSET = (110, 34, 1700, 956)            # x, y, w, h  (16:9 window)
else:
    OW, OH = 1080, 1920
    INSET = (40, 440, 1000, 1250)           # 4:5 window under a big headline
IX, IY, IW, IH = INSET
ASPECT = IW / IH
MIN_CW = SW / (2.4 if MODE == 'land' else 3.6)   # tightest zoom (crop width in CSS px)

# ---------------------------------------------------------------- camera targets per marker
def r_union(a, b):
    x0, y0 = min(a['x'], b['x']), min(a['y'], b['y'])
    x1, y1 = max(a['x'] + a['w'], b['x'] + b['w']), max(a['y'] + a['h'], b['y'] + b['h'])
    return {'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0}
FULL = {'x': 0, 'y': 0, 'w': SW, 'h': SH}
TOAST = {'x': SW / 2 - 300, 'y': SH - 90, 'w': 600, 'h': 70}

def target_for(m):
    r, n = m['rect'], m['name']
    pad = 1.18
    V = MODE == 'vert'
    if n in ('wide', 'outro', 'loaded') or not r:
        # vertical can't show the whole dashboard legibly: frame the preview and timeline instead
        return ({'x': 330, 'y': 60, 'w': 900, 'h': 1000}, 1.0) if V else (FULL, 1.0)
    if n == 'captionsDone': r = {'x': r['x'], 'y': r['y'] - 120, 'w': r['w'] * (0.4 if V else 0.62), 'h': r['h'] + 120}
    if n in ('silenceFound', 'silenceDone'): r = {'x': r['x'], 'y': r['y'] - 60, 'w': r['w'] * (0.45 if V else 1), 'h': r['h'] + 60}
    if n in ('claudeWorking', 'claudeDone') and not V: r = r_union(r, TOAST)
    if n in ('captionsBtn', 'silenceBtn', 'export', 'send'): pad = 2.6
    if n in ('welcome', 'captionsDialog', 'silenceDialog', 'claudeDialog', 'exportDialog'): pad = 1.25
    if n == 'play': pad = 1.08
    return r, pad

def crop_for(r, pad):
    cw = max(r['w'] * pad, r['h'] * pad * ASPECT)
    cw = min(max(cw, MIN_CW), SW)
    cx, cy = r['x'] + r['w'] / 2, r['y'] + r['h'] / 2
    return cx, cy, cw

marks = sorted(MK, key=lambda m: m['frame'])
targets = []
for m in marks:
    r, pad = target_for(m)
    targets.append((m['frame'], crop_for(r, pad), m.get('label') or ''))

def target_at(f):
    cur = targets[0]
    for t in targets:
        if t[0] <= f: cur = t
    return cur

# critically damped spring in (cx, cy, log cw): smooth ease-in and ease-out on every move
K = 0.022; C = 2 * math.sqrt(K) * 1.0
cam = list(targets[0][1][:2]) + [math.log(targets[0][1][2])]
vel = [0.0, 0.0, 0.0]
def step_camera(f):
    start, (tx, ty, tw), _ = target_at(f)
    since = f - start
    push = 1 - 0.045 * min(1.0, max(0, since - 25) / 150)    # slow push-in once the move settles
    goal = [tx, ty, math.log(tw * push)]
    for i in range(3):
        vel[i] += K * (goal[i] - cam[i]) - C * vel[i]
        cam[i] += vel[i]
    cw = math.exp(cam[2]); ch = cw / ASPECT
    cx, cy = cam[0], cam[1]
    cx = min(max(cx, cw / 2), SW - cw / 2) if cw <= SW else SW / 2
    cy = min(max(cy, ch / 2), SH - ch / 2) if ch <= SH else SH / 2
    return cx - cw / 2, cy - ch / 2, cw, ch

# ---------------------------------------------------------------- static layers
def rounded_mask(w, h, r):
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255); return m
RADIUS = 22 if MODE == 'land' else 28
MASK = rounded_mask(IW, IH, RADIUS)

bg = Image.new('RGB', (OW, OH), CREAM)
glow = Image.new('L', (OW, OH), 0)
ImageDraw.Draw(glow).ellipse((OW * 0.45, -OH * 0.4, OW * 1.4, OH * 0.6), fill=150)
bg = Image.composite(Image.new('RGB', (OW, OH), (255, 253, 248)), bg, glow.filter(ImageFilter.GaussianBlur(160)))
shadow = Image.new('L', (OW, OH), 0)
ImageDraw.Draw(shadow).rounded_rectangle((IX + 6, IY + 22, IX + IW - 6, IY + IH + 22), RADIUS, fill=70)
bg.paste((70, 55, 30), (0, 0), shadow.filter(ImageFilter.GaussianBlur(28)))
bg_rgba = bg.convert('RGBA')

if MODE == 'vert':  # brand line at the bottom of the vertical frame
    logo = Image.open(os.path.join(os.path.dirname(__file__), '../../public/icons/logo-512.png')).convert('RGBA').resize((64, 64), Image.LANCZOS)
    lm = rounded_mask(64, 64, 15)
    d = ImageDraw.Draw(bg_rgba); f = font('Inter-ExtraBold.otf', 40)
    tw = d.textlength('SnapEdit', font=f); x0 = int((OW - (64 + 16 + tw)) / 2); y0 = IY + IH + 95
    bg_rgba.paste(logo, (x0, y0), lm); d.text((x0 + 80, y0 + 32), 'SnapEdit', font=f, fill=INK, anchor='lm')
    d.text((OW / 2, y0 + 118), 'hizzypm.github.io/snapedit', font=font('Inter-Medium.otf', 30), fill=MUTED, anchor='mm')

# ---------------------------------------------------------------- labels
label_cache = {}
def label_img(text):
    if text in label_cache: return label_cache[text]
    if MODE == 'land':
        f = font('Inter-SemiBold.otf', 30)
        tw = int(ImageDraw.Draw(bg).textlength(text, font=f)); w, h = tw + 56, 56
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, w - 1, h - 1), h // 2, fill=INK + (255,))
        d.text((w / 2, h / 2 + 1), text, font=f, fill=CREAM + (255,), anchor='mm')
    else:
        f = font('Inter-Black.otf', 76); maxw = OW - 120
        words, lines, cur = text.split(), [], ''
        dd = ImageDraw.Draw(bg)
        for wd in words:
            t = (cur + ' ' + wd).strip()
            if dd.textlength(t, font=f) > maxw and cur: lines.append(cur); cur = wd
            else: cur = t
        lines.append(cur)
        lh = 88; w, h = OW, lh * len(lines) + 10
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        for i, ln in enumerate(lines): d.text((w / 2, lh / 2 + i * lh), ln, font=f, fill=INK + (255,), anchor='mm')
    label_cache[text] = im
    return im

def label_at(f):
    """Current label, the frame it appeared, and the next change (for fading out)."""
    cur, start, nxt = '', 0, None
    for fr, _, lab in targets:
        if fr <= f:
            if lab != cur: cur, start = lab, fr
        elif lab != cur and nxt is None: nxt = fr
    return cur, start, nxt

# ---------------------------------------------------------------- cursor
cursor_cache = {}
def cursor_img(size):
    size = max(14, int(size))
    if size in cursor_cache: return cursor_cache[size]
    s = size * 4
    im = Image.new('RGBA', (int(s * 1.1), int(s * 1.35)), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    pts = [(0, 0), (0, s), (s * 0.28, s * 0.74), (s * 0.5, s * 1.12), (s * 0.64, s * 1.05), (s * 0.44, s * 0.68), (s * 0.8, s * 0.68)]
    pts = [(x + s * 0.08, y + s * 0.06) for x, y in pts]
    d.polygon(pts, fill=INK + (255,), outline=(255, 255, 255, 255), width=int(s * 0.07))
    im = im.resize((im.width // 4, im.height // 4), Image.LANCZOS)
    cursor_cache[size] = im
    return im

# ---------------------------------------------------------------- render loop
ff = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OW}x{OH}', '-r', str(FPS),
                       '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT],
                      stdin=subprocess.PIPE)
src_cache = {'name': None, 'img': None}
ripples = []
clicks = []
for f, fr in enumerate(FR):
    x0, y0, cw, ch = step_camera(f)
    if src_cache['name'] != fr['img']:
        src_cache['name'] = fr['img']; src_cache['img'] = Image.open(os.path.join(CAP, 'frames', fr['img'])).convert('RGB')
    src = src_cache['img']
    s = IW / cw                                   # output px per CSS px
    win = Image.new('RGB', (IW, IH), CREAM)
    # visible part of the screen
    vx0, vy0, vx1, vy1 = max(0, x0), max(0, y0), min(SW, x0 + cw), min(SH, y0 + ch)
    if vx1 > vx0 and vy1 > vy0:
        part = src.crop((int(vx0 * DSF), int(vy0 * DSF), int(math.ceil(vx1 * DSF)), int(math.ceil(vy1 * DSF))))
        pw, ph = max(1, round((vx1 - vx0) * s)), max(1, round((vy1 - vy0) * s))
        part = part.resize((pw, ph), Image.BICUBIC if s * 1.0 / DSF < 1 else Image.LANCZOS)
        win.paste(part, (round((vx0 - x0) * s), round((vy0 - y0) * s)))
    frame = bg_rgba.copy()
    frame.paste(win, (IX, IY), MASK)

    # cursor + click ripples
    px, py = IX + (fr['x'] - x0) * s, IY + (fr['y'] - y0) * s
    if fr.get('click'): ripples.append(f); clicks.append(f)
    over = Image.new('RGBA', (OW, OH), (0, 0, 0, 0)); od = ImageDraw.Draw(over)
    for r0 in ripples:
        k = (f - r0) / 14
        if 0 <= k <= 1:
            rad = (10 + 34 * k) * (s ** 0.6) * 1.2
            od.ellipse((px - rad, py - rad, px + rad, py + rad), outline=RUST + (int(200 * (1 - k)),), width=max(2, int(4 * (1 - k) + 2)))
    if IX < px < IX + IW and IY < py < IY + IH:
        press = 0.85 if fr.get('down') else 1.0
        cur_im = cursor_img(22 * (s ** 0.55) * press)
        over.alpha_composite(cur_im, (int(px - cur_im.width * 0.08), int(py - cur_im.height * 0.05)))
    # clip overlays to the window so the cursor never spills onto the background
    clip = Image.new('L', (OW, OH), 0); clip.paste(MASK, (IX, IY))
    over.putalpha(Image.composite(over.getchannel('A'), Image.new('L', (OW, OH), 0), clip))
    frame.alpha_composite(over)

    # label
    text, start, nxt = label_at(f)
    if text:
        a = min(1.0, (f - start) / 10)
        if nxt is not None: a = min(a, max(0.0, (nxt - f) / 8))
        a = a * a * (3 - 2 * a)
        if a > 0.01:
            im = label_img(text)
            lay = im.copy(); lay.putalpha(lay.getchannel('A').point(lambda v: int(v * a)))
            if MODE == 'land': pos = (int((OW - im.width) / 2), int(IY + IH + (OH - IY - IH - im.height) / 2 + (1 - a) * 12))
            else: pos = (0, int((IY - im.height) / 2 + 10 + (1 - a) * 18))
            frame.alpha_composite(lay, pos)
    ff.stdin.write(frame.convert('RGB').tobytes())
    if f % 150 == 0: print(f'  {MODE} {f}/{len(FR)}', flush=True)
ff.stdin.close(); ff.wait()
json.dump({'clicks': clicks, 'frames': len(FR), 'fps': FPS}, open(OUT + '.json', 'w'))
print('done', OUT)

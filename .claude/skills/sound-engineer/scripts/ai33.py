#!/usr/bin/env python3
"""Ai33pro (OpenSpeaker) client: music (Suno), sound effects (ElevenLabs SFX v3) and voiceover (TTS v3).

The key is injected by the session's network proxy for api.ai33.pro (header xi-api-key), so no key
lives in code or env. Outside that setup, export AI33_API_KEY.

  python3 ai33.py credits
  python3 ai33.py fetch  <task_id> out.mp3   # re-download a finished job, no new charge
  python3 ai33.py music  out.mp3 --prompt "energetic electro-pop drop, 124 bpm, punchy drums, no vocals" [--instrumental]
  python3 ai33.py music  out.mp3 --tags "phonk, hard 808, cowbell, 130 bpm" --title "Intro" [--lyrics "..."]
  python3 ai33.py sfx    out.mp3 --text "fast airy whoosh, clean, no reverb" [--seconds 1.2]
  python3 ai33.py sfxkit <dir>            # the house SFX kit (whoosh, impact, riser, click, pop, type, shimmer...)
  python3 ai33.py voices [--search alex]
  python3 ai33.py tts    out.mp3 --voice elevenlabs_<id> --text "..." [--speed 1.0] [--srt]

Costs (from the docs): SFX 60 credits/second (auto length 300); music ~3600 per song (2 takes);
check `credits` first. Music returns 2 takes: out.mp3 and out_b.mp3.
"""
import argparse, json, os, sys, time, urllib.request, urllib.error

BASE = os.environ.get('AI33_BASE', 'https://api.ai33.pro')
KEY = os.environ.get('AI33_API_KEY', 'proxy-injected')   # proxy overwrites the header

def req(method, path, body=None, form=None):
    url = path if path.startswith('http') else BASE + path
    headers = {'xi-api-key': KEY}
    data = None
    if form is not None:
        boundary = '----snapedit' + str(int(time.time() * 1000))
        parts = []
        for k, v in form.items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n')
        data = (''.join(parts) + f'--{boundary}--\r\n').encode()
        headers['Content-Type'] = f'multipart/form-data; boundary={boundary}'
    elif body is not None:
        data = json.dumps(body).encode(); headers['Content-Type'] = 'application/json'
    for attempt in range(8):
        r = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(r, timeout=120) as resp:
                return json.loads(resp.read() or b'{}')
        except urllib.error.HTTPError as e:
            body = e.read()[:400].decode(errors='replace')
            # 429 = rate limit (honour Retry-After), 503 server_busy = temporary: back off and retry
            if e.code in (429, 503) and attempt < 7:
                wait = float(e.headers.get('Retry-After') or 0) or min(30, 2 ** attempt) + (attempt * .37) % 1
                sys.stderr.write(f'\n  {e.code} busy, retrying in {wait:.0f}s\n'); time.sleep(wait); continue
            raise SystemExit(f'{method} {path} → HTTP {e.code}: {body}')

def poll(task_id, timeout=600, every=4):
    t0 = time.time()
    while time.time() - t0 < timeout:
        j = req('GET', f'/v1/task/{task_id}')
        j = j.get('data', j)
        st = str(j.get('status', '')).lower()
        if st == 'done': return j
        if st == 'error': raise SystemExit(f"task {task_id} failed: {j.get('error_message')}")
        sys.stderr.write(f"\r  {task_id[:8]} {st or '…'} {j.get('progress', '')}%   "); sys.stderr.flush()
        time.sleep(every)
    raise SystemExit(f'task {task_id} timed out')

def download(url, out):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'snapedit'}), timeout=300) as r, open(out, 'wb') as f:
        f.write(r.read())
    return out

def started(j):
    if not j.get('success', True) or not j.get('task_id'): raise SystemExit(f'not started: {j}')
    sys.stderr.write(f"  task {j['task_id']} (credits left {j.get('ec_remain_credits', '?')})\n")
    return j['task_id']

def music(out, prompt=None, tags=None, title='', lyrics='', instrumental=True, gender=None):
    if tags or lyrics:
        body = {'create_mode': 'custom', 'title': title, 'tags': tags or '', 'lyrics': lyrics or ('[Instrumental]' if instrumental else '')}
        if gender: body['vocal_gender'] = gender
    else:
        body = {'create_mode': 'simple', 'gpt_description_prompt': prompt, 'make_instrumental': instrumental}
    j = poll(started(req('POST', '/v1s/task/music-generation', body)), timeout=900)
    m = j.get('metadata', {})
    urls = m.get('all_audio_urls') or [m.get('audio_url')]
    outs = []
    for i, u in enumerate([u for u in urls if u]):
        p = out if i == 0 else out.rsplit('.', 1)[0] + f'_{chr(97 + i)}.' + out.rsplit('.', 1)[1]
        outs.append(download(u, p))
    clips = (m.get('suno_result') or {}).get('clips', [])
    json.dump({'title': m.get('title'), 'tags': [c.get('tags') for c in clips], 'durations': [c.get('duration') for c in clips], 'files': outs},
              open(out.rsplit('.', 1)[0] + '.json', 'w'), indent=1)
    return outs

def sfx(out, text, seconds=None, influence=0.45, loop=False):
    body = {'text': text, 'prompt_influence': influence, 'loop': loop, 'model_id': 'eleven_text_to_sound_v3'}
    if seconds: body['duration_seconds'] = round(max(.5, min(22, seconds)), 1)
    j = poll(started(req('POST', '/v1/task/sound-effect', body)))
    m = j.get('metadata', {})
    return download(m.get('audio_url') or j.get('output_uri'), out)

def tts(out, voice, text, speed=1.0, srt=False):
    form = {'text': text, 'voice_id': voice, 'speed': str(speed), 'with_transcript': str(bool(srt)).lower()}
    j = poll(started(req('POST', '/v3/text-to-speech', form=form)))
    m = j.get('metadata', {})
    download(m.get('audio_url') or j.get('output_uri'), out)
    if srt and m.get('srt_url'): download(m['srt_url'], out.rsplit('.', 1)[0] + '.srt')
    return out

# The house kit: names match the film cue types (M.cue) so spot.py finds them as <type>_<n>.mp3.
KIT = {
    'whoosh':  ('clean fast airy whoosh, modern motion graphics transition, no reverb tail', 1.0),
    'swoosh':  ('short bright swoosh, quick UI slide, crisp', .6),
    'riser':   ('tension riser building to a cut, white noise and synth rising, ends abruptly', 2.0),
    'impact':  ('deep cinematic impact hit with sub boom, tight, modern trailer', 1.5),
    'boom':    ('huge low sub boom, cinematic, long tail', 2.5),
    'click':   ('crisp UI button click, soft, high quality, single click', .5),
    'pop':     ('soft bubbly UI pop, playful, single', .5),
    'tick':    ('tiny clean tick, UI, single', .5),
    'type':    ('single soft mechanical keyboard keystroke, close mic', .5),
    'glitch':  ('short digital glitch stutter, data corruption, crisp', .6),
    'shimmer': ('magical sparkle shimmer, bright chimes, airy', 1.5),
    'drop':    ('sub bass drop, pitch falling, punchy', 1.0),
    'logo':    ('logo reveal sting: impact with bright shimmer tail, premium tech brand', 2.5),
    # glass / soft-UI palette (style H): water and glass, never harsh
    'droplet': ('single clean water droplet bloop, rising pitch bubble, glassy UI appear sound, close, no reverb', .5),
    'swell':   ('soft airy tonal swell rising, glassy bubble bloom, gentle, short tail', 1.2),
    'chime':   ('single soft glass chime, bright clean bell tap, calm premium UI confirmation', 1.0),
    'thud':    ('soft low muffled UI thump, felt-like tap, warm, short, no boom', .5),
    'sparkle': ('tiny crystal glass tap with a sparkle, delicate, short', .6),
}

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    sp.add_parser('credits')
    f = sp.add_parser('fetch', help='download a finished task again (no new charge)'); f.add_argument('task_id'); f.add_argument('out')
    m = sp.add_parser('music'); m.add_argument('out'); m.add_argument('--prompt'); m.add_argument('--tags'); m.add_argument('--title', default='')
    m.add_argument('--lyrics', default=''); m.add_argument('--vocals', action='store_true'); m.add_argument('--gender', choices=['f', 'm'])
    s = sp.add_parser('sfx'); s.add_argument('out'); s.add_argument('--text', required=True); s.add_argument('--seconds', type=float)
    k = sp.add_parser('sfxkit'); k.add_argument('dir'); k.add_argument('--only', default=''); k.add_argument('--takes', type=int, default=3)
    v = sp.add_parser('voices'); v.add_argument('--search', default=''); v.add_argument('--provider', default='elevenlabs')
    v.add_argument('--language', default=''); v.add_argument('--gender', default='')
    t = sp.add_parser('tts'); t.add_argument('out'); t.add_argument('--voice', required=True); t.add_argument('--text', required=True)
    t.add_argument('--speed', type=float, default=1.0); t.add_argument('--srt', action='store_true')
    a = ap.parse_args()
    if a.cmd == 'credits': print(req('GET', '/v1/credits'))
    elif a.cmd == 'fetch':
        j = poll(a.task_id); m = j.get('metadata', {})
        urls = m.get('all_audio_urls') or [m.get('audio_url') or j.get('output_uri')]
        for i, u in enumerate([u for u in urls if u]):
            print(download(u, a.out if i == 0 else a.out.rsplit('.', 1)[0] + f'_{chr(97 + i)}.' + a.out.rsplit('.', 1)[1]))
    elif a.cmd == 'music': print(music(a.out, a.prompt, a.tags, a.title, a.lyrics, not a.vocals, a.gender))
    elif a.cmd == 'sfx': print(sfx(a.out, a.text, a.seconds))
    elif a.cmd == 'sfxkit':
        os.makedirs(a.dir, exist_ok=True)
        names = [n for n in KIT if not a.only or n in a.only.split(',')]
        for n in names:
            for i in range(a.takes):
                p = os.path.join(a.dir, f'{n}_{i}.mp3')
                if os.path.exists(p): continue
                print(sfx(p, KIT[n][0], KIT[n][1]))
    elif a.cmd == 'voices':
        from urllib.parse import urlencode
        q = {k: v for k, v in {'provider': a.provider, 'search': a.search, 'language': a.language, 'gender': a.gender, 'limit': 50}.items() if v}
        j = req('GET', '/v3/voices?' + urlencode(q))
        for x in j.get('data') or []:
            print(f"{x.get('voice_id')}  {x.get('name')}  {json.dumps({k: x[k] for k in ('gender', 'age', 'accent', 'language', 'description') if x.get(k)})[:160]}")
    elif a.cmd == 'tts': print(tts(a.out, a.voice, a.text, a.speed, a.srt))

if __name__ == '__main__':
    main()

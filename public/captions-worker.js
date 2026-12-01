// SnapEdit auto-captions: runs Whisper speech-to-text inside the browser (no server, no API key).
// The model downloads once from Hugging Face and is cached by the browser.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

env.allowLocalModels = false;

let asr = null, loadedModel = null;

async function load(model) {
  const progress_callback = p => {
    if (p.status === 'progress' && p.total) {
      self.postMessage({ type: 'progress', stage: 'download', file: p.file, loaded: p.loaded, total: p.total });
    }
  };
  if (self.navigator && self.navigator.gpu) {
    try { return await pipeline('automatic-speech-recognition', model, { device: 'webgpu', progress_callback }); }
    catch (e) { /* fall back to WebAssembly */ }
  }
  return pipeline('automatic-speech-recognition', model, { progress_callback });
}

function toWords(chunks, wordLevel) {
  const words = [];
  for (const c of chunks || []) {
    const [s, e0] = c.timestamp || [];
    if (s == null) continue;
    const e = e0 == null ? s + 0.5 : e0;
    if (wordLevel) {
      words.push({ w: c.text.trim(), s, e });
    } else {
      // Segment-level fallback: spread the segment's words over its time span by length.
      const parts = c.text.trim().split(/\s+/).filter(Boolean);
      const total = parts.reduce((n, p) => n + p.length + 1, 0) || 1;
      let t = s;
      for (const p of parts) { const d = (e - s) * (p.length + 1) / total; words.push({ w: p, s: t, e: t + d }); t += d; }
    }
  }
  // Drop empty tokens and sound tags like [Music] or (applause).
  return words.filter(w => w.w && !/^[\[(].*[\])]$/.test(w.w));
}

self.onmessage = async e => {
  const { audio, model, language } = e.data;
  try {
    if (!asr || loadedModel !== model) {
      self.postMessage({ type: 'status', text: 'Loading speech model…' });
      asr = await load(model); loadedModel = model;
    }
    self.postMessage({ type: 'status', text: 'Listening to your video…' });
    const opts = { chunk_length_s: 30, stride_length_s: 5 };
    if (!model.endsWith('.en')) { opts.task = 'transcribe'; if (language) opts.language = language; }
    let words;
    try {
      const out = await asr(audio, { ...opts, return_timestamps: 'word' });
      words = toWords(out.chunks, true);
    } catch (err) {
      const out = await asr(audio, { ...opts, return_timestamps: true });
      words = toWords(out.chunks, false);
    }
    self.postMessage({ type: 'done', words });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};

// Pairing and timer cues must outlive the originating page. The offscreen
// document has chrome.runtime only, so the worker sends the room settings.
const samples = new Map();
function preloadSound(url) {
  if (samples.has(url)) return samples.get(url);
  const ctx = LichessFlipSound.getContext(null);
  LichessReverb.input(ctx);
  const job = fetch(url).then(response => response.arrayBuffer()).then(bytes => ctx.decodeAudioData(bytes));
  if (samples.size >= 8) samples.delete(samples.keys().next().value);
  samples.set(url, job);
  job.catch(() => { if (samples.get(url) === job) samples.delete(url); });
  return job;
}

async function playSound(message) {
  const patch = message.patch && LichessFlipSound.normalize(message.patch);
  const buffer = patch ? undefined : await preloadSound(message.url);
  const voice = LichessFlipSound.play(patch, performance.now(), patch?.duration, false, null,
    { channel: "genericnotify", volume: message.volume, background: true, buffer });
  if (!patch) await voice?.finished;
  return !!voice;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "lfs-offscreen-play" && message?.type !== "lfs-offscreen-preload") return;
  LichessReverb.configure(message.soundReverb);
  const job = message.type === "lfs-offscreen-preload" ? preloadSound(message.url) : playSound(message);
  void job.then(result => sendResponse({ ok: !!result }), () => sendResponse({ ok: false }));
  return true;
});

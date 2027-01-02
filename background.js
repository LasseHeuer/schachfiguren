importScripts("colors.js", "settings.js");

function liveRoundFieldStyle(settings) {
  const { boardFieldShape, boardRoundPercent, boardBevelPercent } = settings;
  const rounded = boardFieldShape === "round";
  const corner = (rounded ? boardRoundPercent : boardBevelPercent) / 2;
  const boards = "body[data-board] .is2d .cg-wrap cg-board";
  const outline = settings.squareOutline ? `
    ${boards}::after {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image: linear-gradient(to right, var(--board-gap) 1px, transparent 1px),
        linear-gradient(to bottom, var(--board-gap) 1px, transparent 1px);
      background-size: 12.5% 12.5%;
    }
  ` : "";
  const gaps = `
    html.light { --board-gap: ${settings.boardGapLight}; }
    html:not(.light) { --board-gap: ${settings.boardGapDark}; }
  `;
  if (!settings.boardBevelEnabled || !corner) return gaps + outline;
  const points = size => {
    const far = 100 - size;
    return [[size, 0], [far, 0], [100, size], [100, far],
      [far, 100], [size, 100], [0, far], [0, size]];
  };
  const shape = rounded
    ? `<rect width="100" height="100" rx="${corner}" fill="white"/>`
    : `<polygon points="${points(corner).map(point => point.join(",")).join(" ")}" fill="white"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${shape}</svg>`;
  const clip = size => rounded ? `inset(0 round ${size}%)`
    : `polygon(${points(size).map(([x, y]) => x + "% " + y + "%").join(", ")})`;
  return gaps + outline + `
    ${boards} { background-color: var(--board-gap) !important; }
    ${boards}::before, ${boards}::after {
      mask: url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 12.5% 12.5% repeat;
    }
    ${boards}, #promotion-choice { clip-path: ${clip(corner / 8)}; }
    ${boards} > square, #promotion-choice square { clip-path: ${clip(corner)}; }
  `;
}

async function applyLiveRoundStyle(sender) {
  const { defaults, normalize, getPieceAsset } = globalThis.LichessSettings;
  const settings = normalize(await chrome.storage.local.get(Object.keys(defaults)));
  if (!settings.enabled) return;
  // Only accept CSS color values without declaration or URL syntax.
  for (const [key, fallback] of Object.entries(defaults)) {
    if (typeof fallback !== "string" || !globalThis.LichessColors.parse(fallback)) continue;
    const color = settings[key];
    if (typeof color !== "string" || !/^[#(),.%+\/\-\w\s]+$/.test(color) ||
      !globalThis.LichessColors.parse(color)) settings[key] = fallback;
  }
  if (settings.monochromeBoard) {
    settings.boardDarkLight = settings.boardLightLight;
    settings.boardDarkDark = settings.boardLightDark;
  }
  const template = await fetch(chrome.runtime.getURL("live-round.css.template")).then(response => response.text());
  const css = template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key === "fieldShape") return liveRoundFieldStyle(settings);
    if (key === "lastMoveBackground") return settings.markLastMove ? "var(--last-move-color)" : "none";
    if (/^[wb][kqrbnp]$/.test(key)) return `url("${chrome.runtime.getURL(getPieceAsset(settings, key[0], key[1]))}")`;
    return typeof settings[key] === "boolean" ? Number(settings[key]) : settings[key];
  });
  await chrome.scripting.insertCSS({
    target: { tabId: sender.tab.id, documentIds: [sender.documentId] },
    css
  });
}

let offscreenCreation;

async function ensureOffscreenDocument() {
  if (offscreenCreation) return offscreenCreation;
  if (await chrome.offscreen.hasDocument()) return offscreenCreation;
  if (!offscreenCreation) {
    offscreenCreation = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["AUDIO_PLAYBACK", "WORKERS"],
      justification: "Play pairing sounds and run the local Fairy-Stockfish workers."
    }).finally(() => {
      offscreenCreation = undefined;
    });
  }
  await offscreenCreation;
}

async function preloadSound(url) {
  try {
    const [, { soundReverb = LichessSettings.defaults.soundReverb }] = await Promise.all([ensureOffscreenDocument(), chrome.storage.local.get("soundReverb")]);
    await chrome.runtime.sendMessage({ type: "lfs-offscreen-preload", url, soundReverb });
  } catch (error) {
    console.warn("Lichess-Sound konnte nicht vorgeladen werden", error);
  }
}

async function playSound(url, volume, patch) {
  const [, { soundReverb = LichessSettings.defaults.soundReverb }] = await Promise.all([ensureOffscreenDocument(), chrome.storage.local.get("soundReverb")]);
  return chrome.runtime.sendMessage({ type: "lfs-offscreen-play", url, volume, patch, soundReverb });
}

// Private, tab-scoped storage. Serialize changes so an earlier save cannot
// recreate a game after its final delete, even during a fast board switch.
const previewWrites = new Map();
function previewArchive(tabId, message) {
  const key = "previewSnapshots:" + tabId;
  const run = async () => {
    if (message.action === "close") return chrome.storage.session.remove(key);
    const rows = (await chrome.storage.session.get(key))[key] ?? [];
    if (message.action === "get") return rows;
    const games = new Map(rows);
    if (message.action === "end") {
      if (!games.delete(message.game)) return true;
    } else if (message.action === "put") {
      const positions = new Map(games.get(message.game));
      if (message.value) positions.set(message.position, message.value);
      else positions.delete(message.position);
      if (positions.size) games.set(message.game, [...positions]);
      else games.delete(message.game);
    } else return;
    if (games.size) await chrome.storage.session.set({ [key]: [...games] });
    else await chrome.storage.session.remove(key);
    return true;
  };
  const task = (previewWrites.get(tabId) ?? Promise.resolve()).then(run, run);
  previewWrites.set(tabId, task);
  const release = () => { if (previewWrites.get(tabId) === task) previewWrites.delete(tabId); };
  task.then(release, release);
  return task;
}

chrome.tabs.onRemoved.addListener(tabId => {
  void previewArchive(tabId, { action: "close" }).catch(console.warn);
  void chrome.storage.session.remove(`botAnalysis:${tabId}`);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "lfs-preview-archive" && _sender.tab && _sender.frameId === 0 && _sender.origin === "https://lichess.org") {
    void previewArchive(_sender.tab.id, message).then(sendResponse, error => {
      console.warn("Snapshot-Speicher nicht verfügbar", error);
      sendResponse(null);
    });
    return true;
  }
  if (message?.type === "deployment-search" && _sender.url?.startsWith(chrome.runtime.getURL("deployment-game.html"))) {
    ensureOffscreenDocument().then(() => chrome.runtime.sendMessage({ ...message, type: "deployment-host" }))
      .then(sendResponse, error => sendResponse({ error: error.message }));
    return true;
  }
  if (["lfs-bot-analysis-save", "lfs-bot-analysis-load"].includes(message?.type)) {
    if (!_sender.tab || _sender.frameId !== 0 || _sender.origin !== "https://lichess.org") return;
    const key = `botAnalysis:${_sender.tab.id}`;
    const session = message.session;
    const id = crypto.randomUUID();
    const operation = message.type === "lfs-bot-analysis-save"
      ? typeof session?.pgn === "string" && session.pgn.length <= 250000 &&
        ["white", "black"].includes(session.color)
        ? chrome.storage.session.set({
            [key]: { pgn: session.pgn, color: session.color, endReason: session.endReason, names: session.names, id },
          }).then(() => ({ id }))
        : Promise.resolve(null)
      : chrome.storage.session.get(key).then(data => data[key]?.id === message.id ? data[key] : null);
    void operation.then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (message?.type === "lfs-live-round-style") {
    if (!_sender.tab || !_sender.documentId || _sender.frameId !== 0 ||
      !/^https:\/\/lichess\.org\//.test(_sender.url ?? "")) return;
    void applyLiveRoundStyle(_sender).then(() => sendResponse({ ok: true }), error => {
      console.warn("Partiedesign konnte nicht geladen werden", error);
      sendResponse({ ok: false });
    });
    return true;
  }
  if (message?.type === "lfs-audio-preload") {
    void preloadSound(message.url).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type !== "lfs-audio-play") return;
  void playSound(message.url, message.volume, message.patch).then(sendResponse, error => {
    console.warn("Lichess-Sound konnte nicht fortgesetzt werden", error);
    sendResponse({ ok: false });
  });
  return true;
});

async function queueSelfPlay(games) {
  if (!games.length) return;
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({ type: "self-play-analysis", games });
}

function resumeSelfPlay() {
  return chrome.storage.local.get("localSelfPlay").then(({ localSelfPlay }) =>
    queueSelfPlay(localSelfPlay?.games?.filter(game => game.nodes.length > 1 || game.finished) ?? []));
}

// A tab may have navigated away before another tab finishes the game.
async function forgetSelfPlaySnapshots(gameId) {
  const tabs = new Set(previewWrites.keys());
  const keys = chrome.storage.session.getKeys ? await chrome.storage.session.getKeys()
    : Object.keys(await chrome.storage.session.get(null));
  for (const key of keys) {
    const match = /^previewSnapshots:(\d+)$/.exec(key);
    if (match) tabs.add(Number(match[1]));
  }
  await Promise.all([...tabs].map(id => previewArchive(id, { action: "end", game: "self:" + gameId })));
}

chrome.storage.onChanged.addListener(({ localSelfPlay }, area) => {
  if (area !== "local" || !localSelfPlay?.newValue?.games) return;
  const previous = localSelfPlay.oldValue?.games;
  const ended = localSelfPlay.newValue.lastResult?.gameId;
  if (ended && !previous?.[ended - 1]?.finished && localSelfPlay.newValue.games[ended - 1]?.finished) {
    void forgetSelfPlaySnapshots(ended).catch(console.warn);
  }
  void queueSelfPlay(localSelfPlay.newValue.games.filter((game, i) => game.lastStep !== previous?.[i]?.lastStep && (game.finished || game.nodes.length > 1)));
});
chrome.runtime.onStartup.addListener(resumeSelfPlay);
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "self-play-backfill" || !sender.url?.startsWith(chrome.runtime.getURL("maia-game.html"))) return;
  resumeSelfPlay().then(() => respond(true), () => respond(false));
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "self-play-records" || sender.url !== chrome.runtime.getURL("self-play-stats.html")) return;
  const ready = message.resume ? resumeSelfPlay() : Promise.resolve();
  ready.then(ensureOffscreenDocument).then(() => chrome.runtime.sendMessage({ type: "self-play-read" }))
    .then(respond, error => respond({ error: error.message }));
  return true;
});

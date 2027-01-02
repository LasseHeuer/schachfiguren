(globalThis.LichessFigurensetsWhenAllowed ?? (start => start()))(() => {
(() => {
  let maiaLayout;
  document.addEventListener("lfs-maia-round-layout", () => {
    if (maiaLayout) return;
    const controller = maiaLayout = new AbortController();
    const page = document.querySelector(".lfs-maia-game-page");
    const styles = Promise.resolve().then(() => window.site?.asset?.loadCssPath?.("round"));
    const preferences = (async () => {
      if (!getComputedStyle(document.body).getPropertyValue("---zoom").trim()) {
        const response = await fetch("/analysis", { signal: controller.signal });
        if (!response.ok) throw new Error(`Lichess board preferences: ${response.status}`);
        const analysis = new DOMParser().parseFromString(await response.text(), "text/html");
        const zoom = analysis.body.style.getPropertyValue("---zoom").trim();
        if (!controller.signal.aborted && /^\d{1,3}$/.test(zoom)) document.body.style.setProperty("---zoom", zoom);
      }
    })();
    // Either result can change the grid. Even on failure, wait for the other
    // resource before measuring the fallback layout.
    void Promise.allSettled([styles, preferences]).then(results => {
      if (controller.signal.aborted) return;
      for (const result of results) {
        if (result.status === "rejected") console.error("Maia board layout:", result.reason);
      }
      page?.removeAttribute("data-lfs-maia-layout-pending");
    });
  });
  document.addEventListener("lfs-maia-round-layout-end", () => {
    maiaLayout?.abort();
    maiaLayout = undefined;
    window.site?.asset?.removeCssPath?.("round");
  });
  const channel = "lfs-move-preview-fen";
  // Only the page world can reach the original controller. Both the
  // availability check and the final move must match this exact board.
  document.addEventListener("lfs-preview-move", event => {
    const board = event.target;
    if (document.documentElement.hasAttribute("data-lfs-disabled") ||
        !board.matches?.("cg-board") || board.closest(".lfs-maia-game-page")) return;
    let request;
    try { request = JSON.parse(event.detail); } catch { return; }
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(request?.uci)) return;
    const { uci, placement, turn, identity, commit } = request;
    const analysis = board.closest(".analyse__board, .study__board") && window.site?.analysis;
    const puzzle = board.closest(".puzzle__board") && window.lichess?.puzzle;
    const ground = analysis?.chessground ?? window.lichess?.chessground?.();
    const state = ground?.state;
    if (!state || state.dom?.elements?.board !== board || state.viewOnly ||
        state.turnColor?.[0] !== turn || ground.getFen?.() !== placement) return;
    if (analysis && identity && identity !== `${analysis.data?.game?.id ?? ""}:${analysis.path ?? ""}:${analysis.node?.ply ?? ""}`) return;
    const from = uci.slice(0, 2), to = uci.slice(2, 4);
    const { color, dests, free } = state.movable;
    if ((color !== "both" && color !== state.turnColor) || (!free && !dests?.get(from)?.includes(to))) return;
    const controller = puzzle || analysis;
    if (!controller?.playUci && !ground.selectSquare) return;
    event.preventDefault();
    if (!commit) return;
    if (controller?.playUci) controller.playUci(uci);
    else {
      ground.selectSquare(null);
      ground.selectSquare(from);
      ground.selectSquare(to);
    }
  });
  let scheduled = false;
  let liveGame;
  let subscribedEvents = null;
  const mayHaveAnalysis = /^\/(?:analysis(?:\/|$)|(?:game\/)?[a-zA-Z0-9]{8}(?:\/|$))/.test(location.pathname);

  function publish(fenOnly = false) {
    if (document.documentElement?.hasAttribute("data-lfs-disabled")) return;
    const analysis = window.site?.analysis;
    const fen = analysis?.node?.fen;
    if (!analysis?.asyncReady || !analysis.chessground || typeof fen !== "string") return;
    const id = analysis.data?.game?.id;
    const finished = !!id && liveGame === id && analysis.ongoing === false;
    liveGame = analysis.ongoing === true ? id : undefined;
    window.postMessage({
      channel, finished,
      fen,
      variant: analysis.data?.game?.variant?.key,
      identity: `${analysis.data?.game?.id ?? ""}:${analysis.path ?? ""}:${analysis.node?.ply ?? ""}`
    }, location.origin);
    if (fenOnly === true) return;
    const game = analysis.data?.game;
    const nodes = analysis.nodeList;
    const mainline = analysis.mainline;
    let clocks = null;
    if (game?.id && game.id !== "synthetic" && !analysis.ongoing && !analysis.study
      && Array.isArray(nodes) && nodes.length && Array.isArray(mainline)
      && mainline.slice(1).some(node => Number.isFinite(node.clock) && node.clock >= 0)
      && nodes.every((node, index) => node === mainline[index])) {
      const initial = Number.isFinite(nodes[0].clock) && nodes[0].clock >= 0 ? nodes[0].clock
        : Number.isFinite(analysis.data?.clock?.initial) && analysis.data.clock.initial >= 0 ? analysis.data.clock.initial * 100 : null;
      clocks = {};
      for (const [color, parity] of [["white", 1], ["black", 0]]) {
        const played = nodes.slice(1).filter(node => node.ply % 2 === parity);
        const remaining = played.length ? played.at(-1).clock : initial;
        const values = mainline.slice(1).filter(node => node.ply % 2 === parity)
          .map(node => node.clock).filter(value => Number.isFinite(value) && value >= 0);
        if (initial !== null) values.push(initial);
        if (Number.isFinite(remaining) && remaining >= 0 && values.length) {
          const maximum = Math.max(...values);
          clocks[color] = maximum > 0 ? Math.min(100, remaining / maximum * 100) : 0;
        }
      }
    }
    window.postMessage({ channel: "lfs-analysis-clocks", clocks }, location.origin);
  }

  function connect() {
    scheduled = false;
    const analysis = window.site?.analysis;
    if (analysis?.asyncReady && analysis.chessground) {
      publish();
      observer.disconnect();
    }
    const events = window.lichess?.events;
    if (events && events !== subscribedEvents && typeof events.on === "function") {
      subscribedEvents = events;
      events.on("analysis.change", () => publish());
      events.on("ply", () => publish());
    }
  }

  function scheduleConnect() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(connect);
  }

  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== "lfs-move-preview-state-request") return;
    if (event.data.fenOnly && window.site?.analysis?.asyncReady && window.site.analysis.chessground) publish(true);
    else connect();
  });

  const observer = new MutationObserver(scheduleConnect);
  if (mayHaveAnalysis) observer.observe(document, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", scheduleConnect, { once: true });
  window.addEventListener("load", scheduleConnect, { once: true });
  scheduleConnect();
})();
});

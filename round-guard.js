(() => {
  const path = location.pathname;
  if (/^\/analysis(?:\/|$)/.test(path)) return;
  const isRoundRoute = /^\/(?:game\/)?\w{8}(?:\w{4}|[wb])?(?:\/(?:white|black))?\/?$/.test(path);

  // Lichess marks its active player page with body.playing.
  // Wait for the body before starting features on a possible game URL.
  const allowed = () => document.body && (
    !document.body.classList.contains("playing") ||
    document.querySelector(".round__app .result-wrap, .round__app .follow-up .new-opponent")
  );

  if (!isRoundRoute || allowed()) return;
  const pending = [];
  globalThis.LichessFigurensetsWhenAllowed = start => pending.push(start);
  let requestedStyle = false;
  const update = () => {
    if (document.body && !allowed() && !requestedStyle && globalThis.chrome?.runtime?.id) {
      requestedStyle = true;
      void chrome.runtime.sendMessage({ type: "lfs-live-round-style" }).catch(console.warn);
    }
    if (!allowed()) return;
    observer.disconnect();
    delete globalThis.LichessFigurensetsWhenAllowed;
    for (const start of pending) {
      try {
        start();
      } catch (error) {
        console.error("Lichess Figurensets konnte eine Funktion nicht starten", error);
      }
    }
  };
  const observer = new MutationObserver(update);
  observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  update();
})();

(() => {
  const renderer = globalThis.LichessCaptureAnimation;
  const select = document.getElementById("capture-style");
  const button = document.querySelector(".capture-sample");
  const ctx = button.querySelector("canvas").getContext("2d");
  for (const [value, name] of Object.entries(globalThis.LichessSettings.captureStyles)) {
    select.add(new Option(name, value));
  }
  let frame = 0, version = 0, settings;
  function cancel() {
    version++;
    cancelAnimationFrame(frame);
    frame = 0;
  }
  async function show(values, change) {
    if (!values) return;
    if (change && !["captureStyle", "pieceSet", "complexPawn", "whitePieceColor", "blackPieceColor",
      "enabled", "disableAnimations", "boardDarkDark", "boardLightDark"].includes(change)) return;
    settings = values;
    cancel();
    const id = version;
    const images = ["wr", "bn"].map(code => renderer.imageFor(code, settings));
    try {
      await Promise.all(images.map(image => image.decode()));
    } catch { return; }
    if (id !== version) return;
    const rook = renderer.sprite("wr", settings), knight = renderer.sprite("bn", settings);
    if (!rook || !knight) return;
    const play = change === "captureStyle" && renderer.enabled(settings);
    let start;
    function paint(now) {
      start ??= now;
      const elapsed = now - start;
      const t = play ? Math.max(0, Math.min(1, elapsed / 650, (1520 - elapsed) / 650)) : 0;
      const distance = 1 - t * t * (3 - 2 * t);
      ctx.setTransform(120, 0, 0, 120, 180, 60);
      ctx.fillStyle = settings.boardLightDark;
      ctx.fillRect(-1.5, -.5, 1, 1);
      ctx.fillStyle = settings.boardDarkDark;
      ctx.fillRect(-.5, -.5, 1, 1);
      renderer.draw(ctx, knight, -distance, 0, rook.radius, settings.captureStyle);
      ctx.drawImage(rook.face, -distance - .5, -.5, 1, 1);
      frame = play && elapsed < 1520 ? requestAnimationFrame(paint) : 0;
    }
    paint(performance.now());
  }
  button.addEventListener("click", () => show(settings, "captureStyle"));
  window.addEventListener("pagehide", cancel);
  globalThis.LichessCapturePreview = { show };
})();

// Used both on the Lichess page and when keyboard focus is inside the Maia frame.
globalThis.LichessSnapshotShortcut = (currentSession, save) => {
  let pressed;
  const cancel = () => { pressed = null; };
  const eligible = event => !event.isComposing && !event.altKey && !event.metaKey && !event.shiftKey &&
    !event.getModifierState?.("AltGraph") && !event.target?.isContentEditable &&
    !event.target?.closest?.('textarea, select, [role=textbox], input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range])');

  // Wait for release so the synthetic Control before AltGr on Windows, Ctrl+C,
  // a Ctrl-click or browser zoom can never create an extra snapshot.
  window.addEventListener("keydown", event => {
    if (event.key !== "Control") return cancel();
    if (event.repeat) return;
    const session = !pressed && eligible(event) && currentSession();
    pressed = session ? { session, code: event.code } : null;
  }, true);
  window.addEventListener("keyup", event => {
    const tap = pressed;
    cancel();
    if (!tap || event.key !== "Control" || event.code !== tap.code || !eligible(event) ||
        tap.session !== currentSession()) return;
    save();
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener("blur", cancel);
  window.addEventListener("pointerdown", cancel, true);
  window.addEventListener("wheel", cancel, { capture: true, passive: true });
};

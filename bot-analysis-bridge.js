(() => {
  const id = new URLSearchParams(location.search).get("lfs-bot-analysis");
  if (location.pathname !== "/analysis" || !id) return;
  const session = chrome.runtime.sendMessage({ type: "lfs-bot-analysis-load", id }).catch(() => null);
  document.addEventListener("lfs-bot-analysis-request", async () => {
    const data = await session;
    document.dispatchEvent(new CustomEvent("lfs-bot-analysis-session", { detail: JSON.stringify(data) }));
  });
  document.addEventListener("lfs-bot-analysis-model", () => {
    if (document.getElementById("lfs-bot-analysis-model")) return;
    const iframe = document.createElement("iframe");
    iframe.id = "lfs-bot-analysis-model";
    iframe.hidden = true;
    iframe.src = chrome.runtime.getURL("bot-analysis-model.html");
    iframe.addEventListener("load", () => document.dispatchEvent(new Event("lfs-bot-analysis-model-ready")), { once: true });
    document.body.append(iframe);
  });
})();

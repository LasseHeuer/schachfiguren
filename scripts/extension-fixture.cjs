// Use an isolated, temporary profile. Never attach to a running user browser.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const root = require("node:path").resolve(__dirname, "..");

exports.launchExtension = async () => {
  const ctx = await chromium.launchPersistentContext("", {
    executablePath: process.env.CHROME_PATH, headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  try {
    const session = await ctx.browser().newBrowserCDPSession();
    await session.send("Extensions.loadUnpacked", { path: root });
    return ctx;
  } catch (error) {
    await ctx.close();
    throw error;
  }
};

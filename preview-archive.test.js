const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

test("snapshot writes, game end and tab close are ordered and restricted to the Lichess main frame", async () => {
  const values = {}, handlers = [];
  let close;
  const session = {
    async set(change) { await new Promise(setImmediate); Object.assign(values, structuredClone(change)); },
    async get(key) { return { [key]: structuredClone(values[key]) }; },
    async remove(key) { delete values[key]; },
    async getKeys() { return Object.keys(values); },
  };
  const chrome = {
    storage: { session, onChanged: { addListener() {} } },
    tabs: { onRemoved: { addListener(fn) { close = fn; } } },
    runtime: { onMessage: { addListener(fn) { handlers.push(fn); } }, onStartup: { addListener() {} } },
  };
  const worker = { chrome, importScripts() {}, console };
  vm.runInNewContext(readFileSync(join(__dirname, "background.js"), "utf8"), worker);
  const sender = { origin: "https://lichess.org", frameId: 0 };
  const request = { type: "lfs-preview-archive", action: "get" };
  assert.equal(handlers[0](request, { ...sender, tab: { id: 8 }, frameId: 3 }), undefined);
  assert.equal(handlers[0](request, { ...sender, tab: { id: 8 }, origin: "https://example.org" }), undefined);
  const send = (id, action, game, position, value) => new Promise(resolve => {
    assert.equal(handlers[0]({ ...request, action, game, position, value }, { ...sender, tab: { id } }, resolve), true);
  });
  const save = (id, game, position) => send(id, "put", game, position, { nodes:[[0,"e2e4"]], slots:[["1",1,null]] });
  await Promise.all([save(8, "self:1", "root"), save(8, "self:1", "next"), save(8, "self:2", "root"),
    save(9, "self:1", "root"), save(10, "self:1", "root"), send(10, "end", "self:1")]);
  assert.equal((await send(8, "get"))[0][1].length, 2);
  assert.equal((await send(10, "get")).length, 0);
  await worker.forgetSelfPlaySnapshots(1);
  assert.equal((await send(8, "get"))[0][0], "self:2");
  assert.equal((await send(9, "get")).length, 0);
  const pending = save(8, "self:3", "root");
  close(8);
  await pending;
  assert.equal((await send(8, "get")).length, 0);
  assert.deepEqual(values, {});
  assert.equal(vm.runInNewContext("previewWrites.size", worker), 0);
});

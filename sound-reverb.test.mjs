import test from "node:test";
import assert from "node:assert/strict";
import "./sound-reverb.js";

const room = globalThis.LichessReverb;

test("room controls clamp imported values and preserve all four presets", () => {
  assert.deepEqual(room.normalize(), room.defaults);
  assert.deepEqual(room.normalize({enabled:false, mix:-2, decay:NaN, predelay:5000, damping:90.7}),
    {enabled:false, mix:0, decay:1150, predelay:100, damping:91});
  for (const preset of Object.values(room.presets)) {
    const { label, ...settings } = preset;
    assert.deepEqual(room.normalize(settings), {enabled:true, ...settings});
  }
});

function audioContext() {
  const impulses = [];
  const param = () => ({
    setTargetAtTime(v) { this.target = v; },
    setValueAtTime(v) { this.value = v; return this; },
    linearRampToValueAtTime(v) { this.target = v; },
    cancelAndHoldAtTime() {},
  });
  const node = () => ({
    edges: [], gain:param(), delayTime:param(), frequency:param(), Q:param(),
    connect(to) { this.edges.push(to); return to; },
    disconnect(to) { this.edges = this.edges.filter(n => to && n !== to); },
  });
  return { currentTime: 0, state:"running", destination:node(), sampleRate:48000, impulses,
    createGain:node, createBiquadFilter:node, createDelay:node,
    createConvolver() { const n = node(); impulses.push(n); return n; },
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({length:channels}, () => new Float32Array(length));
      return { sampleRate, length, getChannelData: c => data[c] };
    },
  };
}

test("all voices use a single room per device, changing mix does not rebuild it, bypass releases the tail", t => {
  t.mock.timers.enable({ apis:["setTimeout"] });
  room.configure(room.defaults);
  const a = audioContext(), b = audioContext();
  const input = room.input(a), other = room.input(b);
  assert.notEqual(input, other);
  for (let i=0; i<100; i++) assert.equal(room.input(a), input);
  assert.equal(a.impulses.length, 1);
  assert.equal(a.impulses[0].buffer, b.impulses[0].buffer);
  const [dry, delay] = input.edges;
  assert.equal(dry.edges[0], a.destination);
  const filter = delay.edges[0];
  assert.equal(filter.edges[0], a.impulses[0]);
  room.configure({ mix: 25, damping: 90, predelay: 40 });
  assert.equal(delay.delayTime.target, .04);
  assert.ok(filter.frequency.target < filter.frequency.value);
  assert.equal(a.impulses.length, 1);
  room.configure(room.presets.hall);
  assert.equal(filter.edges.length, 2);
  assert.equal(a.impulses[0].edges[0].gain.target, 0);
  assert.equal(a.impulses[1].edges[0].gain.target, 1);
  t.mock.timers.tick(150);
  assert.equal(filter.edges.length, 1);
  assert.equal(filter.edges[0].buffer.length, 2150 * 48);
  room.configure({enabled:false});
  assert.equal(dry.gain.target, 1);
  room.configure(room.defaults);
  t.mock.timers.tick(200);
  assert.equal(filter.edges.length, 1);
  room.configure({mix:0});
  t.mock.timers.tick(200);
  assert.equal(filter.edges.length, 0);
  a.state = b.state = "closed";
  room.configure(room.defaults);
});

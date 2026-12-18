const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const { prepareScenery, localSheet } = require("./.compiled/scenery");
const { sizes, sheets } = require("./.compiled/paint-sheets");

// Exercise the drawing commands and bitmap hand-off with no window or GPU.
function install(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(global, name);
  Object.defineProperty(global, name, {
    configurable: true,
    writable: true,
    value,
  });
  t.after(() => {
    if (original) Object.defineProperty(global, name, original);
    else delete global[name];
  });
}
class Paper {
  constructor(width = 1, height = 1) {
    this.width = width;
    this.height = height;
    this.commands = 0;
  }
  getContext(kind) {
    if (kind === "bitmaprenderer") return null;
    const stroke = () => {
      this.commands++;
    };
    const gradient = () => ({ addColorStop: stroke });
    return new Proxy(
      {
        canvas: this,
        createRadialGradient: gradient,
        createLinearGradient: gradient,
        drawImage: (image) => {
          this.commands++;
          this.copied = image;
        },
      },
      { get: (o, k) => o[k] ?? stroke },
    );
  }
  transferToImageBitmap() {
    return {
      width: this.width,
      height: this.height,
      commands: this.commands,
      closed: false,
      close() {
        this.closed = true;
      },
    };
  }
}
function harness(t) {
  let stops = 0,
    wakes = 0;
  const worker = {
    terminate() {
      stops++;
    },
  };
  const job = prepareScenery(
    () => worker,
    () => wakes++,
  );
  const maps = sheets.map((key) => job.load(key));
  t.after(() => {
    job.dispose();
    maps.forEach((m) => m.dispose());
  });
  return {
    job,
    maps,
    worker,
    verify() {
      assert.equal(job.wait(), false);
      assert.equal(wakes, 1);
      assert.equal(stops, 1);
      assert.equal(worker.onmessage, null);
      maps.forEach((map, i) => {
        assert.equal(map.colorSpace, T.SRGBColorSpace);
        assert.equal(map.flipY, true);
        assert.equal(map.anisotropy, sheets[i] === "sky" ? 1 : 4);
        assert.deepEqual([map.image.width, map.image.height], sizes[sheets[i]]);
        assert.ok(map.version > 1);
      });
    },
  };
}
test("the scenery worker transfers five canvases together, preserving the direct painters and canvas orientation", (t) => {
  install(t, "document", undefined);
  install(t, "OffscreenCanvas", Paper);
  let packet;
  install(t, "self", {
    postMessage(data, options) {
      assert.equal(options.transfer, data);
      packet = data;
    },
  });
  require("./.compiled/scenery.worker.js");
  assert.equal(packet.length, 5);
  class Receiver extends Paper {
    getContext(kind) {
      if (kind === "bitmaprenderer")
        return {
          transferFromImageBitmap: (image) => {
            this.copied = image;
          },
        };
      return super.getContext(kind);
    }
  }
  for (const Canvas of [Receiver, Paper]) {
    global.document = { createElement: () => new Canvas() };
    const { job, worker, maps, verify } = harness(t);
    assert.ok(job.wait() && job.wait());
    assert.equal(job.load("sky"), maps[0]);
    const data = packet.map((bitmap) => ({ ...bitmap }));
    worker.onmessage({ data });
    verify();
    for (const [i, key] of sheets.entries()) {
      const plain = localSheet(key);
      assert.equal(data[i].commands, plain.image.commands);
      assert.ok(data[i].commands > 500);
      assert.ok(data[i].closed);
      assert.equal(maps[i].image.copied, data[i]);
      plain.dispose();
    }
  }
});
test("a blocked worker, lost image, broken transfer or missing reply cannot leave a blank first frame", (t) => {
  install(t, "document", { createElement: () => new Paper() });
  assert.equal(
    prepareScenery(
      () => {
        throw Error("blocked");
      },
      () => assert.fail(),
    ),
    undefined,
  );
  for (const fail of ["timeout", "error", "message", "size"]) {
    const { job, worker, verify, maps } = harness(t);
    if (fail === "timeout") {
      let expire;
      const timer = t.mock.method(global, "setTimeout", (cb) => {
        expire = cb;
        return 1;
      });
      assert.ok(job.wait() && job.wait());
      assert.equal(timer.mock.calls.length, 1);
      timer.mock.restore();
      expire();
    } else if (fail === "error") worker.onerror({ preventDefault() {} });
    else if (fail === "message") worker.onmessageerror();
    else worker.onmessage({ data: [new Paper().transferToImageBitmap()] });
    verify();
    assert.ok(maps.every((m) => m.image.commands > 500));
  }
});
test("leaving the station during initialization cancels the worker and its pending fallback", () => {
  let wakes = 0,
    stops = 0;
  const worker = {
    terminate() {
      stops++;
    },
  };
  const job = prepareScenery(
    () => worker,
    () => wakes++,
  );
  const texture = job.load("sky");
  const version = texture.version;
  assert.ok(job.wait());
  job.dispose();
  job.dispose();
  assert.equal(worker.onmessage, null);
  assert.equal(worker.onerror, null);
  assert.equal(job.wait(), false);
  assert.equal(stops, 1);
  assert.equal(wakes, 0);
  assert.equal(texture.version, version);
  texture.dispose();
});

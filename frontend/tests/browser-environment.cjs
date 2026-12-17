const test = require("node:test");
const assert = require("node:assert/strict");
const { stationOptions } = require("./station-chrome.cjs");

test("the station browser runner rejects Windows before starting a pointer-lock session", () => {
  for (const env of [{}, { CI: "true" }, { WSL_DISTRO_NAME: "Ubuntu" }]) {
    assert.throws(() => stationOptions("win32", env), /Pointer Lock.*Windows/);
  }
});

test("Linux browser tests do not inherit a live desktop or modify the parent environment", () => {
  const env = {
    DISPLAY: ":0",
    WAYLAND_DISPLAY: "wayland-0",
    WAYLAND_SOCKET: "3",
    XAUTHORITY: "auth",
    HOME: "/home/ci",
  };
  const original = { ...env };
  const options = stationOptions("linux", env);
  assert.deepEqual(env, original);
  assert.deepEqual(options.env, { HOME: env.HOME });
  assert.equal(options.headless, true);
  assert.ok(options.args.includes("--ozone-platform=headless"));
});

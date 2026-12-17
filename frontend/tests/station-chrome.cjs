// Headless Chrome still uses the system cursor for Pointer Lock on Windows.
// Check before loading the driver, including when running a suite directly.
function stationOptions(platform, env) {
  if (platform === "win32") {
    throw new Error(
      "Pointer Lock can move the Windows desktop cursor. Run npm run test:walk here and use isolated Linux CI for browser tests.",
    );
  }
  const options = {
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
    env: { ...env },
  };
  if (platform === "linux") {
    // WSL can inherit display sockets from the host through WSLg.
    options.args.push("--ozone-platform=headless");
    for (const key of [
      "DISPLAY",
      "WAYLAND_DISPLAY",
      "WAYLAND_SOCKET",
      "XAUTHORITY",
    ])
      delete options.env[key];
  }
  return options;
}

function launchStationBrowser() {
  const options = stationOptions(process.platform, process.env);
  return require("playwright-core").chromium.launch(options);
}

module.exports = { launchStationBrowser, stationOptions };

// Keep the npm development package out of the standalone server. The worker
// loads its matching WASM from the same directory as its script.
import { copyFile, mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const base = fileURLToPath(new URL(".", import.meta.url));
const src = join(base, "node_modules", "stockfish");
const { version } = JSON.parse(
  await readFile(join(src, "package.json"), "utf-8"),
);
const out = join(base, "public", "stockfish", version);
await mkdir(out, { recursive: true });
for (const ext of ["js", "wasm"]) {
  const file = "stockfish-19-lite-single." + ext;
  await copyFile(join(src, "bin", file), join(out, file));
}
await copyFile(join(src, "Copying.txt"), join(out, "GPL-3.0.txt"));
await copyFile(
  join(base, "node_modules/chess.js/LICENSE"),
  join(out, "chess.js-LICENSE.txt"),
);
await writeFile(
  join(out, "NOTICE.txt"),
  `Stockfish 19 Lite WASM, single-threaded
Stockfish.js ${version} by Nathan Rugg, Chess.com and the Stockfish contributors.
Distributed unmodified under GNU GPL version 3. See GPL-3.0.txt in this directory.
Source, build scripts and instructions for this release:
https://github.com/nmrugg/stockfish.js/tree/v${version}
https://github.com/nmrugg/stockfish.js/archive/refs/tags/v${version}.tar.gz
Network nn-61e7af4bb97d by Chris Bao (sscg13):
https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d

Chess rules: chess.js 1.4.0 (BSD-2-Clause).
See chess.js-LICENSE.txt in this directory.
https://github.com/jhlywa/chess.js
`,
);

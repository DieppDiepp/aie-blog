import type { Brush } from "./paint-paper";
import {
  deckRadius,
  deckOpening,
  gardenInner,
  gardenRadius,
  elderRadius,
  lampRadius,
} from "./deck-bounds";
import { stageLights } from "./rail-contact";
import { lightTrack, traceCourse } from "./stage-inlay";
import { table, tablePost } from "./chess-place";
import { paintTurf } from "./turf-paint";
import { paintIsland } from "./island-paving";
import { bridges, shore } from "./archipelago";
import { apron, outerDrain, paintCourt } from "./court-paint";
import { deckLight } from "./deck-light";
import { lookoutBanks, lookoutLights } from "./lookout-border";
import { woods } from "./woodland";
import { scatter } from "./scatter";
import { zones } from "./zones";

export function paintDeck(c: Brush) {
  const rand = scatter(11);
  c.save();
  c.translate(1024, 1024);
  const scale = 1024 / deckRadius;
  c.scale(scale, scale);
  c.fillStyle = "#8a827f";
  c.fillRect(-deckRadius, -deckRadius, 2 * deckRadius, 2 * deckRadius);
  const tiles = Math.ceil(deckRadius / 1.5);
  // Tile origins are at a corner. Leave a full diagonal and another
  // four metres of mip padding beyond the circular garden rail.
  const reachLimit = (deckRadius + 1.5 * Math.SQRT2 + 4) ** 2;
  const palette = ["#c3b8a8", "#b9b6ae", "#bdc1c2", "#c8c1b7", "#bcb8b4"];
  for (let i = -tiles; i < tiles; i++)
    for (let j = -tiles; j < tiles; j++) {
      const x = i * 1.5,
        z = j * 1.5;
      // Distant hills have their own full-coverage painted soil.
      const reach2 = x * x + z * z;
      if (reach2 > 34 * 34 && reach2 < (gardenInner - 2.5) ** 2) continue;
      // Keep both samples for discarded corners so all visible slabs
      // keep their original seed.
      const finish = palette[Math.floor(rand() * palette.length)];
      const studs = rand() < 0.28;
      if (reach2 > reachLimit) continue;
      // Warm bevels face the sun on the northwest edges of each tile.
      c.fillStyle = "#fff4d8";
      c.fillRect(x + 0.017, z + 0.017, 1.463, 1.458);
      c.fillStyle = finish;
      c.fillRect(x + 0.04, z + 0.035, 1.445, 1.44);
      if (studs) {
        c.fillStyle = "#847b74";
        for (const a of [0.1, 1.4])
          for (const b of [0.1, 1.4]) c.fillRect(x + a, z + b, 0.03, 0.03);
      }
    }
  const orbit = (r: number, w: number, col: string) => {
    c.beginPath();
    traceCourse(c, r);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  };
  const shade = (
    x: number,
    z: number,
    r: number,
    a: number,
    shoulder = 0.63,
  ) => {
    const g = c.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, `rgba(19,27,49,${a})`);
    g.addColorStop(shoulder, `rgba(27,36,64,${a * 0.8})`);
    g.addColorStop(1, "rgba(27,36,64,0)");
    c.fillStyle = g;
    c.fillRect(x - r, z - r, 2 * r, 2 * r);
  };
  // Flat undercoat for the distant view. The fitted metalwork and
  // enamel resolve once the camera is close enough to read them.
  apron(c);
  orbit(outerDrain, 0.3, "#78624f");
  for (const r of [lightTrack, 22.1]) {
    orbit(r, 0.32, "#817773");
    orbit(r, 0.24, "#c9aa81");
    orbit(r, 0.12, "#514e50");
    // The 5 cm contacts cannot be resolved by the baked 10 cm texels.
    // Only the distant garden trim still needs the dotted undercoat.
    if (r === lightTrack) continue;
    c.setLineDash([0.05, 0.09]);
    orbit(r, 0.12, "#d8d5c5");
    c.setLineDash([]);
  }
  for (const bridge of bridges) paintIsland(c, bridge);
  for (const { x, z, radius: r, id } of zones) {
    c.save();
    c.translate(x, z);
    if (id === "core") orbit(r, 0.38, "#785c3f");
    else {
      orbit(r, 0.38, "#55525a");
      orbit(r, 0.29, "#bd8e59");
      orbit(r, 0.12, "#ffedb4");
      orbit(r + 0.38, 0.028, "#686472");
      for (let i = 0; i < 48; i++) {
        c.rotate(Math.PI / 24);
        c.fillStyle = i % 6 ? "#82756c" : "#524e4a";
        c.fillRect(-0.025, r + 0.2, 0.05, i % 6 ? 0.16 : 0.34);
        if (i % 6 === 0) {
          c.transform(1, 0, -0.32, 1, 0, 0);
          c.fillStyle = "#b95b29";
          for (let j = 0; j < 3; j++)
            c.fillRect(
              (r + 0.91) * 0.32 + j * 0.21 - 0.27,
              r + 0.78,
              0.145,
              0.65,
            );
          c.transform(1, 0, 0.32, 1, 0, 0);
        }
      }
    }
    // A tight contact gradient grounds each plinth independently of
    // the directional shadows painted over the finished deck.
    const base = id === "core" ? 4.82 : r - 0.22;
    const contact = c.createRadialGradient(0, 0, base, 0, 0, base + 1.14);
    contact.addColorStop(0, "rgba(23,31,48,0.53)");
    contact.addColorStop(0.24, "rgba(23,31,48,0.24)");
    contact.addColorStop(1, "rgba(23,31,48,0)");
    c.fillStyle = contact;
    const extent = base + 1.14;
    c.fillRect(-extent, -extent, 2 * extent, 2 * extent);
    c.restore();
  }
  // Contact alone is painted here. Branches and posts cast from the actual meshes.
  for (let i = 0; i < 24; i++) {
    const t = (i * Math.PI) / 12;
    const bed = gardenRadius + (i % 3 ? 0 : 0.39);
    const u = bed * Math.sin(t);
    const v = bed * Math.cos(t);
    const lx = lampRadius * Math.sin(t) + 2.82 * Math.cos(t),
      lz = lampRadius * Math.cos(t) - 2.82 * Math.sin(t);
    shade(lx, lz, 0.29, 0.74);
    if (i !== 12) {
      const r = i % 3 ? 1.71 : 1.46;
      shade(u + 0.32, v + 0.18, r + 0.78, 0.56);
      const foot = c.createRadialGradient(u, v, r - 0.16, u, v, r + 0.36);
      foot.addColorStop(0, "rgba(9,15,26,.85)");
      foot.addColorStop(0.32, "rgba(18,23,37,.42)");
      foot.addColorStop(1, "rgba(23,33,49,0)");
      c.fillStyle = foot;
      c.fillRect(u - r - 0.4, v - r - 0.4, 2 * r + 0.8, 2 * r + 0.8);
    }
  }
  // The space below the board sees less sky at all hours. Leave the
  // sharper, displaced silhouette to the shared sunlight pass.
  shade(table.x, table.z, 2.51, 0.28, 0.44);
  for (const dx of [-tablePost, tablePost])
    for (const dz of [-tablePost, tablePost])
      shade(table.x + dx, table.z + dz, 0.48, 0.69, 0.38);
  shade(0, -elderRadius, 4.4, 0.6);
  // The visible floor ends at the inside lip. Soften the contact
  // there while leaving reflected light in the centre of the path.
  for (const { at, bay } of lookoutBanks)
    for (let i = 0; i < 2 * bay; i++) {
      const p = at((i + 0.5) / (2 * bay), 0.21);
      shade(p.x, p.z, 0.93, 0.22, 0.32);
    }
  for (const { x, z } of [...lookoutLights, ...stageLights])
    shade(x, z, 0.47, 0.43);
  for (const { trees, prop } of woods) {
    shade(prop.x, prop.z, 1.55, 0.38);
    for (const { x, z, scale: s } of trees) {
      // Trade part of the canopy halo for contact without increasing
      // the total area rasterized by these two gradients.
      shade(x + 1.05 * s, z + 0.66 * s, 3.18 * s, 0.21);
      // The contact stays dense through the collar, then falls off
      // under the fronds. A single soft footprint also anchors the LOD.
      shade(x, z, 1.56 * s, 0.68, 0.36);
    }
  }
  deckLight(c);
  markGaps(c);
  c.restore();
  paintCourt(c);
  paintTurf(c);
}

// The floor is opaque. Reserve half alpha in the unused parts of its
// atlas for the gap between islands and for the well. Keep RGB padding
// around every edge so mip filtering never pulls in black texels.
export function markGaps(c: Brush) {
  c.save();
  c.beginPath();
  c.arc(0, 0, gardenInner, 0, 2 * Math.PI);
  c.closePath();
  c.moveTo(shore[0].x, shore[0].z);
  for (let i = 1; i < shore.length; i++) c.lineTo(shore[i].x, shore[i].z);
  c.closePath();
  c.moveTo(deckOpening, 0);
  c.arc(0, 0, deckOpening, 0, 2 * Math.PI);
  c.closePath();
  c.globalCompositeOperation = "destination-out";
  c.globalAlpha = 0.5;
  c.fillStyle = "#000";
  c.fill("evenodd");
  c.restore();
}

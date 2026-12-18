import * as T from "three";
import { skyHarbour } from "./tour";
import type { Outlook } from "./windows";
import { group, part, radial } from "./parts";

type Palette = Record<
  "ivory" | "orange" | "ink" | "glass" | "copper" | "grey" | "amber" | "white",
  T.Material
>;
type Profile = [height: number, radius: number, setback?: number][];

// Revolve a silhouette from bottom to top. The closed rings share vertices
// across the seam. For glazing or ribs, cover just part of each flat facet.
function shell(
  parent: T.Group,
  paint: T.Material,
  sides: number,
  profile: Profile,
  options: { top?: boolean; bottom?: boolean; strip?: [number, number] } = {},
) {
  const vertices: number[] = [],
    indices: number[] = [];
  const { strip, top, bottom } = options;
  const stride = strip ? sides * 2 : sides;
  for (const [y, r, setback = 0] of profile) {
    const start = vertices.length / 3;
    for (let j = 0; j < sides; j++) {
      const a = (j * 2 * Math.PI) / sides;
      const b = ((j + 1) * 2 * Math.PI) / sides;
      const x = Math.sin(a),
        z = Math.cos(a);
      const left = vertices.length / 3;
      if (strip) {
        for (const f of strip)
          vertices.push(
            (r + 0.028) * (x + f * (Math.sin(b) - x)),
            y,
            (r + 0.028) * (z + f * (Math.cos(b) - z)) + setback,
          );
      } else vertices.push(r * x, y, r * z + setback);
      if (!start) continue;
      const right = strip ? left + 1 : start + ((j + 1) % sides);
      indices.push(
        left - stride,
        right - stride,
        right,
        left - stride,
        right,
        left,
      );
    }
  }
  // Share the rim with the cap for a soft highlight on terrace edges.
  function cap(row: number, direction: number) {
    const center = vertices.length / 3;
    vertices.push(0, profile[row][0], profile[row][2] ?? 0);
    for (let j = 0; j < sides; j++)
      indices.push(
        center,
        row * sides + j,
        row * sides + ((j + sides + direction) % sides),
      );
  }
  if (top) cap(profile.length - 1, 1);
  if (bottom) cap(0, -1);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  // Keep the common vertex layout until the plaza's compact bake.
  geo.setAttribute(
    "uv",
    new T.BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2),
  );
  geo.setIndex(indices);
  geo.computeVertexNormals();
  part(parent, geo, paint, 0, 0, 0);
}

function spire(p: T.Group, m: Palette, y: number) {
  shell(p, m.copper, 8, [
    [y, 0.43],
    [y + 0.32, 0.27],
  ]);
  shell(p, m.white, 8, [
    [y + 0.32, 0.27],
    [y + 0.66, 0.27],
  ]);
  shell(
    p,
    m.orange,
    8,
    [
      [y + 0.66, 0.27],
      [y + 0.86, 0.12],
      [y + 2, 0.033],
    ],
    { top: true },
  );
}

function terrace(
  p: T.Group,
  m: Palette,
  radius: number,
  y: number,
  lookout: Outlook,
) {
  const sides = radius > 3 ? 16 : 12;
  lookout(p, radius, y, sides);
  shell(p, m.ink, sides, [
    [y, radius + 0.081],
    [y + 0.19, radius + 0.081],
  ]);
  shell(p, m.copper, sides, [
    [y + 1.46, radius + 0.065],
    [y + 1.62, radius + 0.065],
  ]);
  shell(
    p,
    m.grey,
    sides,
    [
      [y + 0.19, radius],
      [y + 1.46, radius],
    ],
    { strip: [0, 0.051] },
  );
  shell(
    p,
    m.ivory,
    sides,
    [
      [y + 1.61, radius],
      [y + 1.7, radius + 0.35],
      [y + 2, radius + 0.35],
    ],
    { top: true },
  );
}

function hotel(roof: T.Group, m: Palette, district: number) {
  // Flared foot and swept-back lanterns echo the sails of the main hall.
  for (let j = -1; j <= 1; j++) {
    const tower = group(roof, j * 1.89, 0, j * j * 0.34);
    tower.scale.z = 1.5;
    const h = j ? 3.42 + j * (district - 1) : 5.38;
    const walls: Profile = [
      [0, 0.94, -0.32],
      [1.21, 0.82, -0.07],
      [h, 0.72, 0.34],
    ];
    shell(tower, m.glass, 8, walls);
    shell(tower, m.ivory, 8, walls, { strip: [0.19, 0.81] });
    shell(tower, m.amber, 8, [
      [h, 0.72, 0.34],
      [h + 0.21, 0.69, 0.39],
    ]);
    shell(
      tower,
      m.orange,
      8,
      [
        [h + 0.21, 0.69, 0.39],
        [h + 0.88, 0.43, 0.64],
      ],
      { top: true },
    );
    if (!j) spire(group(tower, 0, 0, 0.64), m, h + 0.88);
  }
}

function conservatory(roof: T.Group, m: Palette) {
  const dome: Profile = [
    [0, 2.88],
    [1.09, 2.86],
    [2.5, 2.41],
    [3.53, 1.55],
    [4, 0.45],
  ];
  shell(roof, m.glass, 16, dome, { top: true });
  shell(roof, m.copper, 16, dome, { strip: [0, 0.085] });
  shell(
    roof,
    m.amber,
    16,
    [
      [0.29, 2.87],
      [0.53, 2.86],
    ],
    { strip: [0.27, 0.88] },
  );
  shell(roof, m.ivory, 16, [
    [1.04, 2.9],
    [1.2, 2.86],
  ]);
  shell(roof, m.copper, 16, [
    [2.44, 2.47],
    [2.55, 2.42],
  ]);
  spire(roof, m, 4);
}

export function satellites(
  land: T.Group,
  m: Palette,
  crown: (
    p: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    i: number,
  ) => void,
  lookout: Outlook,
) {
  radial(land, 9, (arm, i) => {
    const harbour = skyHarbour(i);
    const p = group(arm, 0, harbour.y, harbour.radius);
    p.scale.setScalar(harbour.scale);
    shell(
      p,
      m.amber,
      16,
      [
        [-4.27, 0.87],
        [-4.1, 1.12],
      ],
      { bottom: true },
    );
    shell(p, m.ink, 16, [
      [-4.1, 1.12],
      [-3.16, 1.56],
      [-1.14, 4.25],
    ]);
    shell(p, m.grey, 16, [
      [-1.14, 4.25],
      [-0.67, 4.84],
    ]);
    shell(p, m.amber, 16, [
      [-0.67, 4.84],
      [-0.53, 4.92],
    ]);
    shell(
      p,
      m.ivory,
      16,
      [
        [-0.53, 4.92],
        [-0.08, 5.22],
        [0.36, 5.22],
      ],
      { top: true },
    );
    // Vertical spars under the gardens expose the changing section of
    // each hull, from the service hub up to the outer inspection deck.
    shell(p, m.copper, 16, [
      [-4.02, 1.2],
      [-3.87, 1.27],
    ]);
    shell(p, m.grey, 16, [
      [-3.38, 1.52],
      [-3.14, 1.65],
    ]);
    shell(
      p,
      m.ivory,
      16,
      [
        [-3.14, 1.65],
        [-1.1, 4.39],
        [-0.54, 4.99],
      ],
      { strip: [0.04, 0.16] },
    );
    shell(p, m.ink, 16, [
      [0.11, 5.245],
      [0.24, 5.245],
    ]);
    shell(p, m.copper, 16, [
      [0.24, 5.237],
      [0.32, 5.248],
    ]);
    shell(
      p,
      m.grey,
      16,
      [
        [0.36, 5.062],
        [0.94, 5.062],
      ],
      { strip: [0, 0.052] },
    );
    shell(p, m.ink, 16, [
      [0.89, 5.13],
      [0.98, 5.13],
    ]);
    terrace(p, m, 3.39, 0.36, lookout);
    for (const sign of [-1, 1]) {
      const tree = group(p, sign * 4.12, 0.36, -0.65);
      const height = 1.87 + 0.56 * sign * (i % 2 ? 1 : -1);
      shell(tree, m.copper, 5, [
        [0, 0.17],
        [height, 0.09],
      ]);
      crown(tree, 0, height, 0, 1.05, (i + 1) % 3);
      crown(tree, 0, 0.28, 0.63, 0.89, 0);
      crown(p, sign * 2.8, 0.68, -3.27, 0.74, 2);
    }

    // Stagger the three rooflines independently of the viaduct spans.
    const district = Math.floor(i / 3);
    const style = (i + district) % 3;
    const roof = group(p, 0, 2.36, 0);
    roof.rotation.y = (district - 1) * 0.34;
    if (style === 0) conservatory(roof, m);
    else if (style === 1) hotel(roof, m, district);
    else {
      const upper = group(roof, 0, 0, 0.45);
      terrace(upper, m, 2.49, 0, lookout);
      terrace(upper, m, 1.61, 2, lookout);
      spire(upper, m, 4);
      crown(upper, 1.62, 2.36, -1.65, 0.85, 1);
      crown(upper, -0.7, 4.41, 0.64, 0.97, 0);
    }
    crown(roof, -1.08, 0.48, -2.96, 0.86, 1);
    crown(roof, 0.18, 0.29, -3.18, 0.63, 0);
  });
}

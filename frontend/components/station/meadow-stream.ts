import * as T from "three";
import type { islandStory } from "./island-stories";
import { preparation, schedule, type Schedule } from "./idle";
import { packPosition } from "./plaza-batches";
import { clipMeadow } from "./meadow-layout";
import { meadowReach } from "./branch-light";
import { fixLocal } from "./parts";

// Keep the hill silhouettes permanently. Build the thousands of blades
// and petals only on the approach to their island, in cancellable slices.
// They share its shaded material but have their own geometry and lifetime.
export function meadowStream(
  land: T.Group,
  stories: ReturnType<typeof islandStory>[],
  wake: () => void,
  defer: Schedule = schedule,
) {
  const job = preparation(defer);
  let current = -1;
  let grass: T.Mesh | undefined;
  let clip: ReturnType<typeof clipMeadow> | null = null;
  function release() {
    job.clear();
    current = -1;
    clip = null;
    if (!grass) return;
    grass.removeFromParent();
    grass.geometry.dispose();
    grass = undefined;
  }
  function approach(index: number) {
    if (index === current) return;
    release();
    if (index < 0) return;
    current = index;
    const story = stories[index];
    job.build(story.meadow(), ({ geometry, beds }) => {
      const mesh = new T.Mesh(geometry, story.mesh.material);
      mesh.name = "Wildflowers " + story.mesh.name;
      mesh.renderOrder = story.mesh.renderOrder;
      clip = clipMeadow(geometry, beds);
      packPosition(mesh);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius += meadowReach / mesh.scale.x;
      fixLocal(mesh);
      grass = mesh;
      grass.material = [mesh.material];
      land.add(grass);
      wake();
    });
  }
  return {
    approach,
    view(frustum: T.Frustum) {
      if (!grass) return;
      // Keep the buffer warm across the bridge, but submit it only at
      // the same camera threshold as the landmark's close details.
      grass.visible = stories[current].near;
      if (grass.visible) clip?.(frustum);
    },
    dispose: release,
  };
}

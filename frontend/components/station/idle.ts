export type Schedule = (run: (until: number) => void) => () => void;
export const schedule: Schedule = (run) => {
  const start = () => run(performance.now() + 2);
  if (
    typeof requestIdleCallback === "function" &&
    typeof cancelIdleCallback === "function"
  ) {
    const until = performance.now() + 180;
    let id = requestIdleCallback(atRest, { timeout: 180 });
    function atRest(slot: IdleDeadline) {
      const remaining = until - performance.now();
      if (!slot.didTimeout && slot.timeRemaining() < 5 && remaining > 0) {
        id = requestIdleCallback(atRest, { timeout: Math.ceil(remaining) });
      } else start();
    }
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(start, 48);
  return () => clearTimeout(timer);
};

// A frame of the entrance can take work that would otherwise wait for
// browser idle time. An already queued callback must not run it again.
export function preparation(defer: Schedule) {
  let next: ((until: number) => void) | undefined;
  let cancel: (() => void) | undefined;
  function queue(step: (until: number) => void) {
    const run = (until: number) => {
      if (next !== run) return;
      next = cancel = undefined;
      step(until);
    };
    next = run;
    cancel = defer(run);
  }
  // Check the budget at each yield. Cancelling the pending callback
  // also drops the partially assembled geometry, without a frame loop.
  function build<T>(steps: Generator<void, T>, commit: (result: T) => void) {
    function slice(until: number) {
      do {
        const step = steps.next();
        if (step.done) {
          commit(step.value);
          return;
        }
      } while (performance.now() < until);
      queue(slice);
    }
    queue(slice);
  }
  return {
    build,
    queue,
    advance(until: number) {
      if (!next) return false;
      cancel?.();
      next(until);
      return true;
    },
    get busy() {
      return !!next;
    },
    clear() {
      next = undefined;
      cancel?.();
      cancel = undefined;
    },
  };
}

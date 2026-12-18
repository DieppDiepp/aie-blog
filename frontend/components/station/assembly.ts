// The same generator drives idle preparation and an immediate entrance.
// Never repeat an already finished step if F arrives halfway through.
export function assembly<T>(steps: Generator<void, T>) {
  let result: IteratorResult<void, T> | undefined;
  function advance() {
    if (!result?.done) result = steps.next();
    return result.done === true;
  }
  function finish(): T {
    for (;;) {
      if (result?.done) return result.value;
      advance();
    }
  }
  return { advance, finish };
}

export function createLatest() {
  let active;
  return {
    begin() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      return {
        signal: controller.signal,
        current: () => active === controller && !controller.signal.aborted,
      };
    },
    cancel() {
      active?.abort();
      active = undefined;
    },
  };
}

// Stands in for Herdr's `gpui-kit` module: an element records what was asked of it.
export class View {}

function element(kind) {
  const el = { kind, calls: [], kids: [] };
  const proxy = new Proxy(el, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => {
        if (key === "child") target.kids.push(args[0]);
        else if (key === "children") target.kids.push(...args[0]);
        else target.calls.push([key, ...args]);
        return proxy;
      };
    },
  });
  return proxy;
}

export const div = () => element("div");
export const svg = () => element("svg");

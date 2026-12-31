// Stands in for Herdr's `gpui-kit` module: an element records what was asked of it.
export class View {}

export function element(kind, src) {
  const el = { kind, src, calls: [], kids: [] };
  const proxy = new Proxy(el, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "when") return (cond, branch) => (cond ? branch(proxy) : proxy);
      return (...args) => {
        if (key === "child" || key === "content") target.kids.push(args[0]);
        else if (key === "children") target.kids.push(...args[0]);
        else target.calls.push([key, ...args]);
        return proxy;
      };
    },
  });
  return proxy;
}

export const div = () => element("div");
export const svg = (src) => element("svg", src);
export const image = (src) => element("image", src);

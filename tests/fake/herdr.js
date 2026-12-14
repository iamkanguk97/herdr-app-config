// Stands in for Herdr's `herdr` module so main.js runs under plain Node; tests change `host`.
export const host = {};

export function reset(options) {
  Object.assign(host, {
    options,
    window: { visible: true, active: true },
    shared: {},
    settings: { dark: true },
    windowJson: JSON.stringify({ bounds: [0, 0, 1512, 949] }),
  });
}
reset({});

export const layoutOptions = () => host.options;
export const layout = () => ({ theme: null });
export const shared = (key) => host.shared[key];
export const setShared = (key, value) => {
  host.shared[key] = value;
};
export const checking = () => false;
export const themes = () => [];
export const run = () => {};
export const notify = () => {};
export const settings = () => host.settings;
export const window = () => host.window;
export const readTextFile = async () => host.windowJson;
export const appHome = () => "/herdr";

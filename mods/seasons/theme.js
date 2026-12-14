export const themeName = (season, mode) => `seasons-${season}-${mode}`;

const MODES = ["light", "dark"];
// What Herdr shows when neither the layout nor settings.json names a theme.
const DEFAULT_LOOK = { light: "paper", dark: "graphite" };

// entry: what this layout got from seasonal colors, { season, before }, where before is the look to
// bring back when they are turned off. look() and hasTheme() are read only when needed.
export function themeStep({ season, colorsOn, entry, look, hasTheme }) {
  if (!colorsOn) {
    if (!entry) return { apply: [], entry: undefined, missing: false };
    const now = look();
    const apply = MODES.filter((m) => now[m] === themeName(entry.season, m)).map((m) => entry.before[m]);
    return { apply, entry: undefined, missing: false };
  }
  if (entry?.season === season) return { apply: [], entry, missing: false };
  const names = MODES.map((m) => themeName(season, m));
  if (!names.every(hasTheme)) return { apply: [], entry, missing: true };
  return { apply: names, entry: { season, before: entry ? entry.before : look() }, missing: false };
}

// theme: the layout's picks (a name or { light, dark }); shown: the theme on screen now.
export function currentLook({ theme, shown, isLight }) {
  const half = (name) => (isLight(name) ? "light" : "dark");
  const look = {};
  if (typeof theme === "string") look[half(theme)] = theme;
  else if (theme) for (const m of MODES) if (theme[m]) look[m] = theme[m];
  if (shown) look[half(shown)] ??= shown;
  return { light: look.light ?? DEFAULT_LOOK.light, dark: look.dark ?? DEFAULT_LOOK.dark };
}

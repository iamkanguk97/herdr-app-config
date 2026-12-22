# herdr-app-config

[한국어](README.md)

My setup for the [Herdr](https://herdr.dev) app. For now it holds the **seasons**: the window's colors follow the season, and cherry petals, fireflies, maple leaves or snow drift over the window.

> Work in progress. A window layout, panels and keys come later. `seasons-lab` is a temporary layout for trying the season options, and the seasonal theme colors are a first draft.

## Seasons

| Season | Months | Effect |
|---|---|---|
| Spring | Mar–May | pink cherry petals sway down |
| Summer | Jun–Aug | fireflies float and blink |
| Autumn | Sep–Nov | maple leaves turn as they fall |
| Winter | Dec–Feb | snow |

- Each season has a light and a dark theme, `seasons-<season>-<light|dark>`, eight in all.
- Effects are drawn faintly over the whole window, above the terminal text. Clicks pass through.
- While Herdr is not the active window, or is hidden, effects fade out and stop. They start again when it is back.

## Install

You need the Herdr app. Checked on Herdr 0.1.21 on macOS. On Linux only the install script's tests have been run, not the app. Windows is not supported.

```sh
git clone https://github.com/iamkanguk97/herdr-app-config.git
cd herdr-app-config
./install.sh
```

Or without a clone:

```sh
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/install.sh | bash
```

What the script does:

- Copies the files in `layouts/`, `mods/` and `themes/` into the Herdr home: `~/.config/herdr-app`, or `HERDR_APP_HOME`.
- Never overwrites a file it did not install. If a different file with the same name is there, it changes nothing and stops.
- Lists what it installed in `.herdr-app-config.files` in the Herdr home. Run again, it updates only those files.
- Before copying, checks that the mods pass `herdr-app check` on your Herdr.
- Asks each option. Move with ↑ and ↓ and press Enter. The pointer starts on the current choice, and Enter without moving leaves that option as it is. Only what you change is written, to `layouts.<layout>.<option>` in `settings.json`; the file as it was is kept as `settings.json.bak`.
- Switches to the installed layout. Your own layout stays; pick it again in Settings > Look.
- Leaves `keys.json` alone.

Options can be flags, and `--yes` asks nothing:

```sh
./install.sh --season winter --effects light --season-colors off --yes
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/install.sh | bash -s -- --effects light --yes
```

Asking and saving options needs one of `python3`, `node` or `jq`. With none, nothing is asked: choose in Settings > Look afterwards.

## Options

In Herdr's Settings (`cmd-,`) > Look, in the layout's card at the top. A choice applies at once.

| Option | Install flag | Values | Default |
|---|---|---|---|
| Season | `--season` | `auto`, `spring`, `summer`, `autumn`, `winter` | `auto` |
| Seasonal colors | `--season-colors` | `on`, `off` | `on` |
| Seasonal effect | `--effects` | `off`, `light`, `normal`, `heavy` | `off` |

- **Season**: which season to show. `auto` follows the month on the computer's clock and looks again every hour.
- **Seasonal colors**: on, the season's light and dark themes are applied when the season changes. Off brings back the themes from before, except a side you changed yourself in the meantime.
- **Seasonal effect**: how much drifts over the window. `light` is half of `normal`, `heavy` twice. It starts `off` because of the cost below.

## What the effects cost

While an effect moves, Herdr redraws the whole window about 30 times a second, which uses CPU and battery.

Measured for the Herdr process on my machine: MacBook Pro (M1 Pro), Herdr 0.1.21, a window of about 1512×949, 40 seconds each, with other apps in use. CPU is in percent of one core; energy impact is the figure Activity Monitor shows. Other setups will differ.

| Seasonal effect | CPU (%) | Energy impact |
|---|---|---|
| Off | 10 | 9 |
| Light, winter | not measured | 25–27 |
| Normal, winter | 37 | 28–31 |
| Heavy, winter | not measured | 32–36 |
| Normal, summer | 28 | 24 |

- Most of the cost is the redrawing itself: going from 39 to 224 snow particles in the same window added about 4 points of CPU.
- With the effect off, with Herdr not the active window, or on another layout, CPU is back at the Off level.

## Uninstall

```sh
./uninstall.sh
```

Without a clone:

```sh
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/uninstall.sh | bash
```

It removes only the files listed in `.herdr-app-config.files`, after switching to the `main` layout if an installed one is shown. It leaves:

- your choices in `settings.json`, and `settings.json.bak`
- what Herdr saved: the layout's state in `layouts/.state/`, and `seasons.current` and `seasons.applied` in `shared.json`

## Development

```sh
npm test                       # Node 22 or later; the install-screen tests are skipped without python3
herdr-app check mods/seasons
./install.sh --yes             # copy your edits into the Herdr home
```

| File | What it does |
|---|---|
| `mods/seasons/season.js` | picks the season from the option and the date |
| `mods/seasons/theme.js` | decides which themes Seasonal colors applies when it is turned on or off |
| `mods/seasons/field.js` | places the particles and decides when they leave and come back |
| `mods/seasons/effects/` | each season's shapes, colors and motion values |
| `mods/seasons/main.js` | connects these to Herdr and draws the particles |

- Herdr's native motion (`transition`, `loop`, `spin`) moves the particles. The mod renders only when particles change, about every 1.5 seconds.
- Other mods can read the current season with `shared("seasons.current")`.

## Credits

- The code was written from the documentation Herdr provides (`AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`).
- The idea of drawing effects over the whole window comes from [speardragon/herdr-app-config](https://github.com/speardragon/herdr-app-config): a floating block of no size whose particles overflow it, and the window size read from `window.json`.
- The particle shapes (SVG) were drawn for this repository.

## License

[MIT](LICENSE)

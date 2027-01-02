# herdr-app-config

[한국어](README.md)

My setup for the [Herdr](https://herdr.dev) app. For now it holds three things:

- **Seasons**: the window's colors follow the season, and cherry petals, fireflies, maple leaves or snow drift over the window.
- **Space groups**: the sidebar's spaces go in groups with a name and a color.
- **Usage**: how much of Claude Code's plan limits you have used, at the bottom of the sidebar.

> Work in progress. A window layout, panels and keys come later. `seasons-lab` is a temporary layout for trying these, and the seasonal theme colors are a first draft.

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

## Space groups

In the `seasons-lab` layout the `space-groups` mod draws the Spaces list in place of Herdr's own. The layout has no Agents list: the icon before a space's name shows what its agents are doing.

- **Make a group**: click + above the list and choose `New group`. Type a name and pick one of six colors. To change them later, or to ungroup, right-click the group's row.
- **Add a space**: drag it onto the group, or right-click it and choose `Add to "group name"`.
- **Make a new space in a group**: right-click the group's row and choose `New space` or `New space in folder…`. The new space is the last one in the group, and a folded group unfolds.
- **Fold**: click the group's row, and click again to unfold. A folded group shows how many spaces it holds, and a dot if an agent inside is working, has finished or is waiting for you.
- **Reorder**: drag a space or a group. Esc cancels the drag.
- **Status icons**: the icon before a space's name shows what its agents are doing. A gear means working, a speech bubble with a question mark means waiting for you, a colored check badge means finished while you were not looking, a gray one means finished and already seen, and Zz means idle. The gray badge turns to Zz after an hour, which you can change in the [options](#options). `>_` means a terminal with no agent. With several agents, only the most urgent status shows.
- **Git worktrees**: a space opened in a worktree is indented under the space of its main checkout, while that one is open. Unless you name it, it is called by its branch.
- **Set aside**: right-click a space you do not need for now and choose `Set aside`, and its row fades. `Bring back` undoes it, and so does giving an agent there new work. The icon does not fade while an agent is waiting for you or has finished while you were not looking. On a main checkout's space, both also cover the spaces of its worktrees. To use a key, add a line such as `"cmd-shift-m": "space-groups.set-aside"` under `layout:seasons-lab` in `keys.json`. While the sidebar is hidden, that key does nothing and new work does not bring a space back.
- **Work left**: on the right of a space, `±3` means three files you have not committed, `↑2` two commits you have not pushed and `↓1` one commit you have not pulled. A count of zero is not shown, and `↑` is not counted in a repository without a remote. The counts are taken every 30 seconds, so they can lag a little.
- **Age**: at the far right, `5m`, `2h`, `12d` or `3w` is how many minutes, hours, days or weeks ago the space was made. The first time the mod sees a space, it takes this from the oldest terminal still open there and remembers it. If you closed the first terminal before using this mod, or while the sidebar was hidden, the space can look newer than it is.
- **Details**: point at a space to see its repository and branch, and the two above in words.

### The folder a new space opens in

Choose from the + menu. Right-clicking an empty part of the list opens the same menu.

| Item | What it does |
|---|---|
| `New space` | opens in the default folder, or in the focused terminal's folder if you have not set one |
| `New space in folder…` | opens in a folder you pick in the system's folder picker |
| `Set default folder…` | sets the default folder, which is then shown beside `New space` |

A new space made here goes at the end of the list, except one in a worktree, which goes under its main checkout's space. `New space` on a group's row opens in the same default folder. In a group on another computer it is made on that computer, without the default folder. `cmd-n` is still Herdr's own command and does not use the default folder.

## Usage

In the `seasons-lab` layout the `usage` mod shows Claude Code's plan limits under the Spaces list. Each limit is one line: its name, a bar, the share used and the time left until it resets.

- **Limits**: `5h` is the five-hour limit, `Week` the weekly one, and `Fable` the weekly limit for the Fable model alone. A limit without a value is not shown, and with none of the three the whole block is hidden.
- **Tick**: the vertical line on a bar marks how much of the limit's period has gone by. A bar that reaches past it means you have used more than the time gone by would suggest.
- **Colors**: the bar and the share turn yellow at 75% and red at 90%. When a limit is used up, `5h used up` or the like appears beside `Claude Code`.
- **Refresh time**: `2m ago` at the top right means the latest value is two minutes old. After 10 minutes it turns yellow. A limit whose own value is over 10 minutes old turns paler, that line alone.
- **Details**: point at a line to see when the limit resets and how much of its period has gone by. A paler line also says how old its value is.
- **Narrow sidebar**: below 200 px the time left goes, and below 160 px only the icon and the `5h` share are left. A red dot on the icon means another limit is at 90% or more. While the sidebar is hidden, so is the usage.

### Where the values come from

| Limit | Source | Needs |
|---|---|---|
| `5h`, `Week` | what Claude Code passes to its status line command | connecting Claude Code's status line |
| `Fable` | the file [ccstatusline](https://github.com/sirmalloc/ccstatusline) keeps | ccstatusline (optional) |

Claude Code does not pass the Fable limit to the status line, so it is shown only when ccstatusline has saved it. Asking Anthropic's server directly would mean using Claude Code's login token, and the [official documentation](https://code.claude.com/docs/en/legal-and-compliance) tells developers not to collect, store or intermediate such tokens, so this setup does not. ccstatusline does ask the server with that token; whether to use it is up to you.

**Connecting the status line**: answer `on` to `Claude Code's 5h and Week limits` when installing. You can also connect or disconnect later:

```sh
bash ~/.config/herdr-app/mods/usage/connect.sh on
bash ~/.config/herdr-app/mods/usage/connect.sh off
```

- It puts `mods/usage/statusline.sh` before the status line command in `~/.claude/settings.json`. Your own command still runs and the status line looks the same.
- If you had no status line, the command that goes in prints nothing. Claude Code then stops showing some footer hints, such as `? for shortcuts`.
- From what it is passed, the script keeps only the limits and the time spent on answers, in `~/.cache/herdr-app-config/`. It contacts no server and handles no token.
- The settings as they were stay beside the file as `settings.json.before-herdr-app-config`. Disconnecting, or `uninstall.sh`, brings your own command back and removes that copy and the limits kept.
- Claude Code passes these values only for subscriptions such as Pro and Max.

**ccstatusline**: if you already use it, there is nothing to set up. The `usage` mod only reads `~/.cache/ccstatusline/usage-<16 characters>.json`. That file has `5h` and `Week` too, so all three limits show even without connecting the status line. With both, each limit is the more recent of the two. Checked with ccstatusline 2.2.34.

ccstatusline refreshes that file about every 3 minutes when its status line has the `Weekly Fable Usage` item, and rarely without it. So without the item the `Fable` line is often paler.

The `usage` mod reads the files again every 30 seconds. Both are refreshed only while you use Claude Code, so after 10 minutes without it every line turns paler. If you use several Claude Code settings folders (`CLAUDE_CONFIG_DIR`), the values refreshed last are shown. Only the folder `CLAUDE_CONFIG_DIR` names when you install is connected, so set it the same way when you uninstall.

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
- If Claude Code's settings folder is there, asks last whether to connect its status line. Unless you choose `on`, Claude Code's settings are left alone. [Where the values come from](#where-the-values-come-from) says what it does.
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
| Finished mark | `--finished-mark` | `off`, `30m`, `1h` | `1h` |

- **Season**: which season to show. `auto` follows the month on the computer's clock and looks again every hour.
- **Seasonal colors**: on, the season's light and dark themes are applied when the season changes. Off brings back the themes from before, except a side you changed yourself in the meantime.
- **Seasonal effect**: how much drifts over the window. `light` is half of `normal`, `heavy` twice. It starts `off` because of the cost below.
- **Finished mark**: how long the gray check badge stays after you have seen that an agent finished. `off` shows Zz as soon as you look. If you looked while the sidebar was hidden, the mod cannot tell when, so it counts from when the agent finished.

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

It removes only the files listed in `.herdr-app-config.files`, after switching to the `main` layout if an installed one is shown. If you connected Claude Code's status line, your own command is back. It leaves:

- your choices in `settings.json`, and `settings.json.bak`
- what Herdr saved: the layout's state in `layouts/.state/`, and `seasons.current` and `seasons.applied` in `shared.json`
- space groups: `space-groups.groups` (the groups), `space-groups.folder` (the default folder) and `space-groups.aside` (the spaces set aside) in `shared.json`, and `data/space-groups/` (which groups are folded, when you saw that an agent finished, and when each space was made)

## Development

```sh
npm test                       # Node 22 or later; the install-screen tests are skipped without python3
herdr-app check mods/seasons
herdr-app check mods/space-groups
herdr-app check mods/usage
./install.sh --yes             # copy your edits into the Herdr home
```

| File | What it does |
|---|---|
| `mods/seasons/season.js` | picks the season from the option and the date |
| `mods/seasons/theme.js` | decides which themes Seasonal colors applies when it is turned on or off |
| `mods/seasons/field.js` | places the particles and decides when they leave and come back |
| `mods/seasons/effects/` | each season's shapes, colors and motion values |
| `mods/seasons/main.js` | connects these to Herdr and draws the particles |
| `mods/space-groups/groups.js` | makes and changes groups |
| `mods/space-groups/order.js` | decides the order spaces are shown in and brings Herdr's order in line |
| `mods/space-groups/drop.js` | decides where a dragged row lands and where an empty group stays |
| `mods/space-groups/git.js`, `asking.js` | ask git about repositories, worktrees, branches and the work left |
| `mods/space-groups/aside.js` | keeps which spaces are set aside and decides when one comes back |
| `mods/space-groups/created.js` | remembers when each space was made and turns its age into text |
| `mods/space-groups/finished.js` | remembers when you saw that an agent finished, and decides how long the gray badge shows |
| `mods/space-groups/rows.js`, `view.js`, `menu.js`, `fold.js`, `colors.js` | the list's rows, how they look, menus, folding and colors |
| `mods/space-groups/main.js` | connects these to Herdr and draws the list |
| `mods/usage/statusline.sh` | keeps the limits Claude Code passes to its status line command in a file |
| `mods/usage/connect.sh` | puts that script into Claude Code's status line command and takes it out |
| `mods/usage/claude.js` | turns that file and ccstatusline's into a list of limits; nothing else knows their shapes |
| `mods/usage/limits.js`, `words.js`, `view.js` | decide each limit's level, the texts, what each state shows and the block's height |
| `mods/usage/main.js` | reads the file and draws the limits |

- Herdr's native motion (`transition`, `loop`, `spin`) moves the particles. The mod renders only when particles change, about every 1.5 seconds.
- Other mods can read the current season with `shared("seasons.current")`.

## Credits

- The code was written from the documentation Herdr provides (`AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`).
- The idea of drawing effects over the whole window comes from [speardragon/herdr-app-config](https://github.com/speardragon/herdr-app-config): a floating block of no size whose particles overflow it, and the window size read from `window.json`.
- Space groups take their idea from Chrome's tab groups. The list looks and behaves like Herdr's own Spaces list; parts of that mod's code were read to check how it behaves, and none was copied.
- What Claude Code passes to the status line command is read as its [documentation](https://code.claude.com/docs/en/statusline) describes. The shape of ccstatusline's file was learned from its code. None of that code was copied.
- The particle shapes and icons (SVG) were drawn for this repository, except the Claude Code icon, which is the one that comes with Herdr.

## License

[MIT](LICENSE)

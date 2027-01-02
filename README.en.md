# herdr-app-config

[한국어](README.md)

My setup for the [Herdr](https://herdr.dev) app. For now it holds six things:

- **Seasons**: the window's colors follow the season, and cherry petals, fireflies, maple leaves or snow drift over the window.
- **Space groups**: the sidebar's spaces go in groups with a name and a color.
- **Usage**: how much of Claude Code's plan limits you have used, at the bottom of the sidebar.
- **Notification cards**: a card at the top right of the Herdr window tells you when an agent finishes or waits for you.
- **Mac notifications**: macOS tells you when an agent finishes or waits for you while you are in another app.
- **To-dos**: a panel on the right of the window keeps a to-do list for each project.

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
- **Git worktrees**: a space opened in a worktree is indented under the space of its main checkout, while that one is open. Unless you name it, it is called by its branch. Worktree names are slightly dimmed and all other names are bold. A line separates the last worktree of a repository from the next space.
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

## Notification cards

When an agent finishes or waits for you, a card appears at the top right of the Herdr window. In the `seasons-lab` layout the `agent-cards` mod draws it in place of Herdr's own notification. The text is in Korean.

| When | What the card shows |
|---|---|
| an agent waits for you | the agent's logo, the space's name, 도움을 주세요 ("please help") with the task, and a 보러 가기 ("go and see") button |
| an agent finished | one line with the space's name and 작업이 끝났습니다 ("the work is done") |

- Clicking a card takes you to its agent.
- `방금` ("just now") or `3분` ("3 minutes") on the right is the time since the notification. Point at the card and an X takes its place. The X only closes the card.
- A card goes away when you look at its agent or the agent starts working again. A card for a finished agent also goes after 20 seconds, counted only while Herdr is in front and the card is in view.
- Cards for agents that wait for you come first. Up to four cards show at a time, and the rest are only counted, as in `외 2개` ("2 more"). They appear as cards when there is room.
- Herdr's notifications that are not about an agent keep their own words.

## Mac notifications

When an agent finishes or waits for you and Herdr is not the active window, a macOS notification appears. It also appears while Herdr is hidden or minimized. The text is in Korean.

| When | Title | Body |
|---|---|---|
| an agent finished | Herdr App finished | (space name) 작업이 끝났습니다. ("the work in this space is done") |
| an agent waits for you | Herdr App needs you | (space name)에 도움을 주세요. ("please help in this space") |

- The first time, macOS asks whether Herdr may send notifications. They appear only if you allow it. The question stays for ten minutes. If you missed it, turn them on in System Settings > Notifications > Herdr.
- Nothing is sent while you are using Herdr. Inside the window you get the [notification cards](#notification-cards), and the sound stays as it is.
- The agents are checked every two seconds, so a notification can come a little late.
- Clicking a notification brings Herdr to the front.
- macOS shows the name and logo of the app that sent a notification. So this mod makes a small notifier app with Herdr's name and logo in `data/away-alert/` of the Herdr home. It uses only commands that come with macOS and copies the logo from your installed Herdr. It is not an official Herdr app.
- To turn it off, turn off Herdr's notifications in System Settings > Notifications.

## To-dos

In the `seasons-lab` layout a `Todo` button sits at the right end of the tab row. It opens a to-do panel on the right of the window, and closes it again. When the panel opens, the add field takes the keyboard so you can type at once. Esc gives the keyboard back to the terminal.

- **One list per project**: the panel shows the list of the project of the space in view. The project is the git repository the space's terminals are in. A space opened in a worktree uses the same list as its main checkout. A space with no terminal in a repository has a list of its own.
- **Add**: type in the field and press Enter. `#project-name` at the very start or the very end files the to-do under that project.
- **Pick a project with `#`**: type `#` at the end and the open projects show under the field. More letters leave only the names that hold them, closed projects included. ↑ ↓ move, Enter or Tab picks. If the list opens while you mean a number, as in `fix #12`, close it with Esc and press Enter.
- **Set a time**: put a start and an end at the very start or the very end, as in `@9-13`. See "Times" below.
- **Finish**: click the circle before a row and it moves down to `Done`. Click the check in `Done` and it moves back up.
- **Edit**: press twice on the text, or once on the time, and a card opens in the row's place with both. Enter in the text field, or a press outside the card, saves. Esc cancels. Saving an emptied text keeps the old one.
- **Remove**: hover a row and × shows at its right. A click removes the to-do at once.
- **All**: shows the to-dos of every list. Those with a time are mixed in the order of the day, with the project's name at the right of each row. Those without one are grouped by project. A to-do added here still goes to the project of the space in view.
- **Done**: shows the five finished most recently. `Show 10 more` adds ten at a time. `Clear` turns into `Clear 12?`, and removes the finished to-dos only when clicked again within 3 seconds. In `All` it removes them from every list.
- **Circle color**: the color the sidebar gives the space that uses the project. With no such space open, the circle is gray.

### Times

A to-do can say from when to when you will do it, on the 24-hour clock.

| Typed | Means |
|---|---|
| `@9-13` | today 09:00–13:00 |
| `@9:30-11` | today 09:30–11:00 |
| `@22-1:30` | today 22:00 to tomorrow 01:30 |

Without the `@`, as in `read pages 15-17`, the numbers stay text. The time that was read shows under the field, and its × leaves `@9-13` as text too. A typed time is always today. For another day, press the clock icon at the right of the field. It opens the start and end, a length and the day. ↑ ↓ in a time field, or dragging an end of the bar, moves by 15 minutes.

The panel has four sections.

- **Today**: today's to-dos, and those that started on an earlier day and are not finished. The strip above them shows the day. Where times overlap the strip is thicker, and a line under it says so: `2 to-dos overlap 16:30–17:00`. Overlaps are allowed.
- **Upcoming**: to-dos from tomorrow on, by day. They show in `Today` once their day comes.
- **Anytime**: to-dos without a time.
- **Done**: finished to-dos.

From its start a row is tinted and shows the time left, `58m left`. Past its end and not finished, it says `late`. Only the display changes, and no notification is sent.

### Key

No key is set. To use one, add a line under `layout:seasons-lab` in `keys.json`. While the tab row is hidden, the key does nothing.

```json
"layout:seasons-lab": {
  "cmd-shift-t": "todo-button.toggle"
}
```

### List files

The lists are Markdown files in `~/.local/share/herdr-todo/`, one per project, named after the project.

```markdown
# herdr-app-config
<!-- project: /Users/me/dev/herdr-app-config -->

- [ ] Describe the to-do panel in the README
- [ ] Write the release notes <!-- at: 2026-12-31 22:00-01:30 -->
- [x] Settle the panel's width <!-- done: 2026-12-30T11:02:00+09:00 -->
```

- The second line says whose list it is: `project: folder` for a repository, `space: id` for a space's own list. You can rename the file.
- A time stands in `at` at the end of the line. The date is the day it starts, and an end earlier than the start is on the next day. Hours and minutes have two digits. In any other form the panel takes the to-do as one without a time and shows the `at` as part of its text.
- You can edit a file in any editor. The panel watches the folder and reads a changed file again.
- The panel changes to-do lines only and leaves every other line alone. Indented lines under a to-do belong to it, and are removed with it.
- The panel writes a file only while it still holds the text the panel read. If the file changed in between, the panel reads it again and makes the same change again. After three tries it posts a notification and leaves the file as it is.

### Limits

- Only spaces on this computer are handled. While a space on another computer is in view, `Other computer` stands in the project tab's place and only `All` is shown. To add a to-do then, name a project with `#project-name`.
- A removed to-do, and the to-dos removed by `Clear`, cannot be brought back.
- A space's project comes from the folders its terminals are in now: the first repository found, in tab order.
- A file the panel cannot read, such as one larger than 1 MiB, shows as an error in the panel. Until it is fixed or moved away, the panel makes no new list file. Lists that already exist still take to-dos.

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

It removes only the files listed in `.herdr-app-config.files` and the notifier app in `data/away-alert/`, after switching to the `main` layout if an installed one is shown. If you connected Claude Code's status line, your own command is back. It leaves:

- your choices in `settings.json`, and `settings.json.bak`
- what Herdr saved: the layout's state in `layouts/.state/`, and `seasons.current` and `seasons.applied` in `shared.json`
- notification cards: `agent-cards.cards` (the cards that were showing) in `shared.json`
- space groups: `space-groups.groups` (the groups), `space-groups.folder` (the default folder) and `space-groups.aside` (the spaces set aside) in `shared.json`, and `data/space-groups/` (which groups are folded, when you saw that an agent finished, and when each space was made)
- to-dos: the list files in `~/.local/share/herdr-todo/`, `todo.opened` in `shared.json` (when the button last opened the panel), and `data/todo/` (the tab you chose, and whether `Upcoming` and `Done` are folded)

## Development

```sh
npm test                       # Node 22 or later; the install-screen tests are skipped without python3
herdr-app check mods/seasons
herdr-app check mods/space-groups
herdr-app check mods/usage
herdr-app check mods/agent-cards
herdr-app check mods/away-alert
herdr-app check mods/todo-button
herdr-app check mods/todo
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
| `mods/agent-cards/cards.js` | decides which cards show and for how long, and the task and time on them |
| `mods/agent-cards/main.js` | takes Herdr's notifications and draws them as cards |
| `mods/away-alert/changes.js` | picks out the agents that finished or wait for you and writes the notification |
| `mods/away-alert/notifier.sh`, `notifier.applescript` | make the app that notifies under Herdr's name and logo |
| `mods/away-alert/main.js` | checks that Herdr is not in front and sends the notification with that app |
| `mods/todo-button/main.js`, `shown.js` | draws the `Todo` button at the right of the tab row, and opens and closes the to-do panel |
| `mods/todo/file.js` | reads a list file's text and makes the new text for one changed to-do |
| `mods/todo/names.js` | names the files, and takes `#project-name` and `@start-end` off what was typed |
| `mods/todo/when.js` | reads and writes days and times |
| `mods/todo/agenda.js` | sorts to-dos into sections and decides what the day's strip shows |
| `mods/todo/timing.js` | decides how the time controls change a time |
| `mods/todo/projects.js` | decides which project's list a space uses |
| `mods/todo/lists.js` | turns the list files into the rows the panel shows |
| `mods/todo/store.js` | writes a file only against the text that was read |
| `mods/todo/strip.js`, `controls.js`, `look.js` | draw the day's strip and the time controls |
| `mods/todo/ink.js` | picks a text color that can be read on its background |
| `mods/todo/main.js` | connects these to Herdr and draws the panel |

- Herdr's native motion (`transition`, `loop`, `spin`) moves the particles. The mod renders only when particles change, about every 1.5 seconds.
- Other mods can read the current season with `shared("seasons.current")`.

## Credits

- The code was written from the documentation Herdr provides (`AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`).
- The idea of drawing effects over the whole window comes from [speardragon/herdr-app-config](https://github.com/speardragon/herdr-app-config): a floating block of no size whose particles overflow it, and the window size read from `window.json`.
- Space groups take their idea from Chrome's tab groups. The list looks and behaves like Herdr's own Spaces list; parts of that mod's code were read to check how it behaves, and none was copied.
- What Claude Code passes to the status line command is read as its [documentation](https://code.claude.com/docs/en/statusline) describes. The shape of ccstatusline's file was learned from its code. None of that code was copied.
- The to-do panel's features were chosen after looking at `over9k-todo` in [herunan/herdr-over9k](https://github.com/herunan/herdr-over9k) (MIT). While designing, that repository's `README.md`, `over9k-todo/RECIPE.md`, `LICENSE`, `preview.png`, `todo-core.js` and `todo-hook.sh` were read. Its panel code, `main.js`, and `todo.sh`, `setup.sh` and `todo-cross.py` were not opened. No code was taken; this one was written new.
- The particle shapes and icons (SVG) were drawn for this repository, except the agents' logos, which are the ones that come with Herdr.

## License

[MIT](LICENSE)

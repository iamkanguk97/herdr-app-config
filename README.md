# herdr-app-config

[English](README.en.md)

[Herdr](https://herdr.dev) 앱을 제 취향대로 꾸미는 설정입니다. 지금은 세 가지 기능이 들어 있습니다.

- **계절**: 계절에 따라 창의 색이 바뀌고 벚꽃잎, 반딧불이, 단풍잎, 눈이 창 위에 떠다닙니다.
- **Space 그룹**: 사이드바의 space를 이름과 색이 있는 그룹으로 묶습니다.
- **사용량**: Claude Code의 한도를 얼마나 썼는지 사이드바 아래에 보여 줍니다.

> 아직 만드는 중입니다. 창 배치, 패널, 키는 앞으로 추가합니다. 지금 들어 있는 `seasons-lab`은 이 기능들을 써 보기 위한 임시 레이아웃이고, 계절 테마의 색은 초안입니다.

## 계절

| 계절 | 달 | 효과 |
|---|---|---|
| 봄 | 3–5월 | 분홍 벚꽃잎이 흔들리며 떨어집니다 |
| 여름 | 6–8월 | 반딧불이가 떠다니며 깜빡입니다 |
| 가을 | 9–11월 | 단풍잎이 돌면서 떨어집니다 |
| 겨울 | 12–2월 | 눈이 내립니다 |

- 계절마다 라이트 테마와 다크 테마가 하나씩 있습니다. 이름은 `seasons-<계절>-<light|dark>`이고 모두 8개입니다.
- 효과는 창 전체 위에 옅게 그려집니다. 터미널 글자 뒤가 아니라 위에 뜨고, 클릭은 그대로 통과합니다.
- Herdr가 활성 창이 아니거나 보이지 않으면 효과는 사라지고 멈춥니다. 돌아오면 다시 시작합니다.

## Space 그룹

`seasons-lab` 레이아웃에서는 Herdr의 기본 Spaces 목록 대신 `space-groups` mod가 목록을 그립니다. Herdr의 기본 Agents 목록은 두지 않았습니다. 에이전트의 상태는 space 이름 앞의 아이콘으로 봅니다.

- **그룹 만들기**: 목록 위의 + 버튼을 누르고 `New group`을 고릅니다. 이름을 쓰고 여섯 가지 색 중 하나를 고릅니다. 나중에 바꾸거나 그룹을 풀려면 그룹 줄을 오른쪽 클릭합니다.
- **space 넣기**: space를 그룹으로 끌어다 놓습니다. space를 오른쪽 클릭해서 `Add to "그룹 이름"`을 골라도 됩니다.
- **그룹에 새 space 만들기**: 그룹 줄을 오른쪽 클릭하고 `New space`나 `New space in folder…`를 고릅니다. 새 space는 그룹의 맨 아래에 들어가고, 접힌 그룹은 펼쳐집니다.
- **접기**: 그룹 줄을 누르면 접히고 다시 누르면 펼쳐집니다. 접힌 그룹에는 space 수가 보입니다. 안에 일하는 중이거나 끝났거나 답을 기다리는 에이전트가 있으면 점도 보입니다.
- **순서 바꾸기**: space나 그룹을 끌어서 옮깁니다. 끄는 동안 Esc를 누르면 취소됩니다.
- **상태 아이콘**: space 이름 앞의 아이콘이 에이전트의 상태를 보여 줍니다. 톱니바퀴는 작업 중, 물음표 말풍선은 답을 기다리는 중, 색 있는 체크 배지는 안 보는 사이에 끝난 것, 회색 체크 배지는 끝난 것을 이미 본 것, Zz는 쉬는 중입니다. 회색 체크 배지는 한 시간 뒤에 Zz로 바뀝니다. 이 시간은 [옵션](#옵션)에서 바꿀 수 있습니다. `>_`는 에이전트 없이 터미널만 있다는 뜻입니다. 에이전트가 여럿이면 가장 급한 상태 하나만 보입니다.
- **git worktree**: worktree에서 연 space는 원래 저장소의 space가 열려 있으면 그 아래에 들여서 보여 줍니다. 이름을 붙이지 않았으면 브랜치 이름으로 보입니다.
- **치워 두기**: 당장 볼 일이 없는 space를 오른쪽 클릭하고 `Set aside`를 고르면 흐려집니다. `Bring back`을 고르거나 그 space의 에이전트에게 새 일을 맡기면 돌아옵니다. 에이전트가 답을 기다리거나 안 보는 사이에 끝났으면 아이콘은 흐려지지 않습니다. 원래 저장소의 space에서 고르면 그 아래 worktree의 space도 함께 바뀝니다. 키를 쓰려면 `keys.json`의 `layout:seasons-lab`에 `"cmd-shift-m": "space-groups.set-aside"`처럼 적습니다. 사이드바를 숨긴 동안에는 이 키가 듣지 않고, 새 일을 맡겨도 돌아오지 않습니다.
- **남은 작업**: space 오른쪽의 `±3`은 커밋하지 않은 파일이 3개, `↑2`는 push하지 않은 커밋이 2개, `↓1`은 가져오지 않은 커밋이 1개라는 뜻입니다. 없으면 나오지 않습니다. 원격이 없는 저장소에서는 `↑`를 세지 않습니다. 30초마다 다시 세므로 조금 늦게 바뀔 수 있습니다.
- **만든 뒤 지난 시간**: 맨 오른쪽의 `5m`, `2h`, `12d`, `3w`는 space를 만든 지 5분, 2시간, 12일, 3주가 지났다는 뜻입니다. 처음 볼 때 남아 있는 가장 오래된 터미널로 알아내서 기억합니다. 이 mod를 쓰기 전이나 사이드바를 숨긴 동안 첫 터미널을 닫은 space는 실제보다 짧게 나올 수 있습니다.
- **자세히 보기**: space에 마우스를 올리면 저장소와 브랜치 이름이 나오고, 위의 두 가지를 말로 풀어 보여 줍니다.

### 새 space를 여는 폴더

+ 버튼을 누르면 나오는 메뉴에서 고릅니다. 목록의 빈 곳을 오른쪽 클릭해도 같은 메뉴가 나옵니다.

| 메뉴 | 하는 일 |
|---|---|
| `New space` | 기본 폴더에서 엽니다. 기본 폴더를 정하지 않았으면 포커스된 터미널의 폴더에서 엽니다 |
| `New space in folder…` | 시스템의 폴더 선택 창에서 고른 폴더로 엽니다 |
| `Set default folder…` | 기본 폴더를 정합니다. 정한 폴더는 `New space` 옆에 보입니다 |

이 메뉴로 만든 새 space는 목록 맨 끝에 들어갑니다. worktree에서 연 space만 원래 저장소의 space 아래로 갑니다. 그룹 줄을 오른쪽 클릭해서 고른 `New space`도 같은 기본 폴더에서 엽니다. 다른 컴퓨터의 그룹이면 그 컴퓨터에 만들고 기본 폴더는 쓰지 않습니다. `cmd-n`은 Herdr의 기본 동작 그대로라서 기본 폴더를 쓰지 않습니다.

## 사용량

`seasons-lab` 레이아웃에서는 `usage` mod가 Spaces 목록 아래에 Claude Code의 한도를 보여 줍니다. 한도마다 이름, 막대, 쓴 비율, 초기화까지 남은 시간이 한 줄에 나옵니다.

- **한도**: `5h`는 5시간 한도, `Week`는 일주일 한도, `Fable`은 Fable 모델에만 걸리는 일주일 한도입니다. 값이 없는 한도는 나오지 않고, 셋 다 없으면 사용량 자체가 보이지 않습니다.
- **세로선**: 막대 위의 세로선은 한도의 기간이 얼마나 지났는지 나타냅니다. 막대가 세로선보다 길면 지난 시간에 비해 많이 쓴 것입니다.
- **색**: 막대와 비율은 75%부터 노란색, 90%부터 빨간색입니다. 다 쓰면 `Claude Code` 옆에 `5h used up`처럼 나옵니다.
- **갱신 시각**: 오른쪽 위의 `2m ago`는 가장 최근 값이 2분 전 것이라는 뜻입니다. 10분이 지나면 이 글자가 노란색으로 바뀝니다. 한도마다 값이 10분보다 오래되면 그 줄만 색이 옅어집니다.
- **자세히 보기**: 줄에 마우스를 올리면 초기화 시각과 지난 기간의 비율도 나옵니다. 색이 옅은 줄에는 언제 값인지도 나옵니다.
- **좁힌 사이드바**: 폭이 200px보다 좁으면 남은 시간이 빠지고, 160px보다 좁으면 아이콘과 `5h` 비율만 나옵니다. 다른 한도가 90% 이상이면 아이콘에 빨간 점이 붙습니다. 사이드바를 숨기면 사용량도 보이지 않습니다.

### 값을 가져오는 곳

| 한도 | 가져오는 곳 | 필요한 것 |
|---|---|---|
| `5h`, `Week` | Claude Code가 상태 줄 명령에 넘겨주는 값 | Claude Code의 상태 줄 연결 |
| `Fable` | [ccstatusline](https://github.com/sirmalloc/ccstatusline)이 저장해 둔 파일 | ccstatusline (선택) |

Fable 한도는 Claude Code가 상태 줄에 넘겨주지 않아서, ccstatusline이 저장해 둔 값이 있을 때만 보여 줍니다. Anthropic 서버에 직접 물으려면 Claude Code의 로그인 토큰을 꺼내 써야 하는데, [공식 문서](https://code.claude.com/docs/en/legal-and-compliance)가 개발자에게 이런 토큰을 모으거나 저장하거나 중간에서 다루지 말라고 해서 그렇게 하지 않습니다. ccstatusline은 이 토큰으로 서버에 묻는 도구이니, 쓸지는 직접 정하시면 됩니다.

**상태 줄 연결**: 설치할 때 `Claude Code's 5h and Week limits` 질문에서 `on`을 고릅니다. 나중에 연결하거나 끊을 수도 있습니다.

```sh
bash ~/.config/herdr-app/mods/usage/connect.sh on
bash ~/.config/herdr-app/mods/usage/connect.sh off
```

- `~/.claude/settings.json`의 상태 줄 명령 앞에 `mods/usage/statusline.sh`를 넣습니다. 원래 명령은 그대로 실행되고 상태 줄의 모양도 같습니다.
- 상태 줄을 쓰지 않았다면 아무것도 출력하지 않는 명령이 들어갑니다. 이때 Claude Code는 `? for shortcuts` 같은 아래쪽 안내 일부를 보여 주지 않습니다.
- 스크립트는 넘겨받은 값에서 한도와 응답에 걸린 시간만 `~/.cache/herdr-app-config/`에 저장합니다. 서버에 접속하지 않고 토큰도 다루지 않습니다.
- 바꾸기 전의 설정은 같은 폴더에 `settings.json.before-herdr-app-config`로 남깁니다. 연결을 끊거나 `uninstall.sh`를 실행하면 원래 명령으로 되돌리고, 이 파일과 저장한 한도를 지웁니다.
- Claude Code는 Pro나 Max 같은 구독 계정에만 이 값을 넘겨줍니다.

**ccstatusline**: 이미 쓰고 있으면 따로 할 일이 없습니다. `usage` mod가 `~/.cache/ccstatusline/usage-<16자리>.json`을 읽기만 합니다. 이 파일에는 `5h`와 `Week`도 있어서, 상태 줄을 연결하지 않아도 세 한도가 나옵니다. 둘 다 있으면 한도마다 더 최근 값을 씁니다. ccstatusline 2.2.34에서 확인했습니다.

ccstatusline은 상태 줄에 `Weekly Fable Usage` 항목이 있으면 이 파일을 약 3분마다 갱신하고, 없으면 드물게 갱신합니다. 그래서 이 항목이 없으면 `Fable` 줄의 색이 자주 옅어집니다.

`usage` mod는 파일을 30초마다 다시 읽습니다. 두 파일 모두 Claude Code를 쓰는 동안에만 갱신되므로, 10분 넘게 쓰지 않으면 모든 줄의 색이 옅어집니다. Claude Code의 설정 폴더(`CLAUDE_CONFIG_DIR`)를 여러 개 쓰면 마지막에 갱신된 쪽의 값이 나옵니다. 상태 줄은 설치할 때의 `CLAUDE_CONFIG_DIR` 폴더에만 연결하니, 제거할 때도 같은 값을 주어야 합니다.

## 설치

Herdr 앱이 있어야 합니다. Herdr 0.1.21, macOS에서 확인했습니다. Linux에서는 설치 스크립트의 테스트만 돌려 보았고 Herdr 앱에서 써 보지는 않았습니다. Windows는 지원하지 않습니다.

```sh
git clone https://github.com/iamkanguk97/herdr-app-config.git
cd herdr-app-config
./install.sh
```

저장소를 받지 않고 설치할 수도 있습니다.

```sh
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/install.sh | bash
```

설치 스크립트가 하는 일입니다.

- `layouts/`, `mods/`, `themes/`의 파일을 Herdr 홈에 복사합니다. Herdr 홈은 `~/.config/herdr-app`이고 `HERDR_APP_HOME`으로 바꿀 수 있습니다.
- 이 스크립트가 설치하지 않은 파일은 덮어쓰지 않습니다. 같은 이름의 다른 파일이 이미 있으면 아무것도 바꾸지 않고 멈춥니다.
- 설치한 파일의 목록을 Herdr 홈의 `.herdr-app-config.files`에 적어 둡니다. 다시 실행하면 그 목록의 파일만 새 버전으로 바꿉니다.
- 복사하기 전에 mod가 설치된 Herdr에서 `herdr-app check`를 통과하는지 확인합니다.
- 옵션을 하나씩 묻습니다. ↑↓로 고르고 Enter로 정합니다. 처음에 가리키는 항목이 지금 값이고, 옮기지 않고 Enter를 누르면 그 옵션은 그대로 둡니다. 바꾼 값만 `settings.json`의 `layouts.<레이아웃>.<옵션>`에 쓰고, 쓰기 전의 파일을 `settings.json.bak`으로 남깁니다.
- Claude Code의 설정 폴더가 있으면 상태 줄을 연결할지 마지막에 묻습니다. `on`을 고르지 않으면 Claude Code의 설정은 건드리지 않습니다. 하는 일은 [값을 가져오는 곳](#값을-가져오는-곳)에 적었습니다.
- 끝나면 설치한 레이아웃으로 바꿉니다. 쓰던 레이아웃은 그대로 있고 Settings > Look에서 다시 고를 수 있습니다.
- `keys.json`은 건드리지 않습니다.

옵션을 플래그로 줄 수도 있습니다. `--yes`를 주면 아무것도 묻지 않습니다.

```sh
./install.sh --season winter --effects light --season-colors off --yes
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/install.sh | bash -s -- --effects light --yes
```

옵션을 묻고 저장하려면 `python3`, `node`, `jq` 중 하나가 있어야 합니다. 셋 다 없으면 묻지 않으니 설치한 뒤 Settings > Look에서 고르면 됩니다.

## 옵션

Herdr의 Settings(`cmd-,`) > Look 맨 위에 있는 레이아웃 카드에서 고릅니다. 고르면 바로 적용됩니다.

| 옵션 | 설치 플래그 | 값 | 기본값 |
|---|---|---|---|
| Season | `--season` | `auto`, `spring`, `summer`, `autumn`, `winter` | `auto` |
| Seasonal colors | `--season-colors` | `on`, `off` | `on` |
| Seasonal effect | `--effects` | `off`, `light`, `normal`, `heavy` | `off` |
| Finished mark | `--finished-mark` | `off`, `30m`, `1h` | `1h` |

- **Season**: 어느 계절로 보일지 고릅니다. `auto`는 컴퓨터 시계의 달을 따르고 한 시간마다 확인합니다.
- **Seasonal colors**: 켜면 계절이 바뀔 때 그 계절의 라이트 테마와 다크 테마를 적용합니다. 끄면 켜기 전에 쓰던 테마로 돌려놓습니다. 켜 둔 동안 직접 바꾼 쪽은 그대로 둡니다.
- **Seasonal effect**: 창 위에 떠다니는 양입니다. `light`는 `normal`의 절반, `heavy`는 두 배입니다. 아래의 비용 때문에 기본값은 `off`입니다.
- **Finished mark**: 에이전트가 끝난 것을 본 뒤 회색 체크 배지를 얼마나 남겨 둘지 고릅니다. `off`면 보는 즉시 Zz로 바뀝니다. 사이드바를 숨긴 동안 본 것은 언제 봤는지 알 수 없어서 에이전트가 끝난 시각부터 셉니다.

## 계절 효과의 비용

효과가 움직이는 동안 Herdr는 창 전체를 초당 약 30번 다시 그립니다. 그만큼 CPU와 배터리를 씁니다.

제 환경에서 잰 Herdr 프로세스의 값입니다. MacBook Pro (M1 Pro), Herdr 0.1.21, 약 1512×949 크기의 창에서 다른 앱도 쓰면서 40초씩 쟀습니다. CPU는 한 코어가 100%이고, 에너지 영향은 Activity Monitor에 나오는 값입니다. 환경이 다르면 값도 달라집니다.

| Seasonal effect | CPU (%) | 에너지 영향 |
|---|---|---|
| Off | 10 | 9 |
| Light, 겨울 | 재지 않음 | 25–27 |
| Normal, 겨울 | 37 | 28–31 |
| Heavy, 겨울 | 재지 않음 | 32–36 |
| Normal, 여름 | 28 | 24 |

- 비용의 대부분은 창을 다시 그리는 일 자체입니다. 같은 창에서 눈을 39개에서 224개로 늘렸을 때 CPU는 약 4%p 늘었습니다.
- Off로 두거나, Herdr가 활성 창이 아니거나, 다른 레이아웃으로 바꾸면 CPU는 Off 수준으로 돌아옵니다.

## 제거

```sh
./uninstall.sh
```

저장소가 없으면 이렇게 합니다.

```sh
curl -fsSL https://raw.githubusercontent.com/iamkanguk97/herdr-app-config/main/uninstall.sh | bash
```

`.herdr-app-config.files`에 적힌 파일만 지웁니다. 설치한 레이아웃을 보고 있었다면 먼저 `main` 레이아웃으로 바꿉니다. Claude Code의 상태 줄을 연결했다면 원래 명령으로 되돌립니다. 다음은 그대로 둡니다.

- `settings.json`에 저장된 선택과 `settings.json.bak`
- Herdr가 저장해 둔 상태: `layouts/.state/`의 레이아웃 상태, `shared.json`의 `seasons.current`와 `seasons.applied`
- Space 그룹: `shared.json`의 `space-groups.groups`(그룹), `space-groups.folder`(기본 폴더), `space-groups.aside`(치워 둔 space), `data/space-groups/`(접어 둔 그룹, 끝난 것을 본 시각, space를 만든 시각)

## 개발

```sh
npm test                       # Node 22 이상. 설치 화면 테스트는 python3가 없으면 건너뜁니다
herdr-app check mods/seasons
herdr-app check mods/space-groups
herdr-app check mods/usage
./install.sh --yes             # 고친 파일을 Herdr 홈에 반영
```

| 파일 | 하는 일 |
|---|---|
| `mods/seasons/season.js` | 옵션과 날짜로 계절을 정합니다 |
| `mods/seasons/theme.js` | Seasonal colors를 켜고 끌 때 적용할 테마를 정합니다 |
| `mods/seasons/field.js` | 입자를 어디에 두고 언제 내보내고 다시 들일지 정합니다 |
| `mods/seasons/effects/` | 계절별 모양, 색, 움직임 값 |
| `mods/seasons/main.js` | 위의 것들을 Herdr에 연결하고 입자를 그립니다 |
| `mods/space-groups/groups.js` | 그룹을 만들고 고칩니다 |
| `mods/space-groups/order.js` | space를 보여 줄 순서를 정하고 Herdr의 순서를 거기에 맞춥니다 |
| `mods/space-groups/drop.js` | 끌어다 놓은 것이 어디로 가는지, 빈 그룹이 어디에 남는지 정합니다 |
| `mods/space-groups/git.js`, `asking.js` | 저장소, worktree, 브랜치, 남은 작업을 git에 묻습니다 |
| `mods/space-groups/aside.js` | 치워 둔 space를 기억하고 언제 되돌릴지 정합니다 |
| `mods/space-groups/created.js` | space를 만든 시각을 기억하고 지난 시간을 글자로 바꿉니다 |
| `mods/space-groups/finished.js` | 끝난 것을 언제 봤는지 기억하고 회색 체크 배지를 언제까지 보일지 정합니다 |
| `mods/space-groups/rows.js`, `view.js`, `menu.js`, `fold.js`, `colors.js` | 목록의 줄, 표시, 메뉴, 접힘, 색을 정합니다 |
| `mods/space-groups/main.js` | 위의 것들을 Herdr에 연결하고 목록을 그립니다 |
| `mods/usage/statusline.sh` | Claude Code가 상태 줄 명령에 넘겨주는 한도를 파일에 저장합니다 |
| `mods/usage/connect.sh` | 위 스크립트를 Claude Code의 상태 줄 명령에 넣고 뺍니다 |
| `mods/usage/claude.js` | 위의 파일과 ccstatusline의 파일을 한도 목록으로 바꿉니다. 두 파일의 모양은 여기서만 다룹니다 |
| `mods/usage/limits.js`, `words.js`, `view.js` | 한도의 단계, 글자, 상태마다 보일 값과 블록의 높이를 정합니다 |
| `mods/usage/main.js` | 파일을 읽고 한도를 그립니다 |

- 움직임은 Herdr의 native 모션(`transition`, `loop`, `spin`)이 맡습니다. mod는 입자가 바뀔 때만, 약 1.5초마다 다시 그립니다.
- 현재 계절은 다른 mod가 `shared("seasons.current")`로 읽을 수 있습니다.

## 출처

- 코드는 Herdr가 제공하는 문서(`AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`)를 보고 새로 썼습니다.
- 창 전체 위에 효과를 띄우는 아이디어는 [speardragon/herdr-app-config](https://github.com/speardragon/herdr-app-config)에서 얻었습니다. 크기가 0인 floating block에서 입자를 넘치게 그리고, `window.json`에서 창 크기를 읽는 방법입니다.
- Space 그룹은 Chrome의 탭 그룹에서 아이디어를 얻었습니다. 목록의 모양과 동작은 Herdr의 기본 Spaces 목록을 따랐습니다. 동작을 확인하려고 기본 mod의 코드 일부를 읽었지만 복사하지는 않았습니다.
- Claude Code가 상태 줄 명령에 넘겨주는 값은 [공식 문서](https://code.claude.com/docs/en/statusline)를 보고 읽습니다. ccstatusline이 저장하는 파일의 모양은 ccstatusline의 코드를 읽고 알아냈습니다. 코드를 복사하지는 않았습니다.
- 입자 모양과 아이콘(SVG)은 이 저장소를 위해 직접 그렸습니다. Claude Code 아이콘만 Herdr에 들어 있는 것을 씁니다.

## 라이선스

[MIT](LICENSE)

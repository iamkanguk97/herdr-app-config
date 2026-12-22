# herdr-app-config

[English](README.en.md)

[Herdr](https://herdr.dev) 앱을 제 취향대로 꾸미는 설정입니다. 지금은 **계절** 기능이 들어 있습니다. 계절에 따라 창의 색이 바뀌고, 벚꽃잎, 반딧불이, 단풍잎, 눈이 창 위에 떠다닙니다.

> 아직 만드는 중입니다. 창 배치, 패널, 키는 앞으로 추가합니다. 지금 들어 있는 `seasons-lab`은 계절 옵션을 써 보기 위한 임시 레이아웃이고, 계절 테마의 색은 초안입니다.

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

- **Season**: 어느 계절로 보일지 고릅니다. `auto`는 컴퓨터 시계의 달을 따르고 한 시간마다 확인합니다.
- **Seasonal colors**: 켜면 계절이 바뀔 때 그 계절의 라이트 테마와 다크 테마를 적용합니다. 끄면 켜기 전에 쓰던 테마로 돌려놓습니다. 켜 둔 동안 직접 바꾼 쪽은 그대로 둡니다.
- **Seasonal effect**: 창 위에 떠다니는 양입니다. `light`는 `normal`의 절반, `heavy`는 두 배입니다. 아래의 비용 때문에 기본값은 `off`입니다.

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

`.herdr-app-config.files`에 적힌 파일만 지웁니다. 설치한 레이아웃을 보고 있었다면 먼저 `main` 레이아웃으로 바꿉니다. 다음은 그대로 둡니다.

- `settings.json`에 저장된 선택과 `settings.json.bak`
- Herdr가 저장해 둔 상태: `layouts/.state/`의 레이아웃 상태, `shared.json`의 `seasons.current`와 `seasons.applied`

## 개발

```sh
npm test                       # Node 22 이상. 설치 화면 테스트는 python3가 없으면 건너뜁니다
herdr-app check mods/seasons
./install.sh --yes             # 고친 파일을 Herdr 홈에 반영
```

| 파일 | 하는 일 |
|---|---|
| `mods/seasons/season.js` | 옵션과 날짜로 계절을 정합니다 |
| `mods/seasons/theme.js` | Seasonal colors를 켜고 끌 때 적용할 테마를 정합니다 |
| `mods/seasons/field.js` | 입자를 어디에 두고 언제 내보내고 다시 들일지 정합니다 |
| `mods/seasons/effects/` | 계절별 모양, 색, 움직임 값 |
| `mods/seasons/main.js` | 위의 것들을 Herdr에 연결하고 입자를 그립니다 |

- 움직임은 Herdr의 native 모션(`transition`, `loop`, `spin`)이 맡습니다. mod는 입자가 바뀔 때만, 약 1.5초마다 다시 그립니다.
- 현재 계절은 다른 mod가 `shared("seasons.current")`로 읽을 수 있습니다.

## 출처

- 코드는 Herdr가 제공하는 문서(`AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`)를 보고 새로 썼습니다.
- 창 전체 위에 효과를 띄우는 아이디어는 [speardragon/herdr-app-config](https://github.com/speardragon/herdr-app-config)에서 얻었습니다. 크기가 0인 floating block에서 입자를 넘치게 그리고, `window.json`에서 창 크기를 읽는 방법입니다.
- 입자 모양(SVG)은 이 저장소를 위해 직접 그렸습니다.

## 라이선스

[MIT](LICENSE)

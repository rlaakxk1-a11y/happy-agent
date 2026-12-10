# MATA AI 2.0 개발 인계

## 현재 상태 — 2026-12-10 UTC

이번 작업은 Happy에서 Orca로 개발 기반을 전환하는 단계다. 별도 복제·브랜치·독립 실행 환경과 실제 빌드를 완료했다. 기존 Happy의 라우터·기억 모듈을 Orca 실행 경로에 이식한 단계는 아니다. 사용자 요청으로 추가 개발·추가 테스트를 중단하고 저장/인계만 수행했다. 다음 작업에서 이미 있는 Orca 기능과 아래 연결 지점을 재사용한다.

- 새 소스: `/workspace/mata-ai-2/orca`, 로컬 브랜치 `mata-ai-2/work`.
- 상류: `https://github.com/stablyai/orca`, 정식 릴리스 `v1.4.304`, 소스 커밋 `4bc25c26e6925c18d440acee96522eb1917e4468`.
- GitHub 보존 브랜치는 이 정식 버전의 전체 소스 스냅샷을 첫 커밋으로 가져온 뒤 MATA 변경을 얹은 이력이다. 최초 shallow clone의 과거 객체 누락으로 직접 푸시가 거절되어, 전체 상류 Git 이력 대신 같은 소스 tree를 보존하는 방식으로 저장했다. 상류의 원래 커밋·태그·라이선스는 위 기록과 provenance 파일로 추적한다. 이전 shallow 개발 이력은 로컬 `mata-ai-2/upstream-checkpoint` ref에도 보존한다.
- MIT, Copyright (c) 2026 Lovecast Inc. 원문 보존. `config/mata-ai-upstream.json`에 출처 기록.
- `upstream` 원격은 읽기용이며 push URL은 `disabled://user-approval-required`다. 사용자가 이번 저장 목적의 GitHub 푸시를 명시 승인했다. 저장 대상은 `https://github.com/rlaakxk1-a11y/happy-agent`의 `mata-ai-2/work`이며 Happy 원본은 같은 저장소의 `work`에 보존한다. 상류 Orca에 푸시하지 않고 게시·설치 패키지 배포도 하지 않는다.
- 이전 MATA `/workspace/happy-agent`, `work`, 기준 HEAD `94509ac177251e8ddfc93ff3b7e178f4d29b50c0`는 덮어쓰거나 정리하지 않았다. 미커밋 소스와 최신 인계를 보존한 커밋은 `e864d23eb8f85d805d4c8f950491679532735039`이며 GitHub `work`에 푸시했다.

## 이전 개발 보존

백업: `/workspace/mata-ai-2/backups/happy-agent-20261210T205037Z`.

- `repository.bundle`: 모든 로컬 Git ref, bundle 검증 완료.
- `working-source.tar.gz`: 수정·미추적 소스·개발 문서 포함. 재생성 가능한 node_modules와 `.local` 도구 캐시는 제외했다.
- `tracked-changes.patch`, `staged-changes.patch`, `status.porcelain`, `untracked-files.list`.
- `source-manifest.json`, `SHA256SUMS.json`, `BACKUP_INFO.json`.

백업 소스 14,245개 항목을 해시/링크 기준으로 확인했다. 독립 환경 구축 후 원본 소스를 다시 비교한 결과 변경 0개, 원본 Git 상태 동일이다. 결과는 `/workspace/mata-ai-2/work/preservation-verification.json`에 있다. 백업 폴더는 private 권한이며 인증 정보가 있을 수 있으므로 공개 저장소에 넣지 않는다.

## 실제 코드 변경

- 앱 이름 `MATA AI`, 패키지명 `mata-ai`, 앱 ID `io.mata.ai.desktop`, 자체 링크 `mata-ai://`.
- `config/scripts/mata-ai/launch.mjs`가 기존 Electron 개발/preview 런처, CLI, 소스 빌드 Orcad를 호출한다. 전역 `orca-dev` 설치를 제거하고 `mata-ai`, `mata-ai-dev` bin을 분리했다.
- 기본 데이터 루트는 `~/.mata-ai`. `MATA_AI_DATA_ROOT`로 지정 가능하다. `home/`과 `profile/`을 분리하고 HOME/USERPROFILE/XDG 및 Electron home, CLI·서버 profile 변수를 함께 지정한다. 공식 계정은 새 프로필에서 로그인한다. 기존 Orca 인증 파일을 복사하지 않는다.
- 한국어 UI 카탈로그를 그대로 사용하고 새 프로필 기본 언어만 한국어로 바꿨다.
- 기존 딥링크 파서에 MATA 스킴을 연결했다. 상류 내부 프로토콜·IPC·기능명은 호환성을 위해 일괄 변경하지 않았다.
- 상류 자동 업데이트 적용과 게시 설정을 차단했다. 상류 패키지로 되돌아가는 자동 업데이트를 피한다.
- CLI 산출물 검증기는 MATA bin과 기존 Orca fixture를 모두 처리한다.
- 개발 문서는 `.gitignore` 예외로 버전 관리 대상에 포함했다.

설치 패키지 직접 실행·삭제·원격/WSL 보조 폴더와 모바일 네이티브 ID는 아직 배포 검증 대상이다. 현재 지원 경로는 격리 런처다. 기본 Orca 실행 경로를 그대로 쓰는 일부 상류 진단/개발 스크립트를 배포 명령으로 사용하지 않는다.

## 실행 방법

저장소의 고정 pnpm을 사용한다. 이 환경의 Corepack은 다음 위치에 설치되어 있다.

```sh
export NODE_USE_ENV_PROXY=1
export COREPACK_HOME=/workspace/mata-ai-2/tooling/corepack
export XDG_CACHE_HOME=/workspace/mata-ai-2/tooling/cache
export XDG_DATA_HOME=/workspace/mata-ai-2/tooling/data
export ORCA_BACKGROUND_LAUNCH=1
```

`node /opt/codex/runtimes/codex-primary-runtime/dependencies/node/lib/node_modules/corepack/dist/corepack.js pnpm <명령>`으로 실행했다. 저장소의 global virtual store 설정을 중간에 바꾸면 불필요한 재설치가 발생하므로 유지한다. 모바일 설치 시 ignore-scripts를 썼다면 기존 `pnpm -C mobile run postinstall`로 KaTeX/터미널 CSS 자산을 먼저 생성한다.

```sh
pnpm build:cli
pnpm build:electron-vite
pnpm build:mobile-web
pnpm build:orcad
MATA_AI_DATA_ROOT=/workspace/mata-ai-2/runtime node config/scripts/mata-ai/cli.mjs --version
MATA_AI_DATA_ROOT=/workspace/mata-ai-2/runtime pnpm start
MATA_AI_DATA_ROOT=/workspace/mata-ai-2/runtime pnpm mata:server -- --bind 127.0.0.1 --port 0 --refuse-public --no-pairing --json
```

`mata:server`는 현재 소스에서 만든 `out/orcad/orcad.js`와 상류가 해시로 검증하는 고정 Node runtime을 사용한다. 별도 상류 배포 서버를 내려받아 실행 성공으로 대신하지 않는다.

## 검증 결과와 한계

실제 실행/빌드:

- frozen lock 의존성 설치, CLI 빌드·bin 검증 성공.
- Electron main/preload/renderer 빌드 및 production seam 검증 성공.
- 모바일 웹 22 routes / 232 assets 빌드·manifest 검증 성공.
- 소스 Orcad 및 native node-pty 빌드 성공. Electron import가 없는 서버 bundle 검증 성공.
- MATA CLI `--version`: `1.4.304`. `--help` 실행 성공. 일부 명령 도움말은 원래 Orca 명칭을 유지한다.
- 독립 profile의 실제 로컬 서버 기동 성공. SQLite authority 선택, terminal daemon live, PTY spawn 자체 점검 healthy.
- 별도 CLI `status --json`으로 서버에 연결: `ok=true`, `running=true`, `state=ready`, `reachable=true`. 테스트 후 SIGTERM으로 서버 종료했다.
- 변경 범위 최종 검사 `pnpm check:changed --base=HEAD`에서 format과 agent-status-map 검사는 통과했다. 런처의 import.meta.dirname 권장 1건과 curly 괄호 3건이 보고됐다. 저장 전 이 스타일만 정리했으며 기능 변경은 없다. 사용자 중단 요청으로 진행 중인 typecheck/선택 테스트를 SIGTERM 종료했다(143). 따라서 gate 전체 통과나 잔여 테스트 성공으로 보고하지 않는다. 상세 로그는 `/workspace/mata-ai-2/work/check-changed.log`다. 추가 테스트는 실행하지 않았다.

환경 제한:

- Electron 화면 실행은 `chrome-sandbox`가 root 소유/mode 4755여야 한다는 오류로 중단됐다. `--no-sandbox` 사용이나 권한 우회는 하지 않았다. 그래픽 UI 성공으로 보고하지 않는다.
- 서버는 loopback만 열고 pairing을 만들지 않았다. 서버 상태에 `browser_unavailable`이 명시된다. 현재 호스트에 브라우저 backend가 설정되지 않아 PC/브라우저 동작을 검증하지 않았다.
- 실제 계정 로그인, 유료 모델 호출, 모바일 연결, PC 조작, ChatGPT 웹 로그인은 실행하지 않았다. 모의 제공사 결과를 실제 성공으로 대체하지 않았다.
- Headless 자격 증명 보호는 상류의 machine ID + private 파일 키 방식이다. GUI secure storage와 같은 보안 수준이라고 주장하지 않는다. 이번 실행에는 실제 계정 자격 증명을 넣지 않았다.

모든 상세 로그: `/workspace/mata-ai-2/work/`. 기존 빌드 산출물이 있으므로 문서 수정만으로 같은 빌드를 반복하지 않는다.

## 저장 전 민감정보 확인

Happy/Orca 게시 대상 변경분을 각각 Gitleaks 8.30.1로 검사해 탐지 0건이었다. 도구 배포 파일은 공식 체크섬을 확인했다. staged 파일명에 인증 토큰 파일·API 키 파일·실제 SQLite DB·대화 내보내기 파일은 없었다. 추가 개인정보 패턴 후보는 기존 API 예제 경로 및 Linuxbrew 설치 경로로 확인했다. 실제 runtime profile과 백업·로그는 게시 대상에서 제외한다. 새 커밋 작성자 주소는 GitHub noreply를 사용한다. 기존 공개 상류 Git 이력의 작성자·저작권 정보까지 제거했다는 뜻은 아니다. 새 계정에서는 공식 로그인을 다시 수행한다.

## 기존 기능의 연결 지점

이전 소스는 `/workspace/happy-agent/packages/happy-agent-modules/sources/personalRouter/`다. 순수 계산/파서는 재사용하고 Happy Agent hooks/AgentKV는 Orca의 저장·세션 이벤트에 맞춘 얇은 어댑터로 바꾼다. 전체 Happy 런타임이나 중복 DB를 추가하지 않는다.

| 기능      | 이전 구현                                                                               | Orca 연결 지점                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 자동 선택 | `personalRouter.ts`의 classifyTask/chooseRoute                                          | `native-chat/agent-model-catalog/`, `agent-session-wire/operations/structured-agent-session-send-preparation.ts`                               |
| 경험      | `experience.ts`, `experienceStore.ts`, `usageCapture.ts`, `PersonalExperienceModule.ts` | `usage/usage-store.ts`, `usage/worktree-attribution/`, `native-chat/agent-session-wire/observations/`                                          |
| 공통 기억 | `memoryRequest.ts`, `PersonalMemoryModule.ts`                                           | `ai-vault/`, `ai-vault-search/`, `persistence/profile-state/`                                                                                  |
| 기록/인계 | `PersonalTaskRecordModule.ts`, `sharedContext.ts`, `integrationPolicy.ts`               | `ai-vault/session-handoff-snapshot.ts`, `agent-session-wire/operations/structured-agent-session-provider-handoff.ts` 및 provider-switch-commit |
| 가져오기  | `chatgptImport.ts`, `importChatGPTTool.ts`                                              | `ai-vault/parsing/`, `ai-vault/structured-sessions/`, `ai-vault-search/indexing/`                                                              |

위 Orca 경로는 `src/main/` 기준이다. 더 자세한 단계와 정책은 같은 폴더의 DEVELOPMENT_PLAN.md에 있다. `src/main/memory/`는 장기 기억이 아니라 RAM 지표다.

## 다음 미완료 업무

마지막 수정 위치는 `config/scripts/mata-ai/launch.mjs`, 앱 네임스페이스/기본 한국어 설정과 이 인계 문서다. 기존 Happy의 이식 대상 소스는 같은 저장소 `work` 브랜치의 `packages/happy-agent-modules/sources/personalRouter/`에서 가져온다. 새 계정에서는 두 브랜치를 별도 폴더에 clone한다. 로컬 절대 경로는 이전 환경의 위치일 뿐 재개에 필수인 서버 경로가 아니다. GitHub에는 소스·설정·테스트·문서만 보존하며 의존성/빌드 캐시·실제 runtime profile·인증 파일·백업 원본은 포함하지 않는다.

1. 공식 계정·구독 전용 실행 가능성을 먼저 확인하고, 자동 선택에서 유료 API fallback을 금지하는 어댑터를 추가한다. 이번 작업의 빌드는 AI 호출이 없었지만 상류 앱 전체의 과금 경로를 제거한 것은 아니다.
2. 실제 `https://chatgpt.com`을 기본 대화로 쓸 공식 로그인 검증을 진행한다. 시스템 브라우저를 기본으로 검토하고 인앱 로그인 허용 여부를 확인한다. Codex 작업용 채팅을 일반 Chat으로 대체 표기하지 않는다. Sign in with ChatGPT는 앱 등록/지원 범위가 별개이며 웹 세션 조작 API로 해석하지 않는다.
3. 기존 모델 선택/경험 어댑터를 실제 send·completion·usage 경로에 연결한다. 실제 결과와 평가를 구분하고 별도 AI 분류 호출을 만들지 않는다.
4. 기억/가져오기 범위를 일반·프로젝트·임시·미확인으로 명시한다. 일반 기억은 기본 공유, 직접 기억 요청 우선, 프로젝트는 해당 프로젝트, 직접 공유만 공통 등록, 임시·미확인 제외라는 기존 합의를 유지한다.
5. 기존 handoff/bot/협업 경로에 필요한 업무 기록·결과물 참조만 전달하고 요청 ID/내용 해시로 중복을 막는다. MD는 요청/인계 필요 시에만 생성한다.
6. 배포 전 별도 데스크톱/모바일 인증 등록·서명·저장 경계를 검증한다. 기존 Orca의 OAuth client, relay 서비스와 인증을 포크가 독립적으로 사용할 수 있다고 가정하지 않는다.

사소한 구현은 이미 승인된 범위에서 진행한다. 추가 비용·보안 약화·중대한 설계 변경이 필요하면 원인과 대안을 구체적으로 알린다. 원본 수정·삭제 및 원격 푸시는 하지 않는다.

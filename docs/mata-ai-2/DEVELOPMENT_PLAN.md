# MATA AI 2.0 개발 계획

## 기준

- 기반은 Orca 정식 릴리스 `v1.4.304`, 커밋 `4bc25c26e6925c18d440acee96522eb1917e4468`이다. `main`의 미출시 변경을 기준으로 삼지 않는다.
- MIT 라이선스와 Lovecast Inc. 저작권 고지를 보존한다. 번들에 포함된 외부 구성요소의 개별 라이선스도 배포 시 유지한다.
- 기존 MATA `work`의 기준 커밋은 `94509ac177251e8ddfc93ff3b7e178f4d29b50c0`이다. 미커밋 수정·신규 파일을 포함한 별도 백업과 해시 목록을 먼저 만들었다.
- Orca의 계정·모델·세션·사용량·도구·브라우저·봇·모바일을 기본 구현으로 사용한다. Happy 서버나 에이전트 루프를 Orca 내부에 중복 설치하지 않는다.
- 기존 구독 이외의 과금과 API 키 자동 대체를 금지한다. 새 자동화 경로는 실제 계정 권한·구독 범위를 확인한 경로만 사용한다. 비공식 구독 인증 우회와 브라우저 쿠키 추출을 구현하지 않는다.

## 이번 단계의 독립 개발 공간

소스는 `/workspace/mata-ai-2/orca`, 브랜치는 `mata-ai-2/work`이다. 원본 저장소와 이전 MATA 폴더를 보존한다. `upstream`의 push URL은 로컬에서 차단했다. 원격 배포와 푸시는 별도 사용자 지시 후 진행한다.

앱 표시명은 `MATA AI`, desktop app ID는 `io.mata.ai.desktop`, 자체 프로토콜은 `mata-ai`다. 한국어 카탈로그를 유지하며 신규 프로필 기본 언어를 한국어로 설정했다. 기본 실행 명령은 격리 런처를 사용한다.

- `pnpm dev`, `pnpm start`, `pnpm mata:dev`, `pnpm mata:start`
- `pnpm mata:cli -- --version` 또는 `node config/scripts/mata-ai/cli.mjs --version`

런처의 기본 루트는 사용자 홈 아래 `.mata-ai`이며, `MATA_AI_DATA_ROOT`로 다른 절대 경로를 지정할 수 있다. 프로세스 홈은 `<root>/home`, 앱 프로필은 `<root>/profile`이다. 원래 `.orca` 보조 파일도 이 격리된 프로세스 홈 안에서 만들어지므로 기존 Orca 홈과 섞이지 않는다. 계정 설정은 이 독립 프로필에서 공식 로그인으로 구성한다. 개발 CLI의 전역 설치를 제거하고 상류 Orca 자동 업데이트가 이 앱에 적용되지 않게 했다.

현재 단계의 지원 실행 경로는 이 런처다. 설치 패키지를 배포하기 전에 직접 실행·설치·삭제·업데이트 경로와 원격/WSL의 보조 저장 경로를 별도로 감사한다. 모바일 네이티브 앱의 독립 bundle ID와 OAuth callback 등록은 모바일 배포 단계에서 검증한다.

## 재사용과 연결 위치

| 기존 MATA 기능           | Orca에서 먼저 재사용할 위치                                                                                                                                                                              | 추가할 최소 부분                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 자동 모델 선택           | `src/main/native-chat/agent-model-catalog/`, `src/main/native-chat/agent-session-wire/operations/structured-agent-session-send-preparation.ts`                                                           | 계정·모델 목록과 실제 사용량을 기존 `chooseRoute` 입력으로 변환하는 어댑터                |
| 경험 수집·학습           | `src/main/usage/usage-store.ts`, `src/main/usage/worktree-attribution/`, `src/main/native-chat/agent-session-wire/observations/`                                                                         | 기존 이벤트 ID 기준 중복 방지, 사용자 평가/검증/실행 결과 구분, 새 업무 선택 시 근거 조회 |
| 공통 기억                | `src/main/ai-vault/`, `src/main/ai-vault-search/`, `src/main/persistence/profile-state/`                                                                                                                 | 일반·프로젝트·임시·미확인 범위의 명시적 분리와 bounded 검색                               |
| 업무 인계                | `src/main/native-chat/agent-session-wire/operations/structured-agent-session-provider-handoff.ts`, `structured-agent-session-provider-switch-commit.ts`, `src/main/ai-vault/session-handoff-snapshot.ts` | 필요한 기록·결과물 참조의 작은 투영과 수신자별 해시 영수증                                |
| ChatGPT 가져오기         | `src/main/ai-vault/parsing/`, `src/main/ai-vault/structured-sessions/`, `src/main/ai-vault-search/indexing/`                                                                                             | 기존 ZIP/JSON 파서의 순수 로직을 재사용하는 외부 원본 어댑터                              |
| PC·브라우저·MCP·플러그인 | `src/main/browser/`, `src/main/mcp-servers/`, `src/main/plugins/`, `src/main/skills/`, `src/cli/`                                                                                                        | 기존 기능 호출과 상태 안내. 별도 브라우저 제어 시스템을 만들지 않는다.                    |
| 봇·지원 업무·모바일      | `src/main/bots/`, `src/main/orcad/`, `src/shared/remote-runtime/`, `mobile/`                                                                                                                             | 기존 워커·권한·페어링 계약을 유지하는 MATA 부가 설정                                      |

기존 소스는 `/workspace/happy-agent/packages/happy-agent-modules/sources/personalRouter/`와 이전 DEVELOPMENT_HANDOFF.md에서 확인한다. `personalRouter.ts`, `experience.ts`, `memoryRequest.ts`, `chatgptImport.ts`는 비교적 독립적인 계산·파서 로직이다. `PersonalMemoryModule`, `PersonalTaskRecordModule`, `PersonalExperienceModule`의 Happy Agent hooks/AgentKV는 직접 이식할 수 없다. Orca의 기존 프로필 DB·세션 저널·라이프사이클에 맞춘 작은 어댑터로 교체한다. TypeBox·libsql·Happy 패키지를 코드 복사를 위해 추가하지 않고 Orca의 Zod·기존 DB 경계를 재사용한다.

`src/main/memory/`는 프로세스 RAM 측정 코드이므로 사용자 장기 기억 저장소로 사용하지 않는다. Orca AI Vault에 일반/임시 구분이 이미 있다고 가정하지 않는다. 미확인 과거 이력을 자동으로 공통 기억으로 승격하지 않는다.

## 구현 순서와 완료 기준

1. **기반 고정 및 안전 실행** — 별도 소스·브랜치·백업·네임스페이스와 빌드/실행 결과를 남긴다. 현재 환경의 그래픽 sandbox 제약과 필요한 네이티브/모바일 자산을 명시한다.
2. **구독 전용 정책과 기본 ChatGPT 웹** — Orca의 공식 계정 로그인 및 사용량을 재사용한다. 앱 API 키·유료 크레딧 자동 경로를 MATA 자동 선택에서 배제한다. Codex는 코딩/작업 경로로 유지한다.
3. **라우터 및 경험** — 순수 선택 로직을 얇게 연결하고 기존 세션 우선·최고급 자동 선택 금지·충분한 평가 표본을 유지한다. 요청/실행 ID를 기준으로 실제 사용량과 사용자 피드백을 연결하고, 알 수 없는 소진량/성공/인계 비용을 만들어내지 않는다.
4. **기억 및 가져오기** — 데이터 범위를 먼저 정의하고 기존 검색/저널에 연결한다. 일반 대화는 자동 검색, 직접 기억 요청은 우선순위, 프로젝트 대화는 같은 프로젝트 또는 직접 공유 요청 범위로 한정한다. 임시·미확인 대화 제외와 재가져오기/충돌/부분 실패를 검증한다.
5. **업무 기록 및 협업 인계** — 기존 제공사 전환·봇 워커 경로에 필요한 투영만 추가한다. 원래 사용자 지시는 기존 이력에 보존하고, 요약을 권한 증거로 사용하지 않는다. MD 파일은 필요할 때 생성하고 같은 내용은 재사용한다.
6. **클라이언트 및 배포 검증** — 한국어 UI, PC·원격 호스트·모바일, 자체 deep link와 데이터 경계, 공식 계정 인증, 추가 과금 차단을 실제 환경에서 확인한다. 배포는 별도 사용자 지시 후 진행한다.

각 단계는 변경된 계약의 관련 테스트와 실제 실행으로 검증한다. 모의 제공사 결과와 실제 계정/PC/모바일 실행 결과를 구별한다. 유료 서비스나 API 호출로 검증하지 않는다.

## 실제 ChatGPT 웹과 공식 인증 검토

기본 대화 후보는 `https://chatgpt.com`의 실제 웹이다. Orca의 기존 브라우저 페이지/탭과 시스템 브라우저 열기를 재사용할 수 있다. 기본 링크 열기는 시스템 브라우저이고 인앱 브라우징은 기존 설정상 opt-in이다. 임베디드 브라우저에서 실제 공식 로그인이 허용되는지 검증한 뒤 기본 화면으로 채택한다. 공식 로그인이 차단되면 시스템 브라우저를 사용하고, User-Agent 위장·쿠키 복사·로그인 우회는 하지 않는다.

ChatGPT 웹의 로그인 세션, Orca의 계정, Codex 로그인은 별개의 경계다. Codex를 기본 ChatGPT Chat으로 이름만 바꾸지 않는다. 현재 단계에서는 Orca의 원래 작업용 채팅을 유지하며 ChatGPT 웹 기본 화면 구현은 아직 완료하지 않았다.

공식 Sign in with ChatGPT/plan-sharing은 별도의 앱 등록·사용자 동의와 지원 기능 확인이 필요하다. 이는 ChatGPT 웹 세션을 원격 조작하는 API라는 뜻이 아니다. Claude Agent SDK의 제3자 구독 로그인 제한을 준수하며, 원래 Orca의 공식 CLI/계정 경로를 우선 검토한다.

근거는 OpenAI 공식 [Sign in with ChatGPT](https://developers.openai.com/siwc), [plan-sharing 제한](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations), [ChatGPT Plus](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus), Anthropic [Agent SDK](https://platform.claude.com/docs/en/agent-sdk/overview)다. 문서상 지원과 이 앱/계정의 실제 인증 성공은 별도로 기록한다.

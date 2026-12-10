# 개인용 AI 앱 개발 인계

## 2026-12-10 개발 중단 및 Orca 전환 인계

사용자 요청으로 추가 개발과 추가 테스트를 중단하고 현재 소스·미커밋 변경사항을 저장한다. 아래 기존 기록은 Happy 구현의 이력이며, 앞으로의 개발 기반은 Orca다. master-plans 원문은 수정하지 않았고, 기반 전환은 이후 사용자 지시에 따른다.

- GitHub: `https://github.com/rlaakxk1-a11y/happy-agent`.
- 이 브랜치 `work`는 기존 Happy 기반 MATA의 보존·이식 참고용이다. 이전 HEAD는 `94509ac177251e8ddfc93ff3b7e178f4d29b50c0`이며 이후의 로컬 기능·API·클라이언트·테스트 변경도 함께 저장한다.
- 신규 개발 브랜치: `mata-ai-2/work`. 같은 저장소의 해당 브랜치에 Orca 기반 전체 소스가 있다. 두 브랜치를 별도 폴더에 clone해 사용하며 한 폴더에서 원본을 덮어쓰지 않는다.
- 신규 인계 진입점: 해당 브랜치의 `DEVELOPMENT_HANDOFF.md`, 상세 `docs/mata-ai-2/DEVELOPMENT_HANDOFF.md`, 개발 계획 `docs/mata-ai-2/DEVELOPMENT_PLAN.md`.
- Orca 기준은 정식 `v1.4.304`, MIT, 소스 `4bc25c26e6925c18d440acee96522eb1917e4468`이다. 앱/CLI/프로필 이름을 분리했고 한국어 기본 설정을 유지한다. CLI·desktop bundle·mobile web·headless server 빌드를 완료했다. 실제 독립 서버와 CLI 연결/SQLite/터미널 자체 점검은 성공했다. Electron 화면은 sandbox 권한 오류로 미검증이다.
- Happy의 자동 모델 배정·경험·기억·업무 기록/인계·공식 ChatGPT ZIP/JSON 가져오기는 아래 경로와 기록을 참고한다. Orca로의 실제 모듈 이식은 아직 진행하지 않았다. Happy hooks/AgentKV를 통째로 옮기지 않고 Orca의 모델 목록·send/usage 이벤트·AI Vault·검색·provider handoff에 작은 어댑터로 연결한다.
- 방향: Orca 원본 기능을 최대한 재사용하고 중복 구현하지 않는다. 실제 ChatGPT 웹을 일반 대화 후보로 검토하며 Codex를 기본 Chat으로 이름만 바꾸지 않는다. 공식 인증, 기존 권한·보안, 구독료 외 추가 과금 금지를 유지한다. 일반 대화 공통 기억, 직접 요청 우선, 프로젝트 범위, 임시·미확인 제외, 별도 AI 분류 호출 최소화라는 기존 합의를 유지한다.
- 마지막 작업은 Orca의 독립 런처/식별자와 문서 정리다. 최종 check:changed는 format 통과 후 런처 스타일 4건을 보고했으며 사용자 중단 요청으로 잔여 typecheck/선택 테스트를 종료했다. 스타일 4건은 저장 전 괄호와 import.meta.dirname으로 정리했지만 전체 gate 통과로 보고하지 않는다. 이번 저장 작업에서 Happy 테스트는 반복하지 않는다.
- 다음 개발자는 신규 브랜치 인계 문서를 읽고 공식 구독 전용 경로/비용 경계와 실제 ChatGPT 웹 인증 가능성을 먼저 확인한 뒤 기존 라우터·경험 어댑터를 연결한다. UI sandbox 해결은 보안을 끄지 않는 환경 준비로 진행한다.
- 로컬 비공개 백업 `/workspace/mata-ai-2/backups/happy-agent-20261210T205037Z`에는 Git bundle, 미커밋 patch, 소스 tar, 해시 목록이 있다. 14,245개 소스 항목 검증 및 원본 보존 확인 완료. 백업·runtime·로그·의존성 캐시는 GitHub에 올리지 않는다. 기존 `work/`의 공개 공식 문서 조사 텍스트는 참고 자료로 보존한다.
- 게시 대상 변경분은 Gitleaks 8.30.1로 검사해 탐지 0건이었다. staged 파일명에서 인증 파일·실제 DB·대화 내보내기 파일은 없었다. 추가 개인정보 패턴 확인에서 나온 경로는 기존 API 예제와 Linuxbrew 공용 경로였으며 실제 사용자 데이터가 아니다. 새 커밋은 GitHub noreply 작성자 주소를 사용한다. 기존 공개 Git 이력의 작성자/저작권 표기는 임의로 삭제하거나 재작성하지 않는다.

새 계정에서 재개:

```sh
git clone --branch mata-ai-2/work https://github.com/rlaakxk1-a11y/happy-agent.git mata-ai-2
git clone --branch work https://github.com/rlaakxk1-a11y/happy-agent.git mata-happy-reference
```

이후 본문의 최초 인계 시 미완료와 이후 완료 기록은 시점이 다르므로 구분해서 읽는다. 실제 계정·전용 기능 성공과 모의 제공사 검증을 혼동하지 않는다.

## 기준과 합의

- 작업 브랜치: `work`. 이번 인계 직전 기준 커밋: `d5ecae69d`.
- 상세 요구사항과 단계별 계획: `master-plans/30-personal-gpt-claude-fork.md`. 서버 계약: `packages/happy-agent/API.md`.
- Happy 원본 배포 호환성보다 개인용 서버와 클라이언트의 일치 및 기존 보안을 우선한다. 로컬 소스와 워크스페이스를 이용하며 외부 게시와 배포는 최종 완성 전까지 하지 않는다.
- 구독 로그인 사용을 전제로 하며 API 키 종량제 호출과 추가 결제는 금지한다. 계정의 추가 크레딧과 자동 충전은 사용자가 비활성화하고, 실제 계정 설정은 추후 확인한다. 과금 검증 때문에 다른 개발을 중단하지 않는다.
- 불필요한 AI 호출과 재검증을 피하고, 자동 최고급 모델 선택을 금지한다. 실제 계정 호출 대신 모의 제공사로 검증하며 관련 테스트만 실행한다.

## 최초 인계 시 연결된 기능

- 실제 메시지 API에서 자동·수동 선택과 Personal Router를 연결했다. 규칙 기반 업무 분류, 적합한 모델과 추론 강도 선택, 기존 세션 우선, 첨부파일 수·크기·MIME 반영이 포함된다. 기존 모델 전환과 대화 이력 전달을 재사용한다.
- 메시지 진입 시 기본 제공사의 구독 로그인 자격을 확인하고 API 키 기반 자격과 별도 서비스 등급을 배제한다. 이는 모든 실행 진입점과 실제 계정의 과금 설정까지 검증한 것은 아니다.
- 일반 대화의 사용자 메시지를 기존 대화 이력에 기억 대상으로 표시하고, 실제 메시지 경로에서 같은 프로젝트의 관련 이력을 제한적으로 검색한다. 임시·상태 미확인 대화는 장기 기억 저장과 검색에서 제외한다. 임시 채팅의 원래 대화 이력 자체를 삭제한다는 뜻은 아니다.
- 로컬 TypeScript 클라이언트는 신규 메시지에 `normal`을 기본값으로 보낸다. 서버는 상태가 없는 직접 요청을 미확인으로 취급하고, 임시 상태가 실수로 일반 상태로 바뀌지 않도록 처리한다. 팀 모드에서는 공통 기억을 사용하지 않는다.
- 협업 도구의 지원 업무 지시를 개선하고 기존 에이전트 및 이력 기능을 활용한다. 이미지 지원 업무는 모의 실행으로 확인했으며 실제 이미지 기능의 구독 연동을 확인한 것은 아니다.
- 독립 Personal Router에는 경험 기반 선택, 로컬 SQLite 경험 저장·백업·초기화, 사용량 수집 어댑터와 공통 문맥 저장소가 있다. 이들이 모두 실제 대화·작업 이벤트에 자동 연결된 것은 아니다.

## 최초 인계 시 미완료 및 주의사항

- 사용자 공통 장기 기억은 아직 구현되지 않았다. 현재 검색은 같은 프로젝트의 허용된 이력에 한정되며, 프로젝트 기밀과 사용자 공통 선호를 안전하게 구분해 새 일반 채팅에서 공유해야 한다. 별도 공통 SQLite 문맥 저장소와 실제 이력 검색은 아직 통합되지 않았다.
- 업무 진행 이벤트를 저장소와 연결해 업무별 Markdown을 자동 갱신하는 기능은 미완료다. 업무·하위 업무 단위의 실제 중복 실행 및 동일 파일 동시 수정 강제도 미완료다.
- 실제 구독 계정, 사용량 소진 시 다른 AI로 전환 및 양쪽 소진 시 중단, 계정 과금 설정, 실제 이미지 생성은 검증하지 않았다. API 키 차단은 메시지 진입 경로에서 확인한 범위이며 다른 도구와 진입점 전체의 보장을 뜻하지 않는다.
- 경험 기록과 실제 작업·사용량의 자동 수집 및 실제 선택 경로 활용 범위를 추가 연결·검증해야 한다. 첨부파일 내부 구조나 전용 기능의 실제 지원 여부는 자동으로 완전히 판별하지 않는다.
- 로컬 클라이언트 소스와 서버의 계약은 변경했으나, 설치된 게시 버전 의존성과 실제 PC·모바일 앱의 사용 경로가 모두 로컬 변경을 사용하는지 검증해야 한다.
- ChatGPT 공식 ZIP/JSON 및 별도 사용자 기억 가져오기는 아직 미구현이다. 실제 포함된 데이터만 가져오고 중복·개인정보·범위를 관리하며 향후 Claude 가져오기를 확장할 수 있어야 한다.

## 주요 코드 경로

- API 및 실행: `packages/happy-agent-modules/sources/api/ApiModule.ts`, `ApiSchemas.ts`, `runtime/startHappyAgentRuntime.ts`.
- 라우팅·경험·기억: `packages/happy-agent-modules/sources/personalRouter/`의 `personalRouter.ts`, `PersonalMemoryModule.ts`, `experienceStore.ts`, `usageCapture.ts`, `sharedContext.ts`.
- 대화 이력과 자격: `packages/happy-agent-modules/sources/history/`, `config/impl/agentCatalog.ts`.
- 첨부·협업: `packages/happy-agent-modules/sources/attachments/AttachmentsModule.ts`, `collaboration/tools/create_agent.ts`.
- 로컬 클라이언트: `packages/happy-agent-client/sources/HappyAgentClient.ts`, `sources/protocol/messages.ts`.
- 관련 테스트: `packages/happy-agent-modules/tests/personalRouter/`, `tests/runtime/userEnvironmentApi.test.ts`, `packages/happy-agent-client/tests/`.

## 기존 검증 결과

- 실제 메시지 경로와 모의 제공사를 이용한 관련 기억 테스트 3건 통과: 7일 전 일반 대화의 GPT 기억을 새 Claude 대화에서 검색, 임시 상태 유지 및 프로젝트·팀 제한. 선택 실행으로 6건은 건너뛰었다.
- 로컬 클라이언트 관련 테스트 37건, 라우터 테스트 13건, 제공사 로그인 자격 테스트 7건이 이전 개발 중 통과했다. 모듈 TypeScript 검사도 통과했다.
- 이전 모의 실행에서 GPT·Claude 모델 전환과 이미지 지원 업무를 확인했다. 실제 구독이나 실제 이미지 생성은 사용하지 않았다. 전체 빌드는 수행하지 않았으며 이번 인계 작업에서는 테스트를 반복하지 않았다.

## 최초 인계 시 개발 순서

1. 기존 이력과 기억 저장소의 역할을 유지하면서 사용자 공통 기억을 명시적으로 구분한다. 프로젝트 기밀과 임시·미확인 대화가 공통 기억에 섞이지 않도록 인증·접근 권한과 함께 검증한다.
2. 실제 작업 이벤트와 업무 저장소를 연결하고 업무 상태 및 Markdown을 자동 갱신한다. 기존 권한과 작업폴더 분리를 우선 재사용한다.
3. 업무·하위 업무 중복 실행과 파일 충돌 방지를 필요한 범위에 적용하고, 모의 제공사로 기억 공유·인계·상태 기록을 함께 검증한다.
4. 서버와 PC·모바일 클라이언트의 로컬 의존성 및 계약을 확인하고, 경험·사용량 자동 수집과 소진 시 전환을 연결한다.
5. 위 실행 경로를 안정화한 뒤 ChatGPT 데이터 가져오기를 추가한다. 실제 계정과 전용 기능 검증은 별도 단계에서 진행한다.

## 이후 구현된 로컬 실행 경로

- `home` 일반 이력과 현재 프로젝트 이력을 함께 검색하고, 타 프로젝트에서는 `share` 표시된 일반 사용자 메시지만 회수한다. 명시적 자연어 규칙과 `register_memory` 도구를 메시지 경로에 연결했다. 등록과 검색은 기존 이력을 재사용한다.
- PersonalTaskRecordModule이 원래/최근 요청과 실행 상태를 SQLite KV에 기록한다. `update_task_record`로 결과·근거·남은 일·결과물 참조를 갱신한다. 업무 성공 판정은 응답 완료와 별개다.
- `export_task_record`는 필요할 때 `TASK_HANDOFF.md` 첨부파일을 생성하고 기존 첨부 저장소에 보관한다. 같은 내용은 캐시와 콘텐츠 해시로 재사용한다. 업무별 요청은 각 16,000자로 제한되며 원문 전체는 기존 대화 이력에 남는다.
- 최신 업무 기록을 History의 고정 ID 투영으로 유지한다. CollaborationModule과 TasksModule의 실제 전송 트랜잭션에서 기록을 자동 첨부한다. 수신자별 해시 영수증으로 반복 전달을 생략하고 전송 실패 시 영수증도 롤백한다. 결과물은 기록된 결과 텍스트와 파일 참조로 전달하며 파일 접근에는 기존 권한이 적용된다.
- PersonalExperienceModule이 실제 추론 토큰·시간·실행 결과를 Durable Functions를 거쳐 `personal-router-experience.db`에 저장한다. API `taskFeedback` 또는 현재 담당 AI의 `record_task_feedback`로 명시적 사용자 평가와 수정 요청을 기록한다. 검증 미실행과 실제 사용자 평가는 구별한다. 측정하지 못한 사용량과 인계 토큰은 미확인으로 남기고 해당 학습 근거를 보수적으로 제외한다.
- 자동 메시지 라우터가 동일 저장소의 최근 경험과 정책을 읽는다. 기존 적합 세션 우선 원칙을 지키며, 충분한 평가 표본이 있는 새 업무의 선택에 반영한다. 실제 API에서 5개씩 평가한 표본으로 Haiku 기본 선택이 Sonnet으로 바뀌는 모의 통합 검증을 추가했다.
- `import_chatgpt_export`가 현재 일반 Home 대화에 업로드한 공식 conversations JSON/ZIP을 직접 읽어 기존 이력에 저장한다. 일반 대화로 확인한 범위와 선택한 대화 ID만 가져올 수 있다. 임시 표시 대화는 제외한다. 제목·원본 ID·본문·실제 날짜를 보존하며 날짜가 없으면 미확인으로 표시한다. 동일 ID 재가져오기는 생략하고 내용 충돌은 전체 트랜잭션을 취소한다. ZIP 파일은 디스크에 풀지 않는다.
- 가져오기 제한은 입력/해제 JSON 20 MiB, 10,000 메시지, 본문당 16,000자다. 사용자·AI의 실제 텍스트를 저장하며 원본에 없는 기억·미디어를 생성하지 않는다. 별도 사용자 기억 요약 형식과 Claude 내보내기는 후속 개발 대상이다.

## 현재 검증과 다음 업무

- 관련 단위 검증에서 MD 생성/재사용, 기억 도구, JSON/ZIP 파싱, 경험 기록과 선택 반영, 협업 기록 첨부, 영수증 롤백을 확인했다.
- 모의 제공사를 쓰는 실제 API에서 업로드→중복 가져오기→MD 첨부 생성→새 Claude 채팅 검색, 저장 경험→자동 모델 선택 변경을 확인했다. 실제 구독 호출이나 유료 API는 사용하지 않았다.
- 전체 테스트와 전체 빌드는 실행하지 않았다. PC·모바일의 로컬 SDK 사용 확인, 실제 구독 소진 전환, 업무 중복 실행 및 파일 충돌 강제는 기존 미완료 업무로 남는다.


## 기능별 업무 배정 추가

- FeatureRoutingModule의 `get_ai_capabilities`와 `plan_ai_work`를 실제 런타임에 연결했다. 현재 담당 AI가 같은 턴에서 필요한 단계와 의존성을 제시하면 기존 Router·사용량·경험을 사용해 배정한다. 실제 실행은 기존 협업·업무·Artifacts 도구를 사용하며 기존 기억과 인계 기록을 이어 쓴다.
- API/클라이언트의 `requestedFeature`로 명시한 미검증 기능은 자동/수동 모드 모두 추론과 메시지 생성 전에 거부한다. 일반 업무와 이 앱의 로컬 Artifacts는 기존 경로를 쓴다. 외부 제품 기능을 조용히 일반 모델이나 유료 API로 대체하지 않는다.
- 전용 제품의 외부 실행 연동은 아직 미검증이다. 공식 Sign in with ChatGPT는 앱 등록과 사용량 공유 승인이 필요하며, 해당 Responses 프리뷰에는 이미지 생성 등 일부 호스팅 도구가 제외된다. native Codex 이미지 생성의 구독 포함 지원과 이 앱의 direct 이미지 adapter 검증은 구별한다. Claude Agent SDK의 제3자 구독 로그인 제한도 확인했다. Work/Cowork/hosted Artifacts의 이 앱용 계정 권한 및 adapter 검증이 남아 있다.
- 기능 카탈로그·외부 차단·복합 의존성·세션 유지와 기존 경험 선택은 모의 제공사 및 일반 프로그램 테스트로 검증한다. 실제 구독 기능 실행 성공을 확인한 것은 아니다. 무료 대안은 기존 로컬 작업·일반 자료 조사·로컬 Artifacts를 별도 이름으로 제안한다.


## 공통 도구 및 PC 연결 추가

- SharedToolsModule을 런타임에 연결했다. `get_shared_tool_access`가 현재 agent의 Compute 작업폴더·권한 모드와 MCP 연결 상태를 확인하고 필요 시 스킬 페이지를 조회한다. 기본 조회는 스킬 전체 스캔을 하지 않으며 MCP 오류/설정/자격증명을 노출하지 않는다.
- GPT·Claude는 기존 MCP/스킬 훅과 Compute 도구를 재사용한다. MCP 사용자 범위 인증과 동일 연결 풀을 재사용하며 폴더 인증 경계는 유지한다. 새 토큰 저장소나 제공사별 OAuth 복제를 만들지 않았다.
- `prepare_browser_mcp`는 공식 Microsoft Playwright MCP 0.0.86의 무료 로컬 설정을 반환한다. 기본 폴더 범위, headless·isolated 모드이며 실제 설정/프로세스 실행은 기존 configure_mcp_server의 승인·권한 경로를 사용한다. Node20+·pnpm·브라우저 설치와 live 연결 확인이 필요하다. 실제 브라우저 조작이나 개인 Google Drive 인증을 이번 개발 테스트에서 실행한 것은 아니다.
- 모의 추론을 사용한 실제 API에서 GPT의 기존 exec_command로 실제 작업폴더에 파일을 쓰고 Claude의 기존 Bash로 같은 파일을 읽는 것을 확인했다. 기존 MCP 인증 fixture로 사용자 범위 인증 재사용/재시작 유지, 폴더 인증 제한, 동일 연결 재사용을 선택 검증했다.
- Google Drive는 승인된 호환 MCP와 실제 사용자 로그인 후 공통 사용한다. PC GUI 마우스·키보드 제어는 해당 도구를 제공하는 설치된 연결기가 필요하다. 별도 Worklet runtime은 SDK 존재와 구분한다. 미지원 구독 연동이나 유료 API로 우회하는 코드는 추가하지 않았다.

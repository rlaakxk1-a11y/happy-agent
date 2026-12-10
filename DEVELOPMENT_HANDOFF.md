# MATA AI 2.0 인계 진입점

사용자 요청으로 개발을 안전하게 중단하고 현재 소스를 저장한 상태다. 추가 기능 개발이나 전체 테스트를 진행하지 않는다.

- 현재 소스: Orca 기반, GitHub `rlaakxk1-a11y/happy-agent`, 브랜치 `mata-ai-2/work`.
- 먼저 [상세 개발 인계](docs/mata-ai-2/DEVELOPMENT_HANDOFF.md)를 읽는다. 완료/미완료, 마지막 위치, 관련 코드, 실제 검증과 오류, 다음 업무가 기록되어 있다.
- [개발 계획](docs/mata-ai-2/DEVELOPMENT_PLAN.md)과 `config/mata-ai-upstream.json`에 이식 방향 및 상류 출처가 있다.
- 기존 Happy 기반 소스는 같은 GitHub 저장소의 `work` 브랜치에 보존했다. 별도 폴더에 clone해서 순수 라우터·파서와 기존 계약을 참고한다.
- 기존 계정의 토큰·프로필·실제 대화 데이터는 넘기지 않는다. 새 환경에서 공식 인증을 다시 구성한다.
- 다음 작업은 공식 구독 전용 경로와 ChatGPT 웹 로그인 가능성을 확인한 후, 기존 모델 배정·경험 로직을 Orca send/usage 경로에 연결하는 것이다.

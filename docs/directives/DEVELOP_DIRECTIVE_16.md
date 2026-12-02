# DEVELOP_DIRECTIVE_16.md — 핀큐AI 16차 (finqai.php 다크 모드)

> OPUS 4.8 (2026-08-09). 15차(FD) 이후. 지시: "계속 이어 나가."
> **index.php 미변경. 대상 finqai.php.** 라이브 배포 전 육안 미리보기 필수(회장님 지시).

## 하드 안전규칙
1. `[사용자확인필요]`(라이브 배포) 자동 실행 금지. 2. 컴플라이언스·§178. 3. 시크릿·force-push·대량삭제·실자금 금지. 4. index.php 금지.

## 개발 태스크
- [ ] **DM1: 토큰 기반 다크 모드** — `:root` 토큰 확장(--surface/--header-bg) + `[data-theme="dark"]`
  + `@media(prefers-color-scheme:dark):root:not([data-theme=light])` 오버라이드. 컴포넌트 리터럴(#fff 등)을
  토큰으로 치환. **히어로 목업은 '앱 화면 예시'라 다크에서도 라이트로 고정**(.mock 토큰 지역 재정의).
- [ ] **DM2: 테마 토글** — 내비 ☀️/🌙 버튼, localStorage 저장, head 인라인 스크립트로 로드 전 적용(플래시 없음).
  시스템 설정(prefers-color-scheme) 기본 존중 + 수동 토글이 우선.

## 검증 게이트
compliance_scan exit 0 · 태그 밸런스 · JSON-LD 유효 · **라이트/강제다크 2개 정적 렌더 육안**(themed surface에 하드코딩 흰색 잔존 0, 목업은 의도적 라이트).

---
## 실행 결과 (2026-08-09)
| 태스크 | 검증 |
|--------|------|
| DM1 토큰 다크모드 | [data-theme=dark]+media 3곳, themed surface #fff 0(잔존 3개는 목업 내부·band 흰버튼=의도), div 137/137 |
| DM2 테마 토글 | themebtn·localStorage·head 선적용 확인, button 2/2 |

**게이트**: compliance_scan exit 0 · section 12/12·div 137/137·span 69/69 밸런스 OK · JSON-LD 유효 · 라이트+강제다크 렌더 육안. index.php 미변경. 라이브 미배포.

### [사용자확인필요]
- 라이브 배포(미리보기 후) · index 되돌림 여부 · ②실성과 위젯 · finqai OG 이미지.

# DEVELOP_DIRECTIVE_19.md — 핀큐AI 19차 (finqai.php 웹폰트·고객지원)

> OPUS 4.8 (2026-08-09). 18차(플랫폼 프로토타입) 이후. 회장님 선택: **홈페이지(finqai.php) 계속**.
> **index.php 미변경. 앱 프로토타입은 참고용(배포/링크 안 함).** 라이브 배포 전 육안 미리보기 필수.

## 하드 안전규칙
1. `[사용자확인필요]`(라이브 배포) 자동 실행 금지. 2. 컴플라이언스·§178. 3. 시크릿·force-push·대량삭제·실자금 금지. 4. index.php 금지.

## 개발 태스크
- [ ] **WF1: Pretendard 웹폰트** — 폰트스택은 이미 Pretendard 1순위지만 실제 로드가 안 됨.
  jsdelivr dynamic-subset CSS + `preconnect`, `font-display:swap`(폰트 실패해도 시스템폰트로 안전).
  → 토스식 또렷한 타이포로 전체 체감 품질 상승. **외부 CDN 의존 생김**(추후 self-host 가능, [사용자확인필요] 대상으로 병기).
- [ ] **WF2: 고객 지원 섹션(#support)** — 1:1 상담(consult.php)·네이버 톡톡·무료체험 채널 카드. 실제 링크만.

## 검증 게이트
compliance_scan exit 0 · 태그 밸런스 · JSON-LD 유효 · 라이트/다크 정적 렌더 육안.

---
## 실행 결과 (2026-08-09)
| 태스크 | 검증 |
|--------|------|
| WF1 Pretendard 웹폰트 | preconnect+stylesheet, 폰트스택 'Pretendard Variable' 1순위, swap 폴백 |
| WF2 고객지원 섹션 | #support 3카드(상담/네이버톡톡/무료체험), 실제 링크, section 13/13 |

**게이트**: compliance_scan exit 0 · section 13/13·div 142/142·a 35/35 밸런스 OK · JSON-LD 유효 · 라이트/다크 렌더 육안. index.php 미변경. 라이브 미배포.

**게이트**: compliance_scan exit 0 · 태그 밸런스 · JSON-LD 유효 · 렌더 육안. index.php 미변경. 라이브 미배포.

### [사용자확인필요]
- 웹폰트 **외부 CDN(jsdelivr) 의존** 승인 또는 self-host 전환 · 라이브 배포 · 앱 표면(웹앱 alpha-web-trading / 모바일 alpha-mobile) 작업 여부 · index 되돌림.

# DEVELOP_DIRECTIVE_20.md — 핀큐AI 20차 (finqai.php SEO·접근성·품질 마감)

> OPUS 4.8 (2026-08-09). 19차(WF) 이후. 지시: "계속 진행." 대상 finqai.php.
> **index.php 미변경.** 라이브 배포 전 육안 미리보기 필수.

## 하드 안전규칙
1. `[사용자확인필요]`(라이브 배포) 자동 실행 금지. 2. 컴플라이언스·§178. 3. 시크릿·force-push·대량삭제·실자금 금지. 4. index.php 금지.

## 개발 태스크 (전부 안전·외부의존 없음)
- [ ] **Q1: 파비콘** — 브랜드 α 인라인 SVG(data URI, 자산 파일 불필요) → 브라우저 탭 아이콘.
- [ ] **Q2: theme-color** — 모바일 브라우저 상단바 색. 라이트 #fff/다크 #0f1420, 시스템·토글 연동(JS).
- [ ] **Q3: `<main>` 랜드마크 + 스킵링크** — 콘텐츠를 `<main id="main">`로 감싸고 스킵링크 타깃을 #main으로. nav aria-label.

## 검증 게이트
compliance_scan exit 0 · 태그 밸런스(main 1/1 포함) · JSON-LD 유효 · 라이트/다크 렌더 육안.

---
## 실행 결과 (2026-08-09)
| 태스크 | 검증 |
|--------|------|
| Q1 파비콘 | 인라인 SVG data URI α, rel=icon 확인 |
| Q2 theme-color | 메타+head/토글 JS 동기(라이트 #fff/다크 #0f1420) |
| Q3 main 랜드마크·스킵링크 | main 1/1, 스킵 #main, nav aria-label |

**게이트**: compliance_scan exit 0 · section 13/13·div 142/142·main 1/1 밸런스 OK · JSON-LD 유효 · 라이트/다크 렌더 육안. index.php 미변경. 라이브 미배포.

### [사용자확인필요]
- 웹폰트 CDN/self-host · 라이브 배포 · finqai OG 이미지 · 신뢰요소(특허·수상) 실제 자료 · index 되돌림.

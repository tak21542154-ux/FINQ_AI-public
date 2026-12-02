# DEVELOP_DIRECTIVE_17.md — 핀큐AI 17차 (finqai.php 히어로 차트 미세 모션)

> OPUS 4.8 (2026-08-09). 16차(DM) 이후. 지시: "계속 진행."
> **index.php 미변경. 대상 finqai.php.** 라이브 배포 전 육안 미리보기 필수.

## 하드 안전규칙
1. `[사용자확인필요]`(라이브 배포) 자동 실행 금지. 2. 컴플라이언스·§178(목업은 '화면 예시', 실데이터 암시 금지). 3. 시크릿·force-push·대량삭제·실자금 금지. 4. index.php 금지.

## 개발 태스크
- [ ] **MM1: 히어로 차트 그려지는 연출** — SVG 라인 stroke-dashoffset draw-in + 영역/엔드포인트 페이드.
  `html.js-reveal` 게이트라 **JS 꺼짐·IO 미지원·모션 최소화 선호 시 완성된 차트 그대로**(숨김·미완성 없음).
  단발 오케스트레이션(한 번 재생). 목업은 장식(aria-hidden)·화면 예시.

## 검증 게이트
compliance_scan exit 0 · 태그 밸런스 · JSON-LD 유효 · 라이트/다크 정적 렌더 육안.

---
## 실행 결과 (2026-08-09)
| 태스크 | 검증 |
|--------|------|
| MM1 차트 draw-in | keyframes finqDraw/finqFade, chart-line/fill/dot 클래스, base=완성본(폴백 안전) |

**게이트**: compliance_scan exit 0 · section 12/12·div 137/137·span 69/69 밸런스 OK · JSON-LD 유효 · 렌더 육안. index.php 미변경. 라이브 미배포.

### [사용자확인필요]
- 라이브 배포(미리보기 후) · 웹폰트(Pretendard, 외부 CDN 의존) 여부 · ②실성과 위젯 · finqai OG 이미지 · index 되돌림 여부.

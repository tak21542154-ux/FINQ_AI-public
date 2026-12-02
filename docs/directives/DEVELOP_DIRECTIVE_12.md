# DEVELOP_DIRECTIVE_12.md — 핀큐AI 12차 (finqai.php 콘텐츠 구체화·접근성)

> OPUS 4.8 (2026-08-09). 11차(G) 이후. 지시: "계속해서 핀큐ai 페이지 디벨롭."
> **index.php 메인 미변경. 대상 finqai.php 단일.** 브랜치 `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]`(라이브 배포 등) 자동 실행 금지. 2. 컴플라이언스·§178(수익보장·안전 단정 금지, 프리셋은 예시 템플릿 명시, 면책 유지).
3. 시크릿·force-push·대량삭제·실자금 결제코드 금지. 4. index.php 금지.

## 점검 총평
현재 finqai.php의 핵심 기능(조건검색·전략매매)은 설명이 추상적이라 신뢰·이해가 약하다.
구체 예시(전략 프리셋)와 지원 거래소를 보여 실체감을 주고, 접근성 기본기를 마감한다.

## 개발 태스크
- [ ] **P1: 전략 프리셋 갤러리(#presets)** — 대표 조건식/전략 6종 카드(과매도 반등·추세추종·거래량 돌파·
  분할매수·변동성 돌파·손절/목표 자동화). 각 카드 조건·동작 서술. **"예시 템플릿·수익 미보장·수정가능" 면책.**
  하단에 **지원 증권사·거래소 칩 스트립**(외 다수).
- [ ] **P2: 접근성·성능 마감** — skip-link, `:focus-visible` 포커스 링, 히어로 목업 `aria-hidden`(장식),
  `prefers-reduced-motion` 시 hover/transform·smooth-scroll 비활성.

## 검증 게이트
`tools/compliance_scan.py` exit 0 · HTML 태그 밸런스 · JSON-LD 유효 유지 · 정적 렌더 육안.

---
## 실행 결과 (2026-08-09, OPUS 4.8)
| 태스크 | 검증 |
|--------|------|
| P1 프리셋 갤러리+지원거래소 | section 10/10 밸런스 OK, 면책 포함, compliance 통과 |
| P2 접근성·성능 마감 | skip-link·focus-visible·mock aria-hidden·reduced-motion 확인 |

**게이트**: compliance_scan exit 0 · div 116/116·span 52/52·section 10/10 밸런스 OK · JSON-LD 유효 · 정적 렌더 육안. index.php 미변경.

### [사용자확인필요]
- 라이브 배포(T18 계열) · finqai 전용 OG 이미지 · 프리셋 실제 지원목록과 문구 검수 · 1~11차 누적 대기.

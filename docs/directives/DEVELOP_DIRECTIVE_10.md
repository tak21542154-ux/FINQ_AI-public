# DEVELOP_DIRECTIVE_10.md — 핀큐AI 10차 자율 개발 지시문 (finqai.php 랜딩 강화)

> 작성/실행: OPUS 4.8 (2026-08-09). 1차(T)~9차(C) 이후.
> **권한 근거: 회장님 명시 지시("finqai.php 이 화면 더 디벨롭 시켜봐, 여기는 건드려도 상관 없어 — 알파시스템 리뉴얼 핀큐AI 창").**
> **메인 index.php 화면은 건드리지 말 것(회장님 지시).** 브랜치: `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]` 자동 실행 금지(라이브 배포 별도 승인). 2. 컴플라이언스·§178 준수(수익보장·안전 단정 금지, 면책 유지).
3. 시크릿 커밋·force-push·대량삭제·실자금 결제코드 수정 금지. 4. **index.php 수정 금지.** 이번 대상은 finqai.php 단일.

## 점검 총평
`finqai.php`(핀큐AI 리뉴얼 랜딩)는 Toss 톤의 정적 페이지로 잘 만들어져 있고 컴플라이언스도 양호.
다만 실측 갭 3건: (1) 모바일에서 섹션 내비 불가(햄버거 없음) (2) OG/트위터/JSON-LD 전무(공유 미리보기 안 뜸)
(3) 전환 이탈 방지용 FAQ 없음. 이 3건을 보강(단일 파일, 백엔드 무관).

## 개발 태스크
- [ ] **F1: 모바일 내비게이션(햄버거)** — 760px↓ 에서 섹션 앵커 접근 가능하게. 접근성 속성(aria-expanded/controls) 포함.
- [ ] **F2: SEO/소셜 메타** — canonical + OpenGraph + Twitter Card + JSON-LD(SoftwareApplication, 검증 안 된 평점은 넣지 않음/§178).
- [ ] **F3: FAQ 아코디언** — 네이티브 `<details>`(무JS·접근성). 반론 대응 6문항, 전부 컴플라이언스 문구(수익보장 부정·본인계좌·투자자문아님·모의투자·환불경로).

## 검증 게이트
- `tools/compliance_scan.py` 통과(금지표현 0) · HTML 태그 밸런스 검사 · 정적 렌더 후 육안.

---
## 실행 결과 (2026-08-09, OPUS 4.8)
| 태스크 | 검증 |
|--------|------|
| F1 모바일 내비(햄버거+aria) | 태그 밸런스 OK, hamb/mobileMenu 존재 확인 |
| F2 SEO/소셜 메타(OG·Twitter·JSON-LD) | JSON-LD 파싱 유효, og:title 확인 |
| F3 FAQ 아코디언(details 6문항) | details/summary 6·6 밸런스 OK, 컴플라이언스 통과 |

**게이트**: `compliance_scan.py` exit 0(금지표현 0) · section/details/script/style 등 태그 밸런스 전부 OK · 정적 렌더 육안 확인.
**10차 총평**: 핀큐AI 리뉴얼 랜딩(finqai.php)에 모바일 내비·소셜 공유 미리보기·FAQ를 추가. index.php는 미변경(회장님 지시).

### [사용자확인필요] 대기
- finqai 전용 OG 이미지(`/images/finqai-og.png`) 제작·업로드(현재 og-default.jpg 폴백 참조).
- 라이브 배포(T18 계열) · 그 외 1~9차 누적 대기항목 유지.

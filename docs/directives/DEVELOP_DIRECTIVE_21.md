# DEVELOP_DIRECTIVE_21.md — 핀큐AI 21차 (웹폰트 self-host + 배포 준비 + 앱 확장 계획)

> OPUS 4.8 (2026-08-09). 20차(Q) 이후. 지시: "전부 다 계속 진행."
> **라이브 배포(②)는 미리보기 확인 후 명시적 승인 시에만 실행(하드 안전규칙).** index.php 미변경.

## ① 웹폰트 self-host (완료 — deployable)
- Pretendard 변수 폰트(`fonts/PretendardVariable.woff2`, 1.96MB) repo에 추가, `@font-face`로 self-host.
- 외부 CDN(jsdelivr) 링크·preconnect 제거 → **제3자 요청 의존 제거**. `font-display:swap`로 폴백 안전.
- 트레이드오프: 전체 변수폰트 ~2MB(비블로킹). 필요 시 한글 subset으로 경량화 가능([사용자확인필요]).
- 검증: compliance_scan exit 0, jsdelivr 참조 0, @font-face 배선 확인, 태그 밸런스 OK.

## ② 라이브 배포 준비 (준비 완료 · 실행은 승인 대기)
- 배포 대상 확정(5): `finqai.php` · `inc/footer.php` · `js/alpha-trial.js` · **`fonts/PretendardVariable.woff2`(신규)** · (index.php 제외).
  개발용 미배포: `tools/compliance_scan.py`, `js/__tests__/*`, `finqai-app-prototype.html`.
- 배포 절차: 라이브 파일 백업 → FTP 업로드(deploy_cafe24.py) → 라이브 확인. **fonts/ 디렉터리 업로드 포함 필수.**
- 검수: deploy_hub.html + finqai 라이트/다크 미리보기. **회장님 "배포" 승인 후에만 실행.**

## ③ 앱 표면 확장 계획 (플랜 — 코드 변경은 각 앱 빌드게이트·승인 후)
표면 3개: 홈페이지(finqai) / 웹앱(alpha-web-trading, 대시보드형) / 모바일(alpha-mobile).
- **원칙**: 실제 앱 코드 수정은 해당 앱의 tsc/build/test 게이트 통과 필수. 검증 없이 프로덕션 앱 편집 금지(§178).
- 제안 1차 작업(승인 시): 웹앱/모바일 랜딩↔앱 진입 동선 통일, 브랜딩(핀큐AI/α) 일관화, 온보딩 카피 컴플라이언스 점검.
- 큰 기능(전략마켓·백테스트 스튜디오 등)은 Phase 단위(로드맵 18차 참조).

## 하드 안전규칙
`[사용자확인필요]`(라이브 배포·앱 프로덕션 편집) 자동 실행 금지. 컴플라이언스·§178. 시크릿·force-push·대량삭제·실자금 금지. index.php 금지.

---
## 실행 결과 (2026-08-09)
| 항목 | 상태 |
|------|------|
| ① 웹폰트 self-host | 완료·커밋 (게이트 통과) |
| ② 배포 준비 | 미리보기·대상 확정 — **배포 실행은 승인 대기** |
| ③ 앱 확장 | 계획 수립 — 착수 [사용자확인필요] |

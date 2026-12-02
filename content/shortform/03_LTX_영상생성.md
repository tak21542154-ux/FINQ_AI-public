# LTX Desktop — 로컬 영상 AI (설치·사용 가이드)

> 2026-10-13 설치 · 출처: 무드모드 가이드(Notion) · 제작사 Lightricks(페이스튠)
> 모델: LTX-2.5 · 앱: LTX Desktop (Apache-2.0, 무료)
> **용도**: 숏폼 파이프라인( `02_파이프라인.md` )의 `motion` 소재 구간 — 화면 캡처가 없는 장면을
> 모션그래픽 대신 AI 생성 영상으로 채울 수 있는지 시험한다.

---

## ⚠️ 이 PC는 공식 권장 사양 미달 — 먼저 읽을 것

| 항목 | 권장 | 이 PC | 판정 |
|---|---|---|---|
| GPU | NVIDIA 16GB+ VRAM | GTX 1660 SUPER · **6GB** | 미달 |
| 디스크 | 160GB+ | D드라이브 346GB 여유 | 충족 |

가이드 원문: *"그래픽 메모리 8~12GB PC는 내 컴퓨터에서 돌리기 어렵습니다. 바로 PLAN B로 가세요."*
6GB는 그 기준보다도 낮다. 그래서 앱이 **'웹 전용(API-only) 모드'**로 자동 전환될 가능성이 높다.

**2026-10-13 토니 결정**: 일단 설치해서 실제로 어떻게 동작하는지 확인한다. 안 되면 PLAN B(웹 버전)로 전환.

**라이선스 주의**: PLAN B(ltx.io/studio)의 무료 크레딧 결과물은 **워터마크 포함 + 개인 용도만** 가능하다.
핀큐AI 숏폼은 광고 콘텐츠이므로, 끝까지 PLAN B만 쓰게 되면 **상업적으로 못 쓴다.** 그 경우
①유료 크레딧 여부를 ltx.io/studio 가입 후 직접 확인하거나 ②이미 연결된 claude.ai 힉스필드 MCP의
`generate_video`(유료 구독, 상업 이용 가능)로 대체한다.

---

## 설치 상태 (여기까지 자동으로 해둠)

- [x] 최신 릴리즈 확인 — GitHub `Lightricks/LTX-Desktop` v1.3.0 (2026-10-09)
- [x] Windows 설치 파일 다운로드 — `D:\dev\openclaw-workspace\_tools\LTX-Desktop-Setup.exe` (380MB)
- [x] 허깅페이스 모델 캐시 경로를 **D드라이브로 미리 돌려둠**
      (사용자 환경변수 `HF_HOME = D:\dev\openclaw-workspace\_tools\hf-cache`)
      → **왜**: C드라이브 여유공간이 13.9GB뿐인데 모델이 "수십 GB"라, 기본 경로(C) 그대로 두면
      다운로드 중간에 공간 부족으로 멈춘다. 새 환경변수는 **이 설정 이후 새로 켜는 프로그램부터** 적용된다.
- [x] 설치 마법사 실행 — 화면에 창이 떠 있어야 함

## 토니가 직접 할 것 (GUI·로그인 단계 — 대신할 수 없음)

### STEP 2. 설치 마법사 진행
뜬 창에서 `Next` → `Install` → `Finish`. 설치 경로를 바꿀 수 있으면 D드라이브를 권장(기본은 보통 C).

### STEP 3. 허깅페이스 로그인 + 모델 약관 동의
1. 앱을 처음 켜면 모델 다운로드 화면이 뜬다
2. **Hugging Face로 로그인** 클릭 → 계정 없으면 huggingface.co 무료 가입
3. 브라우저에 뜨는 LTX-2.5 모델 페이지에서 **Agree(동의)** 클릭
4. 앱으로 돌아오면 모델 다운로드 시작 (수십 GB, 와이파이면 오래 걸림)
5. **안 되면 99%는 동의 누락** → `huggingface.co/Lightricks/LTX-2.5` 에 로그인한 채로 들어가 동의

> 다운로드 중 "웹 전용(API-only) 모드" 로 자동 전환되는 화면이 뜨면, 그게 바로 GPU 부족 판정이다.
> 그 화면이 뜨면 나에게 알려달라 — PLAN B 전환 여부를 같이 판단한다.

### STEP 4. API 키 (선택이지만 추천)
1. `console.ltx.video` 가입 → API 키 생성 → 복사
2. 앱 설정 → API 키 칸에 붙여넣기 → 저장
3. 이건 **프롬프트 해석만** 클라우드에서 처리하고 영상 자체는 로컬 GPU로 만든다 — 속도↑, VRAM 사용↓
4. 키 없이 완전 로컬로 쓰려면 설정에서 **'내 컴퓨터에서 처리(Local Text Encoder)'** 선택 (추가 다운로드, 약간 느림)

### STEP 5. 첫 생성 테스트
- 처음엔 **5초 · 720p** 로 시작 (잘 나오면 길이·화질 올리기)
- 아래 "숏폼용 프롬프트"에서 하나 복사해 붙여넣고 생성 클릭
- 완성 영상은 앱 안에 쌓이고, 다운로드 버튼으로 mp4 저장

---

## 품질 체크리스트 (가이드 원문 기준)

**강한 것**: 풍경, 제품, 카메라 무빙, 피부·질감 디테일, 효과음 붙은 짧은 장면
**약한 것**: 사진 넣었을 때 얼굴 일관성, 립싱크, 여러 동작이 섞인 복잡한 장면
**현실적 기대**: 한 장면당 3~5번은 다시 뽑는다고 생각할 것 (로컬이면 무제한이라 부담 없음)

→ 핀큐AI 숏폼 D축("감정 대신 규칙")의 **인물 클로즈업 + 대사**는 약점 구간과 겹친다.
   반면 B축("3분 규칙 빌더")은 실화면 녹화라 이 도구 대상이 아니다.
   **이 도구가 가장 잘 맞는 자리는 motion 태그가 붙은 추상적 배경 장면**(A2 MDD 그래프 질감,
   A3 가격선 움직임 같은) 이다. 인물이 말하는 장면에 바로 쓰지 않는다.

## 잘 뽑는 요령 4가지 (원문)

1. 카메라 문장 바로 다음에 움직임을 넣는다 — 안 넣으면 거의 정지 영상
2. 컷 전환은 `"A hard cut transitions to…"` 로 쓰고, 다시 나오는 인물은 **같은 옷**을 한 번 더 적는다
3. 컷은 2~3개, 컷당 3초 이상 — 너무 많으면 슬라이드쇼처럼 됨
4. 마지막 문장은 꼭 `Audio:` 로 끝내서 들릴 소리를 적는다 — 안 적으면 엉뚱한 음악이 깔림

프롬프트는 영어가 가장 잘 먹힌다. 한국어 아이디어를 영어 프롬프트로 바꿀 때는
"이 프롬프트 구조 그대로 [원하는 장면]으로 바꿔줘" 식으로 요청하면 된다.

## 숏폼 motion 구간용 프롬프트 초안 (A2 MDD 그래프 — 참고용, 결과 보고 다듬을 것)

```
Handheld vlog camera slowly pushing in toward a glowing line chart hovering in dark space.
A smooth white equity curve rises and dips across a black background, a translucent red
band filling in beneath each drawdown as the line falls, then clearing as it recovers.
A hard cut transitions to a close-up of the same chart where the red band deepens sharply
during one steep drop, the line trembling at the bottom before turning back upward.
Minimal, clean motion-graphics look, no text, no logos. Audio: a low ambient synth pad,
a soft falling tone during the drawdown, a subtle rising chime as the line recovers, no speech.
```

**주의**: 이 영상은 실제 수치가 아닌 질감용 배경이다. 숏폼에 쓸 때도 `※ 화면 구성 예시` 자막은
그대로 유지한다 — `compliance_lint.py` 게이트 통과 여부와 무관하게, 가짜 그래프를 실데이터처럼
보이게 하면 §178 위반이다.

## 출처·라이선스 원문

- 모델: Lightricks/LTX-2.5 — LTX-2 커뮤니티 라이선스, **연 매출 1천만 달러 미만 개인·회사는 상업적 사용 무료**
- 앱: LTX Desktop — Apache-2.0, 무료, 베타라 화면 문구가 조금 다를 수 있음
- **AI로 만든 영상은 AI 생성물임을 표기해야 한다는 조건이 라이선스에 있다** — 숏폼 엔딩 고지 카드에
  이미 투자 고지가 들어가므로, AI 생성 구간에는 별도로 짧게 `AI 생성 영상 포함` 표기를 추가해야 한다.

## 다음에 할 일

- [ ] 토니가 STEP 2~5 진행 후 "API-only 모드" 뜨는지 확인
- [ ] 첫 결과물 품질 확인 → PLAN A(로컬 계속) vs PLAN B(웹, 상업용 불가) vs 힉스필드 대체 결정
- [ ] 결정되면 `scripts.json` 의 `broll: "motion"` 태그에 생성 소스를 명시

# 알파시스템 어드민 웹 콘솔

> v9 관리자 대시보드 (React + Vite + Tailwind + TanStack Query)

## 빠른 실행 (사용자)

### 정적 호스팅 배포 (무료)
**`AlphaSystem-Admin-Web.tar.gz`** (115KB) 압축 해제 → `dist/` 폴더.

#### Vercel
1. https://vercel.com 가입
2. "New Project" → `dist/` 폴더 업로드
3. 1분 안에 `your-project.vercel.app` 라이브

#### Netlify
1. https://app.netlify.com/drop
2. `dist/` 폴더 drag-and-drop → 즉시 URL 생성

#### Cloudflare Pages
1. https://pages.cloudflare.com
2. 새 프로젝트 → Direct Upload → `dist/`

### 로컬 미리보기
```bash
cd dist
python3 -m http.server 8080
# → http://localhost:8080
```

## 개발 (개발자)

```bash
cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-admin-web
npm install
npm run dev      # http://localhost:5174
```

## 빌드

```bash
./node_modules/.bin/vite build
# 결과: dist/  (377KB, gzip 104KB)
```

## 라우트

| 경로 | 페이지 | 설명 |
|---|---|---|
| `/login` | Login | 빨간 α 로고 + 알파시스템 어드민 콘솔 |
| `/` | Dashboard | 통계 KPI + 차트 |
| `/instances` | InstanceMonitor | 운영 인스턴스 (v9) |
| `/sniper` | SniperMonitor | WILD_SNIPER 봇 |
| `/members` | MemberList | 회원 관리 |
| `/trial` | TrialManage | 무료체험 |
| `/license` | LicenseManage | 라이센스 |
| `/expiry` | ExpiryManage | 만료 관리 |
| `/churn-risk` | ChurnRisk | 이탈 위험 + Funnel |
| `/profit` | ProfitStats | 수익 통계 |
| `/trade` | TradeMonitor | 실시간 거래 |
| ... | 외 20+ 페이지 | 회원/콘텐츠/CS/공지/설정 |

## 컬러 시스템 (ALPHA-LABEL)

```js
// tailwind.config.js
alpha-red: '#FF231F'     // α 로고, 액션, 활성 메뉴, 광원
profit:    '#FF231F'     // KRX 상승/수익
loss:      '#3691FF'     // KRX 하락/손실
warn:      '#FFD60A'
success:   '#4CD964'
navy-{500..950}          // 배경 단계
shadow-glow-red          // 빨간 광원 (Login + Sidebar 활성 메뉴)
```

## 백엔드 연결

- 기본 API: `/api/admin/*`
- TanStack Query 로 캐싱/리페치
- 백엔드 미가동 시 빈 화면 (어드민은 실 데이터 전제)

## 라이센스

© 2026 Alpha System. All rights reserved.

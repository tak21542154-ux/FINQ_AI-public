# 알파시스템 모바일 디자인 시스템

> 판매용 프리미엄 다크 트레이딩 앱을 위한 토큰 · 컴포넌트 가이드.
> ALPHA-LABEL 아이덴티티를 유지하면서 **구성 · 완성도**를 올린다.

---

## 1. 판매용 원칙 (Non-negotiable)

1. **품질** — 여백 · 정렬 · 타이포 · 대비 · 상태(빈/로딩/에러)를 프로답게. 허접함 금지.
2. **브랜드 유지** — 빨강 액센트 `#FF231F`, 다크 네이비 배경 `#1a1a2e`, 베이지 보조 `#a89478`. 한국식 **매수 = 빨강 / 매도 = 파랑 `#3691FF`** 는 절대 바꾸지 않는다.
3. **토큰만 사용** — 색 · 크기 · 간격 · 라운드는 반드시 `constants/colors.ts` 토큰. 하드코딩 hex 신규 도입 금지(그라데이션/그림자 등 불가피할 때만 토큰 파생 값).
4. **기능 불변** — 컴포넌트는 표시(presentation)만. API 호출 · 상태 · 네비게이션 로직은 호출부 그대로.

---

## 2. 토큰 (`constants/colors.ts`)

### 색 (`Colors`)
| 그룹 | 대표 키 | 용도 |
|---|---|---|
| 배경 | `background` `backgroundDark` `surface` `surfaceLight` `card` `inputBg` | 화면/캔버스/카드/입력 |
| 표면 확장 (신규) | `surfaceElevated` `surfaceSunken` | 떠 있는 카드 / 오목한 트랙 |
| 액센트 | `primary` `primaryDark` `primaryLight` | α 브랜드 빨강 |
| 트레이딩 | `profit`(빨강) `loss`(파랑) `upper` `lower` `neutral` | 상승/하락/상한/하한/보합 |
| 텍스트 | `textPrimary` `textSecondary` `textMuted` `textPlaceholder` `textLabel` | 계층 |
| 상태 | `success` `warning` `error` `info` | 액션 결과 |
| 상태 틴트 (신규) | `successBg` `warningBg` `errorBg` `infoBg` `neutralBg` `profitBg` `lossBg` | pill/배너 배경 |
| 상태 보더 (신규) | `successBorder` `warningBorder` `errorBorder` `infoBorder` `neutralBorder` | 틴트 위 얇은 테두리 |
| 오버레이 (신규) | `overlayScrim` `overlaySoft` `pressOverlay` `pressOverlayDark` | 모달 백드롭 / 프레스 |
| 스켈레톤 (신규) | `skeletonBase` `skeletonHighlight` | 로딩 바 |
| 그림자 (신규) | `shadow` `brandGlow` | elevation 색 |

> 기존 키는 하나도 삭제/이름변경하지 않았다. 신규 키는 전부 **추가**만.

### 그라데이션 (`Gradient`) — 신규
`expo-linear-gradient` 등에 `colors={Gradient.brand}` 형태로 전달.
`brand` / `sell` / `surface` / `backdrop` / `profit` / `loss` / `gold`.

### 그림자 (`Elevation`) — 신규
스타일 배열로 펼쳐 사용. iOS `shadow*` + Android `elevation` 동시 지원.
`none` / `sm` / `md` / `lg` / `brand`(빨강 발광).
```tsx
<View style={[styles.card, Elevation.md]} />
```

### 타이포 · 간격 · 라운드
- `FontSize`: `xxs`(10) … `hero`(28)
- `FontWeight`: `regular`(400) … `heavy`(800)
- `Spacing`: 4 단위 스케일 `xxs`(2) … `huge`(32)
- `Radius`: `xs`(4) … `xl`(16) · `pill`(999)

---

## 3. 컴포넌트 (`src/ui/`)

모두 기본(default) export. 배럴도 제공: `import { Card, Badge } from '@/src/ui';`
(기존 상대경로 `import Card from '../src/ui/Card';` 도 그대로 동작.)

### `Card` — 표면 카드
```tsx
import Card from '@/src/ui/Card';
<Card variant="elevated" padding="xl">…</Card>
```
`variant`: `default` | `elevated` | `outline` · `padding`: Spacing 키 또는 `false`.

### `StatCard` — KPI 카드
```tsx
<StatCard label="총 자산" value="12,340,000" unit="원" delta={2.4} accent />
```
`delta > 0` 상승(빨강) · `< 0` 하락(파랑) · `0` 보합. 화살표/틴트 자동. 커스텀은 `deltaLabel`.

### `Badge` — 상태 pill
```tsx
<Badge tone="success" label="체결" />
<Badge tone="loss" label="-1.2%" dot size="sm" />
```
`tone`: `success` | `warn` | `loss` | `info` | `neutral` | `brand` · `size`: `sm` | `md` · `dot`.

### `PrimaryButton` — 브랜드 액션 버튼
```tsx
<PrimaryButton label="매수 주문" variant="primary" loading={submitting} onPress={submit} />
<PrimaryButton label="매도" variant="sell" />
<PrimaryButton label="취소" variant="ghost" fullWidth={false} />
```
`variant`: `primary`(빨강) | `sell`(파랑) | `ghost` · `size`: `md` | `lg`.
상태: `disabled`(감쇠) / `loading`(스피너) / pressed(자동 딤). primary 는 브랜드 발광 그림자.

### `ConnectionPill` — 백엔드 연결 상태
```tsx
<ConnectionPill connected={wsConnected} />
```
연결됨(녹색 dot + 펄스) / 끊김(회색 dot). 상태 boolean 은 호출부에서 주입.

### `EmptyState` — 빈 목록 / 미연결 표준
```tsx
<EmptyState icon="server-outline" title="연결된 인스턴스가 없습니다"
  description="설정에서 백엔드를 연결하세요."
  actionLabel="인스턴스 추가" onAction={() => router.push('/instance-add')} />
```
`icon`: Ionicons 이름 · `tone`: `neutral` | `brand`.

### `Skeleton` / `SkeletonGroup` — 로딩
```tsx
<Skeleton width="100%" height={16} />
<SkeletonGroup lines={3} />
```

---

## 4. 사용 규칙 요약

- 새 화면/컴포넌트는 위 토큰 · 컴포넌트를 먼저 재사용. 유사 UI 를 재구현하지 말 것.
- 색은 항상 `Colors.*` (틴트/보더는 `*Bg` / `*Border`). 하드코딩 hex 금지.
- 그림자는 `Elevation.*`, 그라데이션은 `Gradient.*`.
- 트레이딩 방향 색은 반드시 `profit`(빨강)/`loss`(파랑) — 임의로 뒤집지 말 것.
- 편집 후 `npx tsc --noEmit` 통과 확인.

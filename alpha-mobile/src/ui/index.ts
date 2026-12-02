// 알파시스템 프리미엄 UI 컴포넌트 배럴 (선택적 진입점)
// 화면에서 한 곳에서 import 하고 싶을 때 사용:
//   import { Card, StatCard, Badge, PrimaryButton, ConnectionPill, EmptyState, Skeleton } from '@/src/ui';
// 기존 상대경로 import 도 그대로 동작 (하위호환).

export { default as Card } from './Card';
export type { CardVariant } from './Card';

export { default as StatCard } from './StatCard';

export { default as Badge } from './Badge';
export type { BadgeTone, BadgeSize } from './Badge';

export { default as PrimaryButton } from './PrimaryButton';
export type { ButtonVariant, ButtonSize } from './PrimaryButton';

export { default as ConnectionPill } from './ConnectionPill';

export { default as EmptyState } from './EmptyState';

export { default as Skeleton, SkeletonGroup } from './Skeleton';

// D13 — 체결 알림 토스트 (전역 오버레이)
export { default as FillToast } from './FillToast';

// 커뮤니티 개인 알림 배너 (WS community_notify — 내 글에 새 댓글)
export { default as CommunityNotifyToast } from './CommunityNotifyToast';

// 화면 밖으로 샌 오류 알림 배너 (조각 ⓑ-1 — ErrorUtils · 샌 promise 거절)
export { default as GlobalErrorToast } from './GlobalErrorToast';

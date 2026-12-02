// settingsSync — PC·폰이 「같은 값」을 보게 하는 번역기 (2026-10-11)
//
// ── 왜 생겼나 ──────────────────────────────────────────────────────────────
// 백엔드에는 이미 사용자별 설정 저장 API(`GET/PATCH /api/settings`)가 있었다.
// 그런데 폰은 `AsyncStorage`에만, PC는 `localStorage`에만 적고 있어서 둘 중
// 어느 쪽도 그 API를 안 썼다 — 서버는 있는데 아무도 동기화를 안 하고 있었다.
// 거기다 같은 개념을 서로 다른 이름으로 썼다(예: 총 매수금 제한 —
// 폰 `totalCap` · PC `totalBuyLimit` · 서버 `maxBuyTotal`). 그대로 복사하면
// 서버에 세 벌의 "같은 뜻, 다른 이름" 칸이 쌓인다.
//
// ── 무엇을 동기화하는가 ───────────────────────────────────────────────────
// ★전역값 9개★ — 매수금 제한(총액·종목당)·하락폭·배수·연속매수금지·
// 전략모드·AI모드·추천종목수·알림. 이름만 다르지 PC·폰이 완전히 같은 개념이다.
// ★1차 매도전략 6개★ — 목표선·분할매수(횟수·간격)·분할매도(횟수·간격)·손절선.
// PC는 회차 슬롯이 1개뿐이고(폼 기본값 1벌), 폰은 1~10차를 각각 저장한다
// (실측 — 둘 다 **실거래 상태가 아니라 폼 기본값**이다. PC 주석 "환경설정
// 값 = 전략폼 기본값", 폰 `rounds`도 설정 화면 밖에서는 안 읽힌다). 그래서
// PC의 그 1벌을 폰의 "1차"에 맞춰 동기화한다 — 폰의 2~10차는 PC에 아직
// 그 화면이 없어 당분간 폰 전용으로 남는다(값이 다른 게 아니라 PC에 없는
// 기능이다).
// ★안 맞춘 것★ 보유수량/보유선 모드(PC `holdQty`·`holdLineMode`·`holdLineDone`
// 대 폰 `targetWeight`·`holdMode`)는 이름도 값 모양도 달라 1:1로 단정할 근거가
// 없었다 — 추측으로 잇지 않는다(§178). 반복매매(`recursive`·
// `recursiveMaxCycles`)는 폰에 아예 그 칸이 없다.
//
// ── 값이 다른 말을 쓰는 자리 ──────────────────────────────────────────────
// `strategyMode`·`aiMode`: 서버·PC는 '실행'/'정지'·'포착'/'정지'를 쓰는데,
// 폰 저장소 기본값은 '중지'다(`aiModeHalt.ts`가 이미 적어 둔 사실 —
// "PC·백엔드·웹과 다른 말"). 폰에서 서버로 보낼 때는 이미 있는 정규화
// (`aiModeOption`과 같은 규칙)를 거쳐 보낸다 — 새 규칙을 만들지 않는다.
// `alarmSound`: 서버는 문자열("소리"/"무음"), PC·폰은 불린이라 변환한다.

import { aiModeOption } from './aiModeHalt';
import type { SystemSettings } from '../store/settings';

/** 서버가 쓰는 이름의 공통 설정 — PATCH 본문으로 그대로 보낸다. */
export interface CommonServerSettings {
  maxBuyTotal?: string;
  maxBuyPerStock?: string;
  defaultBuyRatio?: string;
  defaultMultiplier?: string;
  consecutiveBuyBlock?: boolean;
  strategyMode?: string;
  aiMode?: string;
  recommendLimit?: string;
  alarmSound?: string;
  roundSettings?: Record<string, Round1Common>;
}

/** 1차 매도전략 중 PC·폰 둘 다 뜻이 분명한 칸만. */
export interface Round1Common {
  targetPct?: string;
  splitBuyN?: string;
  splitBuyInterval?: string;
  splitSellN?: string;
  splitSellInterval?: string;
  stopLossPct?: string;
}

const ROUND1_KEY = '1차';

/** ★`aiMode` 와 같은 판정★ 정확히 '정지' 인 값만 멈춘 것으로 본다. 폰 저장소
 * 기본값 '중지'는 PC·백엔드와 다른 말이고(`aiModeHalt.ts` 가 이미 실측한
 * 사실), 이 칸도 같은 자리(손잡이 없는 DropTrigger, 폼 기본값일 뿐)라
 * '중지'를 '정지'로 **지어내 고치지 않는다** — '실행'(안 멈춤)으로 보낸다. */
function normalizeStrategyMode(raw: string | null | undefined): string {
  return raw === '정지' ? '정지' : '실행';
}

/** 폰 설정 → 서버가 읽는 공통 이름. PATCH 본문을 그대로 만든다. */
export function toServerCommon(s: SystemSettings): CommonServerSettings {
  const r1 = s.rounds?.[ROUND1_KEY];
  const payload: CommonServerSettings = {
    maxBuyTotal: s.totalCap,
    maxBuyPerStock: s.perStockCap,
    defaultBuyRatio: s.dropPct,
    defaultMultiplier: s.multiplier,
    consecutiveBuyBlock: s.blockContinuous,
    strategyMode: normalizeStrategyMode(s.strategyMode),
    aiMode: aiModeOption(s.aiMode),
    recommendLimit: s.recommendLimit,
    alarmSound: s.alertMode ? '소리' : '무음',
  };
  if (r1) {
    payload.roundSettings = {
      [ROUND1_KEY]: {
        targetPct: r1.targetPct,
        splitBuyN: r1.splitBuyN,
        splitBuyInterval: r1.splitBuyInterval,
        splitSellN: r1.splitSellN,
        splitSellInterval: r1.splitSellInterval,
        stopLossPct: r1.stopLossPct,
      },
    };
  }
  return payload;
}

/**
 * 서버 값을 폰 설정에 얹는다. ★서버가 이긴다★ — 다른 기기에서 마지막으로
 * 적은 값이 더 최신이라고 본다(토니 지시: 바뀔 때마다 서버에 적고, 실행할
 * 때 그 값을 가져온다). 서버에 없는 칸(처음 동기화)은 폰 값을 그대로 둔다.
 * ★2~10차·보유수량 등 못 맞춘 칸은 건드리지 않는다★ 폰 전용으로 남는다.
 */
export function applyServerCommon(
  local: SystemSettings,
  server: Partial<CommonServerSettings> | null | undefined,
): SystemSettings {
  if (!server) return local;
  const next: SystemSettings = { ...local };
  if (typeof server.maxBuyTotal === 'string') next.totalCap = server.maxBuyTotal;
  if (typeof server.maxBuyPerStock === 'string') next.perStockCap = server.maxBuyPerStock;
  if (typeof server.defaultBuyRatio === 'string') next.dropPct = server.defaultBuyRatio;
  if (typeof server.defaultMultiplier === 'string') next.multiplier = server.defaultMultiplier;
  if (typeof server.consecutiveBuyBlock === 'boolean') next.blockContinuous = server.consecutiveBuyBlock;
  if (typeof server.strategyMode === 'string') next.strategyMode = server.strategyMode;
  if (typeof server.aiMode === 'string') next.aiMode = server.aiMode;
  if (typeof server.recommendLimit === 'string') next.recommendLimit = server.recommendLimit;
  if (typeof server.alarmSound === 'string') next.alertMode = server.alarmSound === '소리';

  const r1 = server.roundSettings?.[ROUND1_KEY];
  if (r1) {
    const prevR1 = local.rounds?.[ROUND1_KEY];
    next.rounds = {
      ...local.rounds,
      [ROUND1_KEY]: {
        // ★안 맞춘 칸은 폰이 가진 값을 지킨다★ targetWeight·holdMode 는 서버에
        //   없으니 덮어쓰지 않는다.
        targetWeight: prevR1?.targetWeight ?? '',
        holdMode: prevR1?.holdMode ?? '목표가보유',
        targetPct: typeof r1.targetPct === 'string' ? r1.targetPct : prevR1?.targetPct ?? '',
        splitBuyN: typeof r1.splitBuyN === 'string' ? r1.splitBuyN : prevR1?.splitBuyN ?? '',
        splitBuyInterval:
          typeof r1.splitBuyInterval === 'string' ? r1.splitBuyInterval : prevR1?.splitBuyInterval ?? '',
        splitSellN: typeof r1.splitSellN === 'string' ? r1.splitSellN : prevR1?.splitSellN ?? '',
        splitSellInterval:
          typeof r1.splitSellInterval === 'string' ? r1.splitSellInterval : prevR1?.splitSellInterval ?? '',
        stopLossPct: typeof r1.stopLossPct === 'string' ? r1.stopLossPct : prevR1?.stopLossPct ?? '',
      },
    };
  }
  return next;
}

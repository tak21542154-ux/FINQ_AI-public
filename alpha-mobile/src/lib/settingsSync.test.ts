// settingsSync 시험 — PC·폰이 "같은 값"을 보는지 못질한다 (2026-10-11)
//
// 서버 공통 이름(maxBuyTotal 등)과 폰 이름(totalCap 등)이 왕복해서
// 값이 안 바뀌는지, 서버에 없는 칸(2~10차·targetWeight 등)이 안 사라지는지,
// 전략모드/AI모드의 낡은 말('중지')이 서버로 그대로 새지 않는지를 잰다.

import { describe, it, expect } from 'vitest';
import { toServerCommon, applyServerCommon } from './settingsSync';
import { DEFAULT_SETTINGS, type SystemSettings } from '../store/settings';

function clone(s: SystemSettings): SystemSettings {
  return JSON.parse(JSON.stringify(s));
}

describe('toServerCommon — 폰 값 → 서버 이름', () => {
  it('전역값 9개가 서버 이름으로 그대로 실린다', () => {
    const s = clone(DEFAULT_SETTINGS);
    s.totalCap = '1000000';
    s.perStockCap = '500000';
    s.dropPct = '-1.5%';
    s.multiplier = '2배수';
    s.blockContinuous = false;
    s.recommendLimit = '20';
    s.alertMode = false;

    const out = toServerCommon(s);
    expect(out.maxBuyTotal).toBe('1000000');
    expect(out.maxBuyPerStock).toBe('500000');
    expect(out.defaultBuyRatio).toBe('-1.5%');
    expect(out.defaultMultiplier).toBe('2배수');
    expect(out.consecutiveBuyBlock).toBe(false);
    expect(out.recommendLimit).toBe('20');
    expect(out.alarmSound).toBe('무음');
  });

  it('★알림이 켜져 있으면 "소리"다★', () => {
    const s = clone(DEFAULT_SETTINGS);
    s.alertMode = true;
    expect(toServerCommon(s).alarmSound).toBe('소리');
  });

  describe('★낡은 말이 서버로 새지 않는다★', () => {
    it('폰 기본값 "중지"는 "실행"으로 나간다 — aiMode 와 같은 전례', () => {
      // ★추측이 아니다★ `aiModeHalt.ts` 가 이미 근거를 남겨 뒀다 — 폰 저장소
      //   기본값 '중지'는 PC·백엔드와 다른 말이고, 실측으로도 "멈추지 않는다"가
      //   사실이었다(§178 — 그 조각이 코드로 확인했다). strategyMode 도 같은
      //   자리(폼 기본값, DropTrigger 로만 보여주고 손잡이가 없다)라 같은 규칙을
      //   따른다 — '정지' 라는 **정확한 값**만 멈춘 것으로 본다.
      const s = clone(DEFAULT_SETTINGS);
      s.strategyMode = '중지';
      expect(toServerCommon(s).strategyMode).toBe('실행');
    });

    it('"중지"가 아닌 다른 모르는 값도 "실행"으로 나간다', () => {
      const s = clone(DEFAULT_SETTINGS);
      s.strategyMode = '아무값';
      expect(toServerCommon(s).strategyMode).toBe('실행');
    });

    it('정확히 "정지"면 "정지"로 나간다', () => {
      const s = clone(DEFAULT_SETTINGS);
      s.strategyMode = '정지';
      expect(toServerCommon(s).strategyMode).toBe('정지');
    });

    it('aiMode 도 같은 규칙 — 기본값 "중지"는 "정지"가 아니라 아이모드정규화를 거친다', () => {
      const s = clone(DEFAULT_SETTINGS);
      s.aiMode = '중지';
      // aiModeOption: '정지'가 아니면 '포착'(halted=false) — 기존 폰 로직 재사용 확인.
      expect(toServerCommon(s).aiMode).toBe('포착');
    });

    it('aiMode 가 정확히 "정지"면 "정지"로 나간다', () => {
      const s = clone(DEFAULT_SETTINGS);
      s.aiMode = '정지';
      expect(toServerCommon(s).aiMode).toBe('정지');
    });
  });

  it('1차 매도전략 6개가 roundSettings["1차"] 로 실린다', () => {
    const s = clone(DEFAULT_SETTINGS);
    s.rounds['1차'] = {
      ...s.rounds['1차'],
      targetPct: '5%',
      splitBuyN: '3',
      splitBuyInterval: '60',
      splitSellN: '2',
      splitSellInterval: '30',
      stopLossPct: '-5%',
    };
    const out = toServerCommon(s);
    expect(out.roundSettings?.['1차']).toEqual({
      targetPct: '5%',
      splitBuyN: '3',
      splitBuyInterval: '60',
      splitSellN: '2',
      splitSellInterval: '30',
      stopLossPct: '-5%',
    });
  });

  it('2~10차는 서버로 안 나간다(roundSettings 에 없다)', () => {
    const s = clone(DEFAULT_SETTINGS);
    s.rounds['2차'] = { ...s.rounds['2차'], targetPct: '7%' };
    const out = toServerCommon(s);
    expect(out.roundSettings?.['2차']).toBeUndefined();
  });
});

describe('applyServerCommon — 서버 값 → 폰 설정', () => {
  it('서버 값이 전역값 9개를 덮어쓴다', () => {
    const local = clone(DEFAULT_SETTINGS);
    const next = applyServerCommon(local, {
      maxBuyTotal: '2000000',
      maxBuyPerStock: '700000',
      defaultBuyRatio: '-2%',
      defaultMultiplier: '3배수',
      consecutiveBuyBlock: true,
      strategyMode: '실행',
      aiMode: '포착',
      recommendLimit: '15',
      alarmSound: '소리',
    });
    expect(next.totalCap).toBe('2000000');
    expect(next.perStockCap).toBe('700000');
    expect(next.dropPct).toBe('-2%');
    expect(next.multiplier).toBe('3배수');
    expect(next.blockContinuous).toBe(true);
    expect(next.strategyMode).toBe('실행');
    expect(next.aiMode).toBe('포착');
    expect(next.recommendLimit).toBe('15');
    expect(next.alertMode).toBe(true);
  });

  it('알림이 "무음"이면 alertMode 는 false', () => {
    const local = clone(DEFAULT_SETTINGS);
    const next = applyServerCommon(local, { alarmSound: '무음' });
    expect(next.alertMode).toBe(false);
  });

  it('서버 응답이 null/undefined 면 로컬을 그대로 돌려준다', () => {
    const local = clone(DEFAULT_SETTINGS);
    expect(applyServerCommon(local, null)).toBe(local);
    expect(applyServerCommon(local, undefined)).toBe(local);
  });

  it('서버에 없는 칸은 로컬 값을 지킨다(처음 동기화)', () => {
    const local = clone(DEFAULT_SETTINGS);
    local.totalCap = '내_값_그대로';
    const next = applyServerCommon(local, { maxBuyPerStock: '999' });
    expect(next.totalCap).toBe('내_값_그대로');
    expect(next.perStockCap).toBe('999');
  });

  it('★2~10차는 안 건드린다★ 1차만 서버 값을 받는다', () => {
    const local = clone(DEFAULT_SETTINGS);
    local.rounds['2차'] = { ...local.rounds['2차'], targetPct: '내_2차_값' };
    const next = applyServerCommon(local, {
      roundSettings: { '1차': { targetPct: '서버_1차_값' } },
    });
    expect(next.rounds['1차'].targetPct).toBe('서버_1차_값');
    expect(next.rounds['2차'].targetPct).toBe('내_2차_값');
  });

  it('★못 맞춘 칸(targetWeight·holdMode)은 1차여도 로컬 값을 지킨다★', () => {
    const local = clone(DEFAULT_SETTINGS);
    local.rounds['1차'] = { ...local.rounds['1차'], targetWeight: '77%', holdMode: '손절선사용' };
    const next = applyServerCommon(local, {
      roundSettings: { '1차': { targetPct: '서버값' } },
    });
    expect(next.rounds['1차'].targetWeight).toBe('77%');
    expect(next.rounds['1차'].holdMode).toBe('손절선사용');
    expect(next.rounds['1차'].targetPct).toBe('서버값');
  });
});

describe('왕복 — 서버에 보낸 값을 그대로 받으면 똑같다', () => {
  it('전역값 9개 + 1차 6개가 toServerCommon → applyServerCommon 왕복에서 보존된다', () => {
    const s = clone(DEFAULT_SETTINGS);
    s.totalCap = '1234';
    s.perStockCap = '5678';
    s.dropPct = '-3%';
    s.multiplier = '5배수';
    s.blockContinuous = false;
    s.strategyMode = '정지';
    s.aiMode = '정지';
    s.recommendLimit = '7';
    s.alertMode = false;
    s.rounds['1차'] = {
      ...s.rounds['1차'],
      targetPct: '10%',
      splitBuyN: '4',
      splitBuyInterval: '45',
      splitSellN: '3',
      splitSellInterval: '20',
      stopLossPct: '-8%',
    };

    const server = toServerCommon(s);
    const back = applyServerCommon(clone(DEFAULT_SETTINGS), server);

    expect(back.totalCap).toBe(s.totalCap);
    expect(back.perStockCap).toBe(s.perStockCap);
    expect(back.dropPct).toBe(s.dropPct);
    expect(back.multiplier).toBe(s.multiplier);
    expect(back.blockContinuous).toBe(s.blockContinuous);
    expect(back.strategyMode).toBe(s.strategyMode);
    expect(back.aiMode).toBe(s.aiMode);
    expect(back.recommendLimit).toBe(s.recommendLimit);
    expect(back.alertMode).toBe(s.alertMode);
    expect(back.rounds['1차'].targetPct).toBe(s.rounds['1차'].targetPct);
    expect(back.rounds['1차'].splitBuyN).toBe(s.rounds['1차'].splitBuyN);
    expect(back.rounds['1차'].stopLossPct).toBe(s.rounds['1차'].stopLossPct);
  });
});

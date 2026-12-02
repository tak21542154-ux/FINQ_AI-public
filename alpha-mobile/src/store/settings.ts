// 시스템 환경설정 영속 저장 (AsyncStorage)
// 매수금 제한 / 매수전략 / 회차별 매도전략 / 시스템 트레이딩 / 기본 설정

import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../api/client';
import { toServerCommon, applyServerCommon } from '../lib/settingsSync';

const STORAGE_KEY = 'alpha_system_settings_v1';

/**
 * 한 회차(1차~10차)의 매도전략 한 벌.
 *
 * ★따로 이름을 준 사유(조각 `ᵈʳᵛ-ᵖʰⁿʳⁿᵈᵏᵉᵉᵖ` · 2026-10-08)★ 「시스템」 탭의 회차
 * 격자는 열 칸을 고르게 해 두고도 ⟪고른 회차의 값을 읽거나 지키는 코드가 0곳⟫
 * 이었다 — [적용] 이 고른 회차 하나만 적고 ★나머지 아홉을 기본값으로 되돌렸다★.
 * 그 열 벌을 다루는 한 벌(`src/lib/systemRoundDraft.ts`)이 이 이름을 쓴다.
 */
export interface RoundSellSettings {
  targetPct: string;
  targetWeight: string;
  holdMode: string;
  splitBuyN: string;
  splitBuyInterval: string;
  splitSellN: string;
  splitSellInterval: string;
  stopLossPct: string;
}

export interface SystemSettings {
  // 매수금 제한
  totalCap: string;
  perStockCap: string;

  // 매수전략
  dropPct: string;       // '-0.5%'
  multiplier: string;    // '1배수'
  round: string;         // '1차'
  blockContinuous: boolean;

  // 회차별 매도전략 (1차~10차 각각)
  rounds: Record<string, RoundSellSettings>;

  // 시스템 트레이딩
  strategyMode: string;
  aiMode: string;
  recommendLimit: string;

  // 기본
  alertMode: boolean;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  totalCap: '',
  perStockCap: '',
  dropPct: '-0.5%',
  multiplier: '1배수',
  round: '1차',
  blockContinuous: true,
  rounds: Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      `${i + 1}차`,
      {
        targetPct: '',
        targetWeight: '0%',
        holdMode: '목표가보유',
        splitBuyN: '',
        splitBuyInterval: '',
        splitSellN: '',
        splitSellInterval: '',
        stopLossPct: '',
      },
    ]),
  ),
  strategyMode: '중지',
  aiMode: '중지',
  recommendLimit: '',
  alertMode: true,
};

/**
 * 읽기 한 번의 결과 — ★⟪아직 안 적었다⟫ 와 ⟪못 읽었다⟫ 를 가린다★
 * (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃᶦˡ` · 2026-10-08).
 *
 * `readFailed === true` 면 ★`settings` 는 기본값이고 ⟪저장소에 무엇이 있는지 모른다⟫★ —
 * 그 위에 덮어쓰면 고객이 적어 둔 것이 영영 사라진다. 부르는 자리가 그것을 알아야 한다.
 */
export interface SystemSettingsLoad {
  settings: SystemSettings;
  /** 저장소를 읽거나 해석하지 못했다. ★「저장된 것이 없다」와 다른 말이다★. */
  readFailed: boolean;
}

/**
 * 「시스템」 탭 폼이 부르는 자리 — ★못 읽었음을 돌려준다★
 * (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃᶦˡ` · 2026-10-08).
 *
 * ★종전에는 `catch { return DEFAULT_SETTINGS }` 하나였다★ 그래서 ⟪한 번도 안 적은
 *   고객⟫ 과 ⟪열 벌을 적어 두었는데 이번에 못 읽은 고객⟫ 이 화면에서 ★한 글자도
 *   구별되지 않았다★. 뒤쪽 고객에게는 빈 폼이 열리고 — 이 화면의 「적어 두신 회차」
 *   줄까지 ⟪0개⟫ 로 서서 ★「안 적으셨다」 고 거짓을 말했다★. 그 상태에서 [적용] 을
 *   누르면 ⟪읽지 못한 열 벌 위에⟫ 빈 한 벌이 덮여 ★되돌릴 수 없이 사라졌다★.
 *
 * ★던지는 갈래를 세어 둔다(§178 · 추측 0건)★
 *   ⑰ `getItem` 이 reject 한다 — ★이 셋 중 가장 실제적이다★. 안드로이드 AsyncStorage
 *      는 SQLite(`RKStorage`)라 DB 를 열지 못하면(파일 손상 `database disk image is
 *      malformed` · 저널 쓸 공간이 없음) 읽기가 거절된다. ⟪쓰기⟫ 쪽의 같은 갈래는
 *      앞 조각 `ᵈʳᵛ-ᵖʰⁿˢᵛᶠᵃⁱˡ` 이 이미 세어 닫았다 — 이것은 그 반쪽이다.
 *   ⑱ `JSON.parse` 가 던진다 — 돌아온 글자가 온전한 JSON 이 아닐 때. 이 키를 쓰는
 *      코드는 이 파일뿐이라(grep) 우리가 반쪽을 쓰는 길은 없다 ⟹ 외부에서 들어오는
 *      갈래다(안드로이드 자동 백업 복원 · 기기 이전). ★⑰ 보다 드물다 — 그렇게 적는다★.
 *   ⑲ 해석은 됐는데 객체가 아니다 — 저장은 늘 온전한 객체를 적으므로 ★이론뿐★ 이다.
 *      (그래도 `readFailed` 로 센다 — 그 꼴을 폼에 펼치면 쓰레기 칸이 생긴다.)
 *
 * ★던지지 않는다★ 돌려줌으로만 말한다 — 화면에 무엇을 적을지는 부르는 자리의 몫이다.
 */
export async function loadSystemSettingsResult(): Promise<SystemSettingsLoad> {
  let result: SystemSettingsLoad;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    // ★아무것도 없는 것은 실패가 아니다★ 처음 열어 본 고객이다 — 잃을 값이 0건이다.
    if (!raw) {
      result = { settings: DEFAULT_SETTINGS, readFailed: false };
    } else {
      const parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        result = { settings: DEFAULT_SETTINGS, readFailed: true };
      } else {
        result = { settings: { ...DEFAULT_SETTINGS, ...parsed }, readFailed: false };
      }
    }
  } catch (e) {
    console.warn('[settings] load error', e);
    result = { settings: DEFAULT_SETTINGS, readFailed: true };
  }

  // ★서버 공통값을 얹는다(2026-10-11)★ PC에서 마지막으로 적은 값이 폰보다
  //   최신일 수 있다 — 토니 지시: 실행할 때마다 서버에서 가져온다.
  //   ★로컬 읽기 실패와는 다른 실패다★ 서버가 안 닿아도(오프라인·로그인 전)
  //   `readFailed` 를 건드리지 않는다 — 그건 "로컬 저장본이 깨졌다"는 뜻이지
  //   "서버에 못 닿았다"는 뜻이 아니다(§178, 둘을 섞으면 고객이 저장이 망가진
  //   줄 오해한다).
  try {
    const server = await api.getUserSettings();
    if (server) {
      result = { settings: applyServerCommon(result.settings, server), readFailed: result.readFailed };
    }
  } catch (e) {
    console.warn('[settings] server sync(load) 건너뜀', e);
  }

  return result;
}

/**
 * 종전 그대로의 자리 — ★읽기 실패를 기본값으로 삼는다★.
 * 덮어쓸 일이 없는 ⟪읽기 전용⟫ 호출자에게는 그것이 맞다(`app/ai-picks.tsx` 는
 * `recommendLimit` 한 칸만 본다 — 못 읽으면 종전 기본값으로 가면 그만이다).
 * ★폼처럼 ⟪되써는⟫ 화면은 `loadSystemSettingsResult` 를 쓸 것★.
 */
export async function loadSystemSettings(): Promise<SystemSettings> {
  return (await loadSystemSettingsResult()).settings;
}

/**
 * 「적용」이 부르는 자리 — ★썼는가를 돌려준다(조각 `ᵈʳᵛ-ᵖʰⁿˢᵛᶠᵃⁱˡ` · 2026-10-08)★
 *
 * ★종전에는 `Promise<void>` 라 ⟪써지지 않았다⟫ 를 부르는 자리가 알 길이 0곳이었다★
 *   그래서 「시스템」 탭 [적용] 은 쓰기가 넘어진 회에도 「이 휴대폰에 저장했습니다 /
 *   그대로 남아 있습니다」 를 ★똑같이★ 띄웠다 — 그 한 마디가 이 폼의
 *   ⟪유일한 약속⟫ 이다(`src/lib/systemFormScope.ts`).
 *   `AsyncStorage.setItem` 이 reject 하는 갈래는 실제로 있다 — 기기 저장공간이 없을 때,
 *   안드로이드 SQLite 가 쓰기를 거절할 때(`SQLITE_FULL`·`database or disk is full`),
 *   저장소가 깨져 열리지 않을 때. 그때 고객은 「남았다」 로 읽고 화면을 나가
 *   ★정성껏 적은 열 벌을 영영 잃었다★.
 *
 * ★돌려줌으로만 말한다★ 던지지 않는다 — 고객 화면에 무엇을 적을지는 부르는 자리의
 * 몫이다. `true` = 저장소에 들어갔다 · `false` = 들어가지 않았다.
 */
export async function saveSystemSettings(s: SystemSettings): Promise<boolean> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch (e) {
    console.warn('[settings] save error', e);
    return false;
  }

  // ★서버에도 올린다(2026-10-11, 베스트에포트)★ 토니 지시 — 바뀔 때마다 서버에
  //   적어야 PC 가 다음에 열 때 이 값을 받는다. ★로컬 저장 성공 여부(반환값)는
  //   이 네트워크 호출과 무관하다★ — 오프라인에서도 폰 저장은 그대로 되고,
  //   서버 반영은 다음 기회(다음 저장·재시도)로 미뤄진다. 실패해도 이 함수의
  //   반환값·호출자 동작은 한 글자도 안 바뀐다(기존 548개 vitest 계약 유지).
  try {
    await api.patchUserSettings(toServerCommon(s) as unknown as Record<string, unknown>);
  } catch (e) {
    console.warn('[settings] server sync(save) 건너뜀', e);
  }

  return true;
}

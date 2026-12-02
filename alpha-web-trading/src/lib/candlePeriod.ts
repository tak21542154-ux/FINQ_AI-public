/**
 * candlePeriod.ts — 캔들차트의 ⟪일봉 / 주봉 / 월봉⟫ 한 벌.
 *
 * ★종전 결함★ `CandleChart.tsx` 의 「일봉 · 주봉 · 월봉」 세그먼트는 `range` 상태를
 * ★버튼 색칠에만★ 썼다(`:101`). 받아 그리는 자료는 늘 브릿지 `/history` 의 일봉이라,
 * 고객이 「월봉」 을 눌러 그 칸이 빨갛게 켜져도 ★화면의 캔들은 일봉 그대로★ 였다.
 * ⇒ 화면이 ⟪월봉⟫ 이라고 적어 두고 일봉을 보여 주던 자리다(§178).
 *
 * ★왜 합산인가★ 브릿지는 일봉 하나만 준다 — `bridge_server.py` 의 차트 TR 은
 * `opt10081`(일봉) 하나이고 응답도 `min(cnt, 60)` 으로 ★60개에서 끊긴다★.
 * 주봉·월봉은 ⟪그 일봉을 묶어 만드는 것⟫ 이 정본 계산이다(시가=구간 첫 시가 ·
 * 종가=구간 마지막 종가 · 고가=최대 · 저가=최소 · 거래량=합).
 *
 * ★가장 오래된 구간은 버린다★ 60일 창의 시작은 ⟪구간 중간⟫ 이다. 그 주/달의 앞쪽
 * 일봉이 창 밖에 있으므로 그 구간의 시가·고가·저가는 ★그 구간의 값이 아니다★ —
 * 없는 값을 지어내지 않으려면 그 한 구간을 빼는 것이 옳다. 완결된 구간이 0개면
 * 빈 상태와 ⟪사유⟫ 를 낸다(일봉으로 보라고 적는다).
 */

export type CandlePeriod = "일봉" | "주봉" | "월봉";

/** 세그먼트 버튼과 합산이 ⟪같은 목록⟫ 을 본다 — 갈라지면 한쪽이 또 거짓을 말한다. */
export const CANDLE_PERIODS: readonly CandlePeriod[] = ["일봉", "주봉", "월봉"] as const;

export type Candle = {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

/** `YYYY-MM-DD` → UTC epoch. 꼴이 틀리거나 ⟪없는 날⟫ 이면 null(지어내지 않는다). */
function dayUtc(date: string): number | null {
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return t;
}

function ymd(t: number): string {
  const d = new Date(t);
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mo}-${day}`;
}

/**
 * 그 날이 속한 구간의 열쇠. 주봉은 ★그 주의 월요일★(ISO), 월봉은 `YYYY-MM`.
 * 읽을 수 없는 날짜면 null.
 */
export function candleBucketKey(date: string, period: CandlePeriod): string | null {
  const t = dayUtc(date);
  if (t === null) return null;
  if (period === "일봉") return ymd(t);
  if (period === "월봉") return ymd(t).slice(0, 7);
  const dow = new Date(t).getUTCDay(); // 0=일 … 6=토
  const back = (dow + 6) % 7; // 월=0 … 일=6
  return ymd(t - back * DAY_MS);
}

function usable(c: Candle): boolean {
  if (!c || typeof c.date !== "string") return false;
  if (dayUtc(c.date) === null) return false;
  return [c.open, c.high, c.low, c.close].every((v) => typeof v === "number" && Number.isFinite(v));
}

/**
 * 일봉을 구간으로 묶는다. `일봉` 이면 ★받은 것을 그대로★ 돌려준다(기본 화면은
 * 한 픽셀도 바뀌지 않는다). 주봉·월봉은 완결된 구간만 돌려준다.
 */
export function aggregateCandles(daily: readonly Candle[], period: CandlePeriod): Candle[] {
  if (!Array.isArray(daily)) return [];
  if (period === "일봉") return daily as Candle[];

  const buckets: { key: string; rows: Candle[] }[] = [];
  for (const c of daily) {
    if (!usable(c)) continue;
    const key = candleBucketKey(c.date, period);
    if (key === null) continue;
    const last = buckets[buckets.length - 1];
    if (last && last.key === key) last.rows.push(c);
    else buckets.push({ key, rows: [c] });
  }

  // ★첫 구간은 잘려 있다★ — 창의 시작이 구간 중간이라 그 구간의 시·고·저가를 모른다.
  if (buckets.length <= 1) return [];

  return buckets.slice(1).map((b) => {
    const rows = b.rows;
    const first = rows[0];
    const last = rows[rows.length - 1];
    return {
      date: first.date,
      open: first.open,
      close: last.close,
      high: rows.reduce((h, r) => Math.max(h, r.high), rows[0].high),
      low: rows.reduce((l, r) => Math.min(l, r.low), rows[0].low),
      volume: rows.reduce((v, r) => v + (Number.isFinite(r.volume) ? r.volume : 0), 0),
    };
  });
}

/**
 * 주봉·월봉일 때 ⟪무엇으로 만든 값인지⟫ 를 화면에 적는 한 줄. 일봉이면 null
 * (적을 것이 없다). 고객이 「월봉 3개」 를 ⟪시장 전체의 월봉⟫ 으로 읽지 않게 한다.
 */
export function candleSourceNote(
  dailyCount: number,
  shownCount: number,
  period: CandlePeriod,
): string | null {
  if (period === "일봉") return null;
  if (!Number.isFinite(dailyCount) || dailyCount <= 0) return null;
  if (!Number.isFinite(shownCount) || shownCount <= 0) return null;
  return `일봉 ${dailyCount}개 합산 · ${period} ${shownCount}개`;
}

export type CandleEmptyView = { icon: string; title: string; hint: string };

const MARKET_HINT = "장 시간(09:00~15:30)에 실시간 캔들이 쌓입니다.";

/**
 * 조회가 어떻게 끝났는가. ★「못 물어본 회」 와 「물어봤더니 0개인 회」 를 가른다★
 *
 * ★왜 생겼나(2026-10-16)★ `CandleChart.tsx` 의 조회 둘(`/history`·`/quote`)은
 * `catch {}` 로 사정을 통째로 버렸고, `r.ok`·`d.ok` 가 거짓인 회도 그냥 지나갔다.
 * 그래서 ⟪브릿지가 안 떠 있는 회⟫·⟪키움 로그인이 안 된 회⟫ 에도 캔들이 0개인
 * 채로 아래 ⓑ 가 서서 화면이 ★「차트 데이터를 불러오는 중」 을 영원히★ 적었다 —
 * 고객은 무엇을 해야 하는지 알 길이 0개였다(§178).
 *
 * ★브릿지는 ⟪200 에 `ok:false`⟫ 로 답한다★ `bridge_server.py:1116` 이 키움
 * 미연결이면 `{"ok": false, "error": "not connected"}` 를 ★HTTP 200★ 으로 준다
 * ⇒ `r.ok` 만 보면 성공으로 읽힌다. 그래서 `not-connected` 를 따로 센다.
 */
export type CandleLoad =
  /** 아직 답을 기다린다. */
  | { kind: "loading" }
  /** 캔들이 들어왔다. */
  | { kind: "ready" }
  /** 조회 자체가 안 됐다 — 브릿지가 안 떠 있다(`fetch` 가 던졌다). */
  | { kind: "bridge-down" }
  /** 브릿지는 떴는데 ★키움 로그인이 안 됐다★(`ok:false · "not connected"`). */
  | { kind: "not-connected" }
  /** 브릿지가 HTTP 오류로 답했다. */
  | { kind: "http"; status: number }
  /** 연결은 됐는데 ★일봉이 0개로 왔다★(TR 시간초과·없는 종목). 서버가 사유를 말한 회는 그 말을 싣는다. */
  | { kind: "no-data"; note?: string };

/** 실패한 회인가 — ⟪기다리는 중⟫ 과 ⟪들어온 중⟫ 만 실패가 아니다. */
export function candleLoadFailed(load: CandleLoad): boolean {
  return load.kind !== "loading" && load.kind !== "ready";
}

/**
 * 그릴 캔들이 0개인 회의 ⟪사유⟫. 다섯을 가른다 —
 * ⓐ 종목을 안 고름 · ⓑ 아직 못 받음 · ⓒ ★받았지만 그 구간이 완결되지 않음★ ·
 * ⓓ ★못 물어봤음(브릿지·키움·HTTP)★ · ⓔ ★물어봤는데 0개★.
 * 종전에는 ⓒ 가 ⓑ 와 같은 문장("불러오는 중")이라 ⟪영원히 오는 중⟫ 으로 보였고,
 * ⓓ·ⓔ 도 ⓑ 와 같은 문장이라 ★고칠 수 있는 고장을 고객이 못 봤다★.
 *
 * ★일봉이 ⟪이미 있는⟫ 회는 조회 상태를 보지 않는다★ 그 회의 빈 화면은 ⓒ(합산
 * 구간이 모자람)이 사유이고, 뒤늦게 폴링 한 번이 실패한 것이 사유가 아니다.
 */
export function candleEmptyView(
  hasCode: boolean,
  dailyCount: number,
  period: CandlePeriod,
  load: CandleLoad = { kind: "loading" },
): CandleEmptyView {
  if (!hasCode) return { icon: "🔍", title: "종목을 선택하세요", hint: MARKET_HINT };
  const n = Number.isFinite(dailyCount) && dailyCount > 0 ? dailyCount : 0;

  // ⓓ·ⓔ — ★일봉이 0개인 회만★ 조회 상태가 사유를 안다.
  if (n === 0) {
    switch (load.kind) {
      case "bridge-down":
        return {
          icon: "🔌",
          title: "브릿지에 연결할 수 없습니다",
          hint: "캔들은 키움 브릿지를 거쳐 들어옵니다. 브릿지 프로그램이 실행 중인지 확인하세요.",
        };
      case "not-connected":
        return {
          icon: "🔑",
          title: "키움에 로그인되지 않았습니다",
          hint: "브릿지는 실행 중입니다 — 키움 OpenAPI 로그인을 끝내면 캔들이 들어옵니다.",
        };
      case "http":
        return {
          icon: "⚠️",
          title: "차트를 불러오지 못했습니다",
          hint: `브릿지가 HTTP ${load.status} 로 답했습니다. 잠시 뒤 다시 시도하세요.`,
        };
      case "no-data":
        return {
          icon: "📭",
          title: "이 종목의 일봉이 0개로 왔습니다",
          // ★사유는 서버가 안다★ 말한 회는 그 말을 그대로 적고, 안 말한 회는 지어내지 않는다.
          hint: load.note && load.note.trim() !== ""
            ? load.note
            : "브릿지는 연결됐지만 조회가 비어 돌아왔습니다. 종목코드를 확인하거나 잠시 뒤 다시 시도하세요.",
        };
      default:
        // ⓑ — 아직 기다리는 중(`loading`)이거나, 들어왔다는데 0개인 회.
        return { icon: "📊", title: "차트 데이터를 불러오는 중", hint: MARKET_HINT };
    }
  }

  // ⓑ(일봉인데 0개는 위에서 끝났다) · ⓒ
  if (period === "일봉") {
    return { icon: "📊", title: "차트 데이터를 불러오는 중", hint: MARKET_HINT };
  }
  return {
    icon: "📊",
    title: `${period}을 만들 자료가 모자랍니다`,
    hint: `받은 일봉이 ${n}개뿐이라 완결된 ${period} 구간이 없습니다. 일봉으로 보세요.`,
  };
}

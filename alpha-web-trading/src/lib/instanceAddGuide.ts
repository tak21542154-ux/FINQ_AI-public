/**
 * instanceAddGuide — 웹 왼쪽 기둥의 「새 인스턴스 추가」 창이 ⟪무엇을 할 수 없는지⟫ 를
 * 적고 **실제로 계좌를 만들 수 있는 자리**를 짚는 글자 한 벌 (순수 · 웹)
 *
 * ★왜 있나 — 2026-10-17 에 소스로 셌다(§178 · 추측 0건)★
 * 그 창은 ⟪가짜 성공 화면⟫ 이었다. [추가] 단추가 `setShowAddModal(false)` **하나**라
 * [취소] 와 글자만 다른 같은 동작이었고, `<select>` 에 `value`·`onChange` 가 0건 ·
 * 세 `<input>` 에 state 가 0건이었다. 그리고 웹 `src/` 전체에
 * `POST /api/instances` 가 ★0건★ 이다 — 웹에는 계좌를 만드는 길이 **아예 없다**.
 * ⇒ 고객이 증권사를 고르고 이름·계좌번호를 적고 [추가] 를 눌러도 ⟪창만 닫히고⟫
 *   목록에 한 줄도 늘지 않았다. 실패 메시지도 0글자라, 고객이 할 수 있는 일은
 *   ⟪내가 뭘 잘못 눌렀나⟫ 로 되돌아가 같은 짓을 반복하는 것뿐이었다.
 *
 * ★왜 ⟪잇지⟫ 않고 ⟪적는지⟫★ 계좌 생성은 실자금 경로의 입구다 — 어느 증권사 id 를
 * 만들 수 있는지(백엔드 `adapter_missing()`·`VENUES` 400 게이트)와 API 키·시크릿을
 * 어디에 담을지는 소유자 판단이다. 그 판단이 서기 전까지 ⟪되는 척⟫ 을 두면 안 된다.
 * 그래서 이 한 벌은 ★없는 기능을 만들지 않고, 되는 길을 짚는다★.
 *
 * ★새 어휘를 0개 지었다 — 두 기기에 실재하는 자리를 그 기기의 글자로 짚는다★
 *   · PC  → `alpha-desktop/src/lib/instanceStartGuide.ts` `INSTANCE_ADD_WHERE`
 *     (`DASHBOARD_MAIN_TAB_LABEL` + `PORTFOLIO_PANEL_TITLE` + `INSTANCE_ADD_BUTTON_LABEL`)
 *     와 **한 글자도 같다** — 그 자리는 `UnifiedDashboard.tsx` 가 조건 없이 그리는
 *     `>+ 추가</button>` 이고, 거기서 결제화면 → `InstanceAddModal` 로 이어진다.
 *   · 폰  → `alpha-mobile/src/lib/instanceStartGuide.ts` `INSTANCE_ADD_WHERE`
 *     (`SYSTEM_TAB_LABEL` + `INSTANCE_ADD_CARD_TITLE`)와 **한 글자도 같다** —
 *     그 카드는 `app/(tabs)/system.tsx` 가 `/instance-add` 로 보내는 그 칸이다.
 *   ★베낀 것이 어긋나면 ⟪없는 이름을 짚는 안내⟫ 가 된다★ — 그래서 새 계약시험이
 *   두 기기의 그 파일을 **읽어서** 글자까지 견준다(어긋나는 날 빨강).
 *
 * ★두 기기의 ⟪계좌 추가⟫ 가 정말 서 있는지 세었다★ PC `InstanceAddModal` 은
 * `createInstance({...})` 로 백엔드에 만들고(`broker_type`·`api_key`·`api_secret`·
 * `asset_class`…), 폰 `app/instance-add.tsx` 도 `/api/instances` 로 등록한다 ⇒
 * ⟪거기서 하라⟫ 는 말이 사실이다. 되지 않는 자리를 짚으면 이 파일이 잡으려던
 * 바로 그 결함(가짜 안내)을 되부른다.
 */

/**
 * 그 창을 **여는** 단추에 그려지는 글자(`MultiInstancePanel` 왼쪽 기둥 밑). 0픽셀 그대로 둔다.
 *
 * ★PC 의 `INSTANCE_ADD_BUTTON_LABEL`(`'+ 추가'`)과 ⟪다른 것⟫ 이다★ 그쪽은 계좌를
 * **만드는** 단추고 이쪽은 ⟪안내 창을 여는⟫ 단추라, 이름을 갈라 둔다.
 */
export const INSTANCE_ADD_OPEN_BUTTON_LABEL = "새 인스턴스 추가";

/**
 * PC 앱에서 계좌를 «만들러» 갈 곳 — PC `instanceStartGuide.INSTANCE_ADD_WHERE` 와
 * **같은 글자**다(탭 이름 · 표 머리 이름 · 단추 글자 셋을 그대로 잇는다).
 */
export const INSTANCE_ADD_WHERE_DESKTOP =
  "상단 「통합 대시보드」 탭 「분산 포트폴리오 현황 (실시간 등락)」의 [+ 추가]";

/** 폰에서 계좌를 «만들러» 갈 곳 — 폰 `instanceStartGuide.INSTANCE_ADD_WHERE` 와 같은 글자다. */
export const INSTANCE_ADD_WHERE_MOBILE = "「시스템」 탭 › 「새 인스턴스」";

export interface InstanceAddGuideStep {
  /** 어느 기기인가 — 고객이 가진 쪽만 읽으면 된다. */
  device: string;
  /** 그 기기에서 **실재하는** 자리. */
  where: string;
}

export interface InstanceAddGuide {
  /** 창 머리글 — ⟪여기서 만들 수 있다⟫ 고 읽히지 않게 **먼저** 말한다. */
  title: string;
  /** 왜 이 화면에 없는가. */
  body: string;
  /** 어디서 하는가 — 기기별로 한 줄. */
  steps: InstanceAddGuideStep[];
  /** 만든 뒤에 이 화면에서 무엇이 일어나는가(기다릴 일이 없다는 사실). */
  note: string;
  /** 단추 글자 — ⟪만든다⟫ 고 읽히는 글자를 쓰지 않는다. */
  confirmLabel: string;
}

/**
 * 「새 인스턴스 추가」 창에 적을 전문. 서버를 한 번도 부르지 않는다(순수).
 *
 * ★[추가]·[취소] 두 단추를 두지 않는다★ 종전에는 글자만 다른 같은 동작 둘이었다 —
 * 고르게 할 것이 없으면 단추도 하나여야 한다.
 */
export function instanceAddGuide(): InstanceAddGuide {
  return {
    title: "계좌 추가는 PC 앱 · 모바일 앱에서",
    body:
      "이 웹 화면은 이미 등록된 계좌로 주문을 내고 전략을 보는 자리입니다. " +
      "계좌를 새로 만드는 일은 증권사·거래소 연동(API 키·시크릿 입력 또는 증권사 로그인 모듈)을 " +
      "거쳐야 해서 웹에는 없습니다 — 여기서 증권사를 고르고 적어 넣어도 계좌는 만들어지지 않습니다.",
    steps: [
      { device: "PC 앱", where: INSTANCE_ADD_WHERE_DESKTOP },
      { device: "모바일 앱", where: INSTANCE_ADD_WHERE_MOBILE },
    ],
    note:
      "PC 앱·모바일 앱에서 만든 계좌는 같은 서버를 보므로 이 목록에 그대로 나타납니다 — " +
      "이 화면에서 따로 하실 일은 없습니다.",
    confirmLabel: "확인",
  };
}

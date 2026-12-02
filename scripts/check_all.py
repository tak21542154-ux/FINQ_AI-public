#!/usr/bin/env python3
"""커밋 전 보조 검사 모음 — 빌드·테스트가 통과해도 새는 것들.

★왜 따로 있나★ 아래 것들은 전부 **게이트가 초록불인 채로 실제로 새어 나간 것**에서
나왔다(2026-08-24~27). tsc·build·pytest 로는 잡히지 않는다.

  1) check_tracked_imports    `git add` 누락 — 내 디스크에는 파일이 있어 전부
                              통과하지만 clone 하면 빌드가 깨진다. 실제로 HEAD 가
                              그렇게 깨져 있었다.
  2) check_unused_disclosures 백엔드가 보내는 §178 고지를 모바일이 화면에서 버리는
                              것 — 강제청산·예약체결·실주문 미지원이 그랬다.
  3) check_desktop_version    배포판과 같은 버전으로 변경이 쌓이는 것 — 두 번 있었고
                              그때마다 새 빌드가 통째로 묻혔다.
  4) check_countdown_parity   RN 이 데스크톱 소스를 import 못 해 두 벌로 들고 있는
                              로직이 갈라지는 것 — 같은 계좌를 PC 와 폰으로 보는
                              고객이 다른 말을 듣는다(2026-08-27, 개장 카운트다운).
  5) check_qty_text_parity    같은 이유로 두 벌인 모의투자 수량 표기가 갈라지는 것 —
                              한쪽이 0.0001 BTC 를 '0주' 로 찍는다. 실제로 폰이 넉 달,
                              PC 가 네 자리 그랬다(2026-08-27).
  6) check_hot_panel_selectors 매매화면에 늘 떠 있는 패널이 `useAppStore()` 를 통째로
                              읽는 것 — 호가 한 틱마다 표·주문칸이 통째로 다시 그려져
                              저사양 PC 에서 스크롤·타자가 끊긴다. 동작도 타입도 같아
                              tsc·build·vitest 가 못 본다(2026-09-05, 실측 100→0 회).
  7) check_desktop_release_integrity 데스크톱 설치파일이 electron-builder 가 적어 둔
                              sha512·크기와 실제로 같은지 — 어긋나면 electron-updater
                              가 조용히 업데이트를 버리거나 설치파일이 손상된 채
                              올라간다. 빌드·tsc·vitest 가 못 보는 "파일 하나"짜리
                              불일치다.
  8) check_price_parity      요금을 아는 곳(백엔드 LICENSE_PRICES · 카페24 어드민
                              결제등록 손입력 · 공개 랜딩 · 앱)이 서로 다른 말을
                              하면 과금 사고다. WARN 전용 — 불일치가 있어도 게이트는
                              막지 않는다(토니 결정 대기, Q-003).
  9) check_mock_asset_class_parity 백엔드 `DB_BACKED_MOCK_ASSET_CLASSES`(모의투자가
                              DB 에 사는 자산군)를 데스크톱·모바일이 두 벌로 베낀
                              `isDbBackedMockAccount` 가 같은 집합으로 아는지 —
                              백엔드가 자산군을 늘리면 프론트 두 벌이 그대로 남아
                              가동 중인 계좌에도 거꾸로 말하게 된다(2026-09-20,
                              조각 ᵈʳᵛ-a⁴ᵇ).
  10) check_mobile_literal_lineheight 폰 화면에 새로 들어오는 literal
                              `lineHeight: <숫자>` — 안드로이드 글꼴 확대에 글자가
                              줄상자 밖으로 샌다(열세 차 회차가 쟀다). BASELINE 밖의
                              새 자리만 막는다(2026-10-23, 게이트 자체는 `별개 조각`
                              으로 미뤄 뒀던 자리).
  11) check_broker_noendpoint_parity 백엔드 `STOCK_NO_ENDPOINT`(어댑터가 아예 안
                              붙는 증권사 여덟 개)를 데스크톱·모바일·웹이 세 벌로
                              베낀 `OCX_KIWOOM_ONLY_*` 목록이 같은 집합으로 아는지 —
                              세 파일 모두 "어긋나면 백엔드는 막는데 화면은 초록"
                              이라고 스스로 적어 두었는데 잡는 검사가 없었다
                              (2026-10-24, 조각 ᵈʳᵛ-ʷᵉᵇᵇʳᵏⁿᵒᵉⁿᵈ ㊃ 조사 중 발견).
  12) check_broker_label_parity 폰(`brokerLabel.ts` EXTRA_BROKER_NAMES)·카페24
                              신청폼(`trial.php` SUPPORTED_ALIAS)·로고 매니페스트
                              (`brokers.manifest.json`)·백엔드 주문거부 안내문
                              (`order_adapter_reason.py` BROKER_DISPLAY_NAMES) 네 벌
                              브로커 이름표가 같은 id 에 같은 이름을 쓰는지 —
                              빗썸·코인원이 09-16 에 한쪽만 갈린 선례. WARN 전용
                              (2026-10-25 Q-062, 네 번째 표는 2026-10-26 Q-083).
  13) scan_unread_response_keys 백엔드 응답 dict 키 중 PC·폰 소스 어디에도 안
                              읽히는 칸을 센다(2026-09-27 작성, 이번까지 미배선
                              — BACKLOG `ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ`). **결함 목록이 아니다**
                              (스크립트 자체 docstring 명시) — 어드민·서버 내부
                              셈도 같이 걸려 사람이 자리마다 갈라야 한다. WARN
                              전용, 늘 종료코드 0(2026-10-25, Q-070).
                              ★이 항목 자체가 깨져 있었다★ Windows 기본(cp949)
                              콘솔·파이프에서 em dash(—) 를 못 내보내 매 회차
                              `check_all.py` 를 1건 실패로 만들고 있었다 —
                              다른 모든 check_*.py 가 둔 `sys.stdout.reconfigure`
                              가드가 이 파일에만 없었다. 더해서 고쳤다(lane:dev
                              2026-10-25).
  14) check_grade_label_parity 등급 이름표 세 벌(백엔드 `grade_names.GRADE_NAMES`·
                              데스크톱·모바일 `licensePriceNotice.GRADE_LABEL`)이
                              같은 키에 같은 한글 이름을 쓰는지 — 서로 import 하지
                              않는 사본이라 브로커 이름표와 같은 모양의 드리프트
                              위험이다. WARN 전용(2026-10-25, lane:dev).
  15) check_asset_class_label_parity 자산군 이름표 네 벌(백엔드
                              `asset_class_label.ASSET_CLASS_NAMES`·데스크톱·모바일
                              `assetClassLabel.ASSET_CLASS_NAMES`·어드민웹
                              `usePlatformHalt.ASSET_CLASS_OPTIONS`)이 글자까지 같은지 —
                              네 파일 머리말이 스스로 "글자까지 맞춘다" 고 적어 둔
                              약속인데(14)·(12) 와 달리 다른 화면용 사본이 아니라 **같은
                              계좌 이름을 네 언어로 베낀 것**이라 WARN 이 아니라 FAIL
                              로 막는다(2026-10-25, lane:dev · Q-078 에서 어드민웹 추가).
  16) check_instance_status_label_parity 계좌(인스턴스) 상태 이름표
                              (`INSTANCE_STATUS_LABEL`)가 백엔드 1벌 + 데스크톱·모바일
                              각 3벌, 일곱 벌로 흩어져 있는데 대조가 없었다 — 실측
                              결과 백엔드는 `running`→「가동중」·`stopped`→「정지됨」을
                              쓰는데 앱 네 벌은 같은 키를 「실행중」·「중지」로 쓴다.
                              (12)·(14) 와 같은 모양(다른 목적의 사본도 섞여 있어
                              겹치는 키만 대조) — WARN 전용(2026-10-25, lane:dev).
  17) check_krx_tick_table_parity 국내주식 호가단위 표(`TICK_TABLE`/`KRX_TICK_TABLE`)가
                              백엔드 모의체결·데스크톱·모바일 세 벌로 있는데 대조가
                              없었다 — 데스크톱·폰 머리말이 스스로 "같은 표·같은 문장"
                              이라 선언한 (15)와 같은 모양이라 WARN 이 아니라 FAIL 로
                              막는다. 실측: 현재 세 벌 전부 일치(✅, 2026-10-25, lane:dev).
  18) check_support_phone_parity 고객센터 대표번호(`SUPPORT_PHONE`)가 백엔드·데스크톱·
                              모바일·웹트레이딩·카페24(신청폼·만료안내문자) 다섯 벌로
                              흩어져 있는데 대조가 없었다 — 백엔드 머리말이 스스로
                              "이 회차는 alpha-backend 만 본다, 프론트는 범위 밖"
                              이라 적어 둘 만큼 과거에 한쪽만 바뀐 전례(1533-3151→
                              010-4694-5203, 2026-10-18)가 있는 자리다. (15)·(17)과
                              같은 모양(같은 번호를 다섯 언어로 베낀 것)이라 FAIL 로
                              막는다. 실측: 현재 다섯 벌 전부 일치(✅, 2026-10-25,
                              lane:dev).
  19) check_indicator_entry_label_parity 지표 진입 조건(RSI·MACD·이동평균·볼린저)
                              이름표가 백엔드 `_INDICATOR_ENTRY_LABEL`·데스크톱·모바일
                              `scheduledIndicatorEntryScope.ts` 의 `INDICATOR_LABEL`
                              세 벌인데 대조가 없었다 — 세 파일 머리말이 스스로 "같은
                              글자" 라고 선언한 자리라 (15)·(17)·(18)과 같은 모양이라
                              FAIL 로 막는다. 실측: 현재 세 벌 전부 일치(✅, 2026-10-25,
                              lane:dev).
  20) check_exit_order_type_label_parity 청산 주문(시장가/지정가) 이름표·값·고지문이
                              데스크톱·모바일 `exitOrderTypeSaved.ts`/`marketplaceMarketExitRow.ts`
                              와 웹트레이딩 `scheduledStrategyList.ts` 의
                              `STRATEGY_EXIT_ORDER_*` 세 벌인데 대조가 없었다 — 세 파일
                              머리말 모두 "한 글자도 같다" 고 선언했고 웹 쪽은 "시험이
                              두 소스를 읽어 견준다" 고까지 적었는데 그 시험이 없었다
                              (§178). (15)·(17)·(18)·(19)와 같은 모양이라 FAIL 로
                              막는다. 실측: 현재 세 벌 전부 일치(✅, 2026-10-26, Q-082).
  21) check_at_close_saved_parity 종가매수·매도 예약 상수(`BUY_AT_CLOSE_SAVED_*`·
                              `SELL_AT_CLOSE_SAVED_*`)가 데스크톱·모바일
                              `buyAtCloseSaved.ts`·`sellAtCloseSaved.ts` 네 벌인데
                              대조가 없었다 — 네 파일 머리말 모두 "폰 파일과 같은
                              값" 이라 선언했는데(`check_qty_text_parity.py` 는 같은
                              가족의 `marketplaceBuyAtCloseRow.ts`·
                              `marketplaceSellAtCloseRow.ts` 만 본다) (15)·(17)·
                              (18)·(19)·(20)과 같은 모양이라 FAIL 로 막는다.
                              실측: 현재 네 벌 전부 일치(✅, 2026-10-26, Q-087).
  22) check_crash_notice_parity 앱 전체가 멈췄을 때 뜨는 오류 화면 문구
                              (`CRASH_TITLE`·`CRASH_TRADING_NOTE`·
                              `CRASH_STATUS_ONLY_REASON`)가 데스크톱·모바일
                              `appCrashNotice.ts` 두 벌인데 대조가 없었다 — 폰
                              머리말이 스스로 "PC 와 한 벌 … 글자가 같다"고 선언한
                              자리다(§178). 버튼·메뉴 이름이 실재 다른 문구
                              (`CRASH_REPORT_NOTE` 등)는 각 파일이 "일부러 다르게"
                              적는다고 스스로 밝혀 대조에서 뺐다. (15)·(17)~(21)과
                              같은 모양이라 FAIL 로 막는다. 실측: 현재 세 벌 전부
                              일치(✅, 2026-10-26, lane:dev).
  23) check_liquidation_risk_parity 레버리지 포지션 강제청산 위험 경고
                              (`LIQUIDATION_DANGER_PCT`·청산 임박/도달 문구)가
                              데스크톱·모바일 `liquidationRisk.ts` 두 벌인데 대조가
                              없었다 — 모바일 머리말이 스스로 "데스크톱과 같은 규칙,
                              바꿀 일이 생기면 두 파일을 함께 고친다" 고 선언하며
                              과거 숏 여유 계산이 롱 식 하나뿐이어서 생긴 오판 전례
                              (커밋 `74167b4c`)까지 적어 둔 자리다(§178). (15)·(17)~(22)
                              와 같은 모양이라 FAIL 로 막는다. 실측: 현재 두 벌 전부
                              일치(✅, 2026-10-26, lane:dev).
  24) check_crypto_krw_tick_table_parity 코인 원화(KRW) 마켓 호가단위 표
                              (`CRYPTO_KRW_TICK_TABLE`·`CRYPTO_KRW_TICK_ABOVE`)가
                              데스크톱·모바일 `cryptoKrwTick.ts` 두 벌인데 대조가
                              없었다 — 모바일 머리말이 스스로 "데스크톱의 표를 글자
                              그대로 옮겨 왔다 … 같은 사실을 기기마다 다르게 말하게
                              된다" 고 선언한 자리다(§178). 이 값은 머리말이 스스로
                              밝히듯 반올림 없이 그대로 거래소로 나가므로((17) 국내
                              주식 호가단위와 같은 자리, 코인 전용이라 별개 표) (17)·
                              (22)·(23)과 같은 모양으로 FAIL 로 막는다. 실측: 현재
                              두 벌 전부 일치(✅, 2026-10-26, lane:dev).
  25) check_support_board_limit_parity 고객센터 게시판(오류신고·건의) 제목·내용·답글
                              글자수 제한(`TITLE_MIN/MAX`·`CONTENT_MIN/MAX`·
                              `REPLY_MAX`)이 백엔드 `support.py`와 데스크톱·모바일
                              `supportBoardView.ts` 세 벌인데 대조가 없었다 — 프런트
                              두 파일 머리말이 스스로 "서버와 같은 값. 어긋나면
                              고객이 여기서 통과하고 서버에서 막힌다" 고 선언한
                              자리다(§178). 숫자가 갈라지면 프런트가 통과시킨 글이
                              서버에서 400 으로 튕기거나, 서버가 받아 줄 글을 화면이
                              먼저 막는다 — (20)·(24)와 같은 모양으로 FAIL 로 막는다.
                              실측: 현재 세 벌 전부 일치(✅, 2026-10-26, lane:dev).
  26) check_instance_sniper_halt_parity 계좌를 멈출 때(정지/일시정지) 코인 봇
                              (WILD_SNIPER)에게 무슨 일이 있었는지 안내하는
                              `instanceSniperHalt.ts`가 데스크톱·모바일 두 벌인데
                              대조가 없었다 — 두 파일 머리말 모두 스스로 "문구가
                              같다" 고 선언한 자리다(§178, `sniperHaltNotice.ts`를
                              보는 (기존 lane:dev 항목)과는 다른 파일). 거래소에
                              남은 실자금 포지션을 말하는 문장이라 (18)·(22)·(23)과
                              같은 모양으로 FAIL 로 막는다. `SNIPER_SCREEN_NAME`은
                              두 파일 모두 "일부러 다르다" 고 선언해 대조에서 뺐다.
                              실측: 현재 두 벌 전부 일치(✅, 2026-10-26, lane:dev).
  37) check_community_category_parity 커뮤니티 글쓰기 카테고리 표
                              (`COMMUNITY_CATEGORIES`)가 데스크톱·모바일
                              `communityCategories.ts` 두 벌인데 대조가 없었다 —
                              두 파일 머리말 모두 "PC/폰 ... 와 같아야 한다" 고
                              상호 못박았고, 백엔드가 `category` 를 자유 문자열로
                              받아 정확히 일치만 보므로(§178) 한 글자만 갈려도
                              그 칸의 글이 필터에서 사라진다. 기존
                              `.ai-team/pair-sentences.py` 는 "이름이 지역"이라
                              이 파일을 놓쳤다고 머리말이 스스로 밝혔다. (15)·(17)
                              ~(25)와 같은 모양으로 FAIL 로 막는다. 실측: 현재
                              두 벌 전부 일치(✅, 2026-10-26, lane:dev).
  38) check_trade_log_event_label_parity 매매일지 이벤트·경로 이름표
                              (`tradeEventLabel`·`tradeSourceLabelOrNull`)가
                              데스크톱·모바일 `tradeLogView.ts` 두 벌인데
                              대조가 없었다 — 두 파일 머리말 모두 "PC 와 같은
                              표를 쓴다(지어내지 않는다)"·"글자까지 같은 열
                              벌" 이라 스스로 선언했다(§178). 거절·실패 같은
                              손해 갈래를 가리키는 이름표라 (18)·(22)·(23)과
                              같은 모양으로 FAIL 로 막는다. 실측: 현재 두 벌
                              (14건·10건) 전부 일치(✅, 2026-10-26, lane:dev).
  39) check_trade_log_filters_parity 매매일지 [구분] 필터 표
                              (`TRADE_EVENT_FILTERS`)가 데스크톱·모바일
                              두 벌인데 대조가 없었다 — (38)의 머리말이
                              "필터 표는 범위 밖, 다음 회차 후보"라고 남겨 둔
                              것을 이어 받았다. 첫 칸(`value:''`)의 label 만
                              기기마다 다른 것이 설계(§178)이고 나머지
                              열네 칸은 같아야 한다. FAIL 로 막는다. 실측:
                              현재 두 벌(15칸) 전부 일치(✅, 2026-10-26,
                              lane:dev).
  40) check_mock_persisted_asset_parity 멎은 모의투자 계좌의 "마지막으로
                              잰 평가금액" 판정(`mockPersistedAsset.ts`)이
                              데스크톱·모바일 머리말에서 스스로 "같은 규칙
                              한 벌"·"PC 와 한 글자도 다르지 않다"고
                              선언하는데 대조가 없었다. `KRW_PAPER_ASSET_
                              CLASSES`·`mockPersistedAssetNote()` 문장 둘을
                              대조한다. 실측: 현재 두 벌 전부 일치(✅,
                              2026-10-26, lane:dev).
  41) check_crash_report_submit_parity "오류 바로 접수"
                              (`crashReportSubmit.ts`)가 데스크톱·모바일
                              머리말에서 스스로 "PC 와 같은 규칙 한 벌"
                              이라 선언하는데 대조가 없었다(BACKLOG ⓐ-3″ᵇ).
                              제목 자르기(`crashReportTitle`)·
                              `supportComposeCheck` 게이트·`crashSubmittedText`
                              의 번호 게이트(`supportOpenPostId`) 셋을
                              대조한다. 실측: 모바일이 번호 게이트를 제
                              손으로 다시 짜고 있어 `supportOpenPostId` 의
                              정수 요구가 빠져 있었다 — **드리프트였다.**
                              `supportOpenPostId` 를 쓰도록 고쳤다
                              (2026-10-26, lane:dev).
  42) check_fill_asset_class_parity 체결 알림 토스트·계좌 「체결」 탭이 쓰는
                              자산군 판정(`fillAssetClass.ts`)이 데스크톱·
                              모바일 머리말에서 스스로 "같은 규칙·같은
                              갈래"라 선언하는데 대조가 없었다. `KNOWN`
                              집합·함수 본문(심볼 추측 순서)을 대조한다.
                              실측: 현재 두 벌 전부 일치(✅, 2026-10-26,
                              lane:dev).
  43) check_finq_condition_symbol_check_parity 조건검색식 종목대조
                              (`finqConditionSymbolCheck.ts`)가 데스크톱·
                              모바일 머리말에서 스스로 "PC 와 한 글자도
                              다르면 안 된다"고 선언하는데 대조가 없었다.
                              `FINQ_CONDITION_LOGIN_NOTE`·
                              `finqConditionRequestFailNote()`·
                              `finqConditionSymbolScopeNote()` 셋을
                              대조한다. 실측: 현재 세 자리 전부 일치(✅,
                              2026-10-26, lane:dev).
  44) check_account_delete_notice_parity 탈퇴 응답 안내문
                              (`accountDeleteNotice.ts`)이 데스크톱·모바일
                              머리말에서 스스로 "같은 파일이 반대쪽 lib 에도
                              있다"고 선언하는데(기존 `check_support_phone_
                              parity` 는 이 파일의 `SUPPORT_PHONE` 상수 한
                              칸만 본다) `HALT_FAILED_FALLBACK`·함수 세
                              분기(끊음 실패/성공/필드없음)는 대조가 없었다.
                              실측: 현재 두 벌 전부 일치(✅, 2026-10-27,
                              lane:dev · Q-137).
  45) check_sniper_cumulative_pnl_parity SNIPER 「누적 PnL」
                              (`sniperCumulativePnl.ts`)이 데스크톱·모바일
                              머리말에서 스스로 "PC 와(폰과) 같은 한 벌이다"
                              라고 선언하는데 대조가 없었다 — 실자금 손익
                              표기라 갈라지면 같은 계좌가 플랫폼마다 다른
                              누적 손익을 보여줄 수 있다. 세 함수
                              (`sniperCumulativePnl`·`sniperCumulativePnlSub`·
                              `sniperCumulativePnlTile`)를 대조한다.
                              실측: 현재 세 함수 전부 일치(✅, 2026-10-27,
                              lane:dev · Q-139 · lane0 직전 회차가 alpha-backend
                              쪽을 전수 확인해 못 찾았다고 기록한 다음 자리를
                              desktop/mobile lib 쌍 비교로 직접발굴).
  46) check_backtest_preview_scope_parity 과거 성과 미리보기 가능 자산군
                              (`backtestPreviewScope.ts`)이 데스크톱·모바일
                              머리말에서 스스로 "PC 와 같은 사실, 같은 문구"
                              라고 선언하는데 대조가 없었다 — Q-139 가
                              "다음 회차로 넘김" 후보로 남긴 세 파일 중 하나.
                              `BACKTEST_UNSUPPORTED_ASSET_CLASSES`·
                              `ASSET_CLASS_LABEL`·`backtestPreviewAvailable`·
                              `backtestPreviewBlockNote` 를 7가지 입력으로
                              대조한다. 실측: 현재 전부 일치(✅, 2026-10-27,
                              lane:dev).
  47) check_broker_guide_url_parity 거래소 "API 키 발급 페이지" 주소표가 데스크톱
                              `brokerCatalog.ts`(24곳)·모바일 `brokerGuideUrl.ts`
                              (21곳)에 각자 따로 있는데 대조가 없었다(Q-202). 공통
                              21개 id 의 주소 문자열만 견준다 — 한쪽에만 있는 id(PC
                              전용 `kb`·`yuanta`·`kis`)는 정상으로 구분한다. 실측:
                              현재 공통 21개 전수 일치(✅, 2026-11-15, lane:dev).
  48) check_contract_tests    카페24 신청서 폼 계약 테스트(`*.contract.test.mjs`,
                              5파일·92건)가 2026-10-26 Q-065 로 배선됐었는데
                              2026-10-28 출시 통합 병합(`c260494`)이 docstring
                              설명만 남기고 CHECKS 목록의 실제 등록을 떨어뜨려
                              다시 손으로만 돌리는 상태였다 — 재등록(2026-11-15,
                              Q-203). node 없으면 판정 근거 없음으로 건너뜀.

★네트워크가 필요한 검사는 실패로 치지 않는다★ (3)은 카페24에서 배포 버전을 받는다.
못 받으면 판정 근거가 없으므로 '건너뜀' 이다 — 근거 없이 커밋을 막지 않는다.

실행: python scripts/check_all.py
종료코드 0 = 전부 통과(또는 건너뜀) / 1 = 하나라도 실패
"""
from __future__ import annotations

import pathlib
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

HERE = pathlib.Path(__file__).resolve().parent
CHECKS = [
    ("import 누락", "check_tracked_imports.py",
     "새 파일을 만들었으면 **git add 뒤에** 돌릴 것 — 앞에서 돌리면 항상 실패한다."),
    ("고지 미표시", "check_unused_disclosures.py",
     "백엔드가 보내는 알림성 필드를 모바일 화면이 쓰고 있는지."),
    ("카운트다운 사본", "check_countdown_parity.py",
     "데스크톱·모바일이 같은 개장 카운트다운 문구를 쓰는지."),
    ("수량 표기 사본", "check_qty_text_parity.py",
     "데스크톱·모바일이 같은 수량(단위·소수 자릿수)을 말하는지."),
    ("데스크톱 버전", "check_desktop_version.py",
     "배포판과 같은 번호로 변경이 쌓였는지(네트워크 없으면 건너뜀)."),
    ("패널 선택자", "check_hot_panel_selectors.py",
     "매매화면에 늘 떠 있는 패널이 `useAppStore()` 를 통째로 읽는지."),
    ("스토어 문구", "check_store_copy_compliance.py",
     "스토어 등록 문구에 컴플라이언스 금지 표현이 없는지(자동매매·일임·수익보장)."),
    ("앱 안 결제", "check_no_inapp_payment.py",
     "원스토어에 낸 「인앱결제 없음」 선언이 아직 사실인지(폰·PC 결제 호출 0곳)."),
    ("폰 배포 밀림", "check_mobile_release_drift.py",
     "고친 것이 고객 손에 닿았는지(저장소·APK·운영 고지 세 버전). "
     "빌드 밀림은 «경고만» — EXPO_TOKEN 없이는 못 고치므로 게이트를 막지 않는다."),
    ("데스크톱 설치파일 무결성", "check_desktop_release_integrity.py",
     "release/latest.yml 의 sha512·크기가 실제 설치파일과 같은지(안 빌드했으면 건너뜀)."),
    ("어드민 빌드 사본", "check_admin_static_parity.py",
     "라이브 /admin(static_admin)이 로컬 빌드(alpha-admin-web/dist)와 같은지(안 빌드했으면 건너뜀)."),
    ("가격 불일치", "check_price_parity.py",
     "백엔드 LICENSE_PRICES ↔ 홈페이지 내부 요금표 ↔ 앱 가격 표기가 같은 금액을 말하는지"
     "(불일치는 경고만 — 가격은 토니 결정 사항이라 게이트를 막지 않는다)."),
    ("웹 트레이딩 계약 테스트", "check_web_trading_contracts.py",
     "alpha-web-trading __tests__/*.contract.test.mjs 2247건이 전부 통과하는지."),
    ("ai-team 로그 크기", "check_ai_team_log_size.py",
     "DEV_LOOP·API_STATUS 가 1MB 넘거나(또는 BACKLOG '## 완료'가 안 쌓였거나) "
     "QUEUE.md 가 프로토콜 상한(40KB)을 넘으면 scripts/rotate_ai_team_logs.py 를 돌릴 것."),
    ("가격 불일치(WARN)", "check_price_parity.py",
     "백엔드·카페24 어드민·랜딩·앱 가격 표기가 갈라졌는지(항상 통과 — 진단 전용)."),
    ("모의투자 자산군 사본", "check_mock_asset_class_parity.py",
     "백엔드 DB_BACKED_MOCK_ASSET_CLASSES 와 데스크톱·모바일 isDbBackedMockAccount 가 같은지."),
    ("폰 literal 줄높이", "check_mobile_literal_lineheight.py",
     "새 화면이 BASELINE 밖의 literal lineHeight 를 들고 왔는지(안드로이드 글꼴 확대 누출)."),
    ("미연동 증권사 사본", "check_broker_noendpoint_parity.py",
     "백엔드 STOCK_NO_ENDPOINT 와 데스크톱·모바일·웹 OCX_KIWOOM_ONLY_* 목록이 같은지."),
    ("브로커 이름표 불일치(WARN)", "check_broker_label_parity.py",
     "폰·카페24 신청폼·로고 매니페스트·백엔드 주문거부 안내문·데스크톱 다섯 벌 브로커 이름표가 같은지(항상 통과 — 진단 전용)."),
    ("안 읽는 응답 키(WARN)", "scan_unread_response_keys.py",
     "백엔드 응답 dict 키 중 PC·폰 소스에 0건인 칸이 몇 개인지(항상 통과 — 진단 전용, 판정은 사람)."),
    ("등급 이름표 불일치(WARN)", "check_grade_label_parity.py",
     "백엔드·데스크톱·모바일·어드민웹 네 벌 등급 이름표가 같은지(항상 통과 — 진단 전용)."),
    ("자산군 이름표 네 벌", "check_asset_class_label_parity.py",
     "백엔드·데스크톱·모바일이 같은 자산군 키에 글자까지 같은 이름을 쓰는지(갈라지면 실패)."),
    ("계좌 상태 이름표 불일치(WARN)", "check_instance_status_label_parity.py",
     "백엔드·데스크톱·모바일 일곱 벌 계좌 상태 이름표가 같은지(항상 통과 — 진단 전용)."),
    ("국내주식 호가단위 표 세 벌", "check_krx_tick_table_parity.py",
     "백엔드 모의체결·데스크톱·모바일이 같은 호가단위 표·상한값을 쓰는지(갈라지면 실패)."),
    ("고객센터 대표번호 다섯 벌", "check_support_phone_parity.py",
     "백엔드·데스크톱·모바일·웹트레이딩·카페24가 같은 대표번호를 쓰는지(갈라지면 실패)."),
    ("지표 진입 조건 이름표 세 벌", "check_indicator_entry_label_parity.py",
     "백엔드·데스크톱·모바일이 같은 지표(RSI·MACD·이동평균·볼린저) 이름을 쓰는지(갈라지면 실패)."),
    ("청산 주문 이름표 세 벌", "check_exit_order_type_label_parity.py",
     "데스크톱·모바일·웹트레이딩이 같은 청산 주문(시장가/지정가) 이름표·값·고지문을 쓰는지(갈라지면 실패)."),
    ("신용융자 배지 문구 두 벌", "check_credit_strategy_label_parity.py",
     "데스크톱·모바일이 같은 신용융자 배지 이름표·경고 문구를 쓰는지(갈라지면 실패)."),
    ("종가매수·매도 예약 상수 네 벌", "check_at_close_saved_parity.py",
     "데스크톱·모바일이 같은 종가매수·매도 창 길이·기본 시각·고지문을 쓰는지(갈라지면 실패)."),
    ("앱 오류 화면 문구 두 벌", "check_crash_notice_parity.py",
     "데스크톱·모바일이 같은 오류 화면 제목·안심 문구·서버오류 대체문구를 쓰는지(갈라지면 실패)."),
    ("강제청산 위험 경고 두 벌", "check_liquidation_risk_parity.py",
     "데스크톱·모바일이 같은 청산 위험 임계값·임박/도달 경고 문구를 쓰는지(갈라지면 실패)."),
    ("코인 원화 호가단위 표 두 벌", "check_crypto_krw_tick_table_parity.py",
     "데스크톱·모바일이 같은 코인(KRW) 호가단위 표를 쓰는지(갈라지면 실패)."),
    ("고객센터 게시판 글자수 제한 세 벌", "check_support_board_limit_parity.py",
     "백엔드·데스크톱·모바일이 같은 제목·내용·답글 글자수 제한을 쓰는지(갈라지면 실패)."),
    ("스나이퍼 정지 사유 문구 두 벌", "check_sniper_halt_notice_parity.py",
     "데스크톱·모바일이 같은 스나이퍼 정지 사유 제목·안내 문구를 쓰는지(갈라지면 실패)."),
    ("WS 재발급 판정 두 벌", "check_ws_reauth_parity.py",
     "데스크톱·모바일이 같은 shouldReauthWs 로직(주석 제외)을 쓰는지(갈라지면 실패)."),
    ("모의투자 지정가 호가 안내 문장 두 벌", "check_paper_limit_tick_text_parity.py",
     "데스크톱·모바일이 같은 호가 안내·경고 문장(보간식 제외)을 쓰는지(갈라지면 실패)."),
    ("계좌 정지시 코인 봇 안내 문구 두 벌", "check_instance_sniper_halt_parity.py",
     "데스크톱·모바일이 같은 정지/일시정지 봇 안내 문구(SNIPER_SCREEN_NAME 제외)를 쓰는지(갈라지면 실패)."),
    ("인스턴스 시작 결과 안내 문구 두 벌", "check_instance_start_result_parity.py",
     "데스크톱·모바일이 같은 [시작] 결과 본문(title·보간식 제외)을 쓰는지(갈라지면 실패)."),
    ("인스턴스 일시정지 결과 안내 문구 두 벌", "check_instance_pause_result_parity.py",
     "데스크톱·모바일이 같은 [일시정지] 결과 본문(title·resumeAction·보간식 제외)을 쓰는지(갈라지면 실패)."),
    ("국내 선물·옵션 주문 미전송 고지 두 벌", "check_live_order_blocked_notice_parity.py",
     "데스크톱·모바일이 같은 주문 미전송 고지 문구(LIVE_ORDER_BLOCKED_MARK·반환객체 모양 제외)를 쓰는지(갈라지면 실패)."),
    ("인스턴스 정지 결과 안내 문구 세 벌", "check_instance_stop_result_parity.py",
     "데스크톱·모바일·웹이 같은 [정지] 결과 고정 문장(함수 호출·변수·반환객체 모양 제외)을 쓰는지(갈라지면 실패)."),
    ("커뮤니티 카테고리 표 두 벌", "check_community_category_parity.py",
     "데스크톱·모바일이 같은 커뮤니티 글쓰기 카테고리 칸을 쓰는지(갈라지면 실패)."),
    ("매매일지 이벤트·경로 이름표 두 벌", "check_trade_log_event_label_parity.py",
     "데스크톱·모바일이 같은 매매일지 이벤트·경로 이름표를 쓰는지(갈라지면 실패)."),
    ("매매일지 [구분] 필터 표 두 벌", "check_trade_log_filters_parity.py",
     "데스크톱·모바일이 같은 매매일지 [구분] 필터 표를 쓰는지(첫 칸 label 제외, 갈라지면 실패)."),
    ("화면 밖 오류 토스트 문구 두 벌", "check_global_error_notice_parity.py",
     "데스크톱·모바일이 같은 GLOBAL_ERROR_TITLE·GLOBAL_ERROR_REPORT_NOTE 공유 "
     "앞부분을 쓰는지(게시판 경로 이름 제외, 갈라지면 실패)."),
    ("등급 비교표 두 벌", "check_plan_compare_parity.py",
     "데스크톱·모바일이 같은 ROW_META·GRADE_ORDER·limitCell 단위·liveCell 리터럴·"
     "실패 문구를 쓰는지(기기별 섹션 이름·문의 경로 제외, 갈라지면 실패)."),
    ("코인 봇 정지 안내 본문·탭 이름표", "check_sniper_halt_text_body_parity.py",
     "웹 sniperHaltText() ↔ PC instanceSniperHalt.sniperText() 본문(짚음 자리 "
     "제외)과, SCHEDULED_MAIN_TAB_LABEL·SNIPER_SCREEN_TAB_LABEL 이 PC "
     "TradingScreen.tsx 가 실제로 그리는 탭 이름과 같은지(갈라지면 실패)."),
    ("전략 등록 실패 안내 문구 두 벌", "check_strategy_submit_fail_parity.py",
     "데스크톱·모바일이 같은 로그인 안내·검증 칸 이름표·검증 문장·종목대조 고지를 쓰는지(갈라지면 실패)."),
    ("로그인 칸 흐린 글씨 두 벌", "check_login_id_placeholder_parity.py",
     "데스크톱·모바일이 같은 LOGIN_ID_PLACEHOLDER 를 쓰는지(갈라지면 실패)."),
    ("엔진 생존 표기 임계값·문장 세 벌", "check_engine_pulse_parity.py",
     "데스크톱·모바일·웹트레이딩이 같은 ENGINE_STALE_SEC·문장꼴을 쓰는지(갈라지면 실패)."),
    ("추적 이벤트·기타 화면 이름 두 벌", "check_track_event_parity.py",
     "데스크톱·모바일 TRACK_EVENTS·OTHER_SCREEN 이 같고, 백엔드 VALID_EVENTS 에 포함되는지(갈라지면 실패)."),
    ("이메일 형식 규칙 네 벌", "check_email_rule_parity.py",
     "백엔드·데스크톱·모바일·웹트레이딩이 같은 EMAIL_RE·자릿수·안내문을 쓰는지(갈라지면 실패)."),
    ("차수 물타기 최대투입 안내 두 벌", "check_dca_plan_note_parity.py",
     "데스크톱·모바일이 같은 dcaPlanNote 본문(보간식 제외)을 쓰는지(갈라지면 실패)."),
    ("멎은 모의계좌 평가금액 판정 두 벌", "check_mock_persisted_asset_parity.py",
     "데스크톱·모바일이 같은 KRW_PAPER_ASSET_CLASSES·mockPersistedAssetNote 문장을 쓰는지(갈라지면 실패)."),
    ("오류 바로 접수 판정부 세 벌", "check_crash_report_submit_parity.py",
     "데스크톱·모바일이 같은 제목 자르기·supportComposeCheck 게이트·번호 게이트(supportOpenPostId)를 쓰는지(갈라지면 실패)."),
    ("체결 자산군 판정 두 벌", "check_fill_asset_class_parity.py",
     "데스크톱·모바일이 같은 KNOWN 집합·fillAssetClass() 본문을 쓰는지(갈라지면 실패)."),
    ("조건검색식 종목대조 안내 두 벌", "check_finq_condition_symbol_check_parity.py",
     "데스크톱·모바일이 같은 FINQ_CONDITION_LOGIN_NOTE·요청실패 분기·적용범위 고지를 쓰는지(갈라지면 실패)."),
    ("탈퇴 응답 안내문 두 벌", "check_account_delete_notice_parity.py",
     "데스크톱·모바일이 같은 HALT_FAILED_FALLBACK·accountDeleteNotice() 세 분기 결과를 내는지(갈라지면 실패)."),
    ("SNIPER 누적 PnL 판정 두 벌", "check_sniper_cumulative_pnl_parity.py",
     "데스크톱·모바일이 같은 sniperCumulativePnl/Sub/Tile 세 함수 결과를 내는지(갈라지면 실패 — 실자금 손익 표기)."),
    ("고객센터 안 읽음 판정 두 벌", "check_support_unread_parity.py",
     "데스크톱·모바일이 같은 SUPPORT_SEEN_KEY·배지 판정 함수·공유 문구를 쓰는지(갈라지면 실패)."),
    ("조건검색식 저장 라벨/고지 판정 두 벌", "check_finq_condition_saved_parity.py",
     "데스크톱·모바일이 같은 NAME_MAX·finqConditionSavedVerdict/Label/Applies/Note 본문을 쓰는지(갈라지면 실패)."),
    ("조건검색식 진입 가능 자산군 판정 두 벌", "check_finq_condition_entry_scope_parity.py",
     "데스크톱·모바일이 같은 FINQ_CONDITION_ASSET_CLASSES·ASSET_CLASS_LABEL·자산군 차단 고지를 쓰는지(갈라지면 실패)."),
    ("진입가 입력칸 단위(entryPriceUnit↔dcaPriceUnit) 대조", "check_entry_price_unit_parity.py",
     "모바일 entryPriceUnit·데스크톱 dcaPriceUnit 이 같은 국내파생/USD정산 판정·USD($)·USDT·원·pt 리터럴을 쓰는지(갈라지면 실패)."),
    ("체결 계좌 배지 문구 두 벌", "check_fill_account_tag_parity.py",
     "데스크톱·모바일이 같은 fillAccountTag() label·모의/실계좌 설명문구를 쓰는지(갈라지면 실패)."),
    ("거래소 연결 판정(connectCheck) 두 벌", "check_connect_check_parity.py",
     "데스크톱·모바일이 같은 verdictFromCryptoBalance/recheckVerdictFromCryptoBalance/"
     "authBlockedVerdict title·detail · balanceReasonBranch 매핑을 쓰는지(갈라지면 실패)."),
    ("고객게시판 열기 쪽지(supportOpenRequest) 두 벌", "check_support_open_request_parity.py",
     "데스크톱·모바일이 같은 supportOpenPostId() 본문·SUPPORT_OPEN_REQUEST_MAX_AGE_MS 값을"
     " 쓰는지(갈라지면 실패)."),
    ("AI 모드 정지 판정(aiModeHalt) 세 벌", "check_ai_mode_halt_parity.py",
     "데스크톱 HALT_VALUE·모바일 AI_MODE_HALT·백엔드 settings.py aiMode 기본값이 같은"
     " '정지' 를 쓰고, 두 플랫폼 aiModeHalt() 가 실제로 같은 값에서만 halted:true 가"
     " 되는지(갈라지면 실패)."),
    ("국내주식 호가단위(tick) 순수함수 7종 두 벌", "check_krx_tick_parity.py",
     "데스크톱·모바일 krxTickSize·isOnKrxTick·floorToKrxTick·ceilToKrxTick·"
     "stepKrxPrice·krxTickHintText·krxOffTickWarningText 가 대역경계·소수 가격"
     " 샘플에서 실제로 같은 값을 내는지(갈라지면 실패)."),
    ("모의전용 자산군 안내 문장 두 벌", "check_license_mock_asset_note_parity.py",
     "데스크톱 licenseMockAssetsNote·모바일 mockOnlyAssetsNote 가 같은 모의전용"
     " 꼬리표·안내 문장을 쓰는지(갈라지면 실패)."),
    ("거래소 주문 접수 시간대 경고(nxtVenueNote) 두 벌", "check_nxt_venue_note_parity.py",
     "데스크톱·모바일 nxtVenueNote·nxtMemberVerdict 가 member/unlisted/unknown ×"
     " krx/nxt/auto × membersFailed 전 분기에서 같은 text·tone 을 내는지(갈라지면 실패)."),
    ("마켓 복제 1회 투입금 프리필 판정(marketplaceSizePrefill) 두 벌", "check_marketplace_size_prefill_decision_parity.py",
     "데스크톱·모바일 marketplaceSizePrefill() 이 단위일치·단위불일치·잔고비율·"
     "타입모름 등 8가지 시나리오에서 같은 value/note null 여부를 내는지(갈라지면 실패)."),
    ("인스턴스 추가 등급 제약 안내(instanceAddLicenseNotice) 두 벌", "check_instance_add_license_notice_parity.py",
     "데스크톱·모바일 instanceAddLicenseNotice() 가 자산군 나열(실계좌 먼저·모의"
     " 꼬리표 뒤)·mockAssetsNote/mockOnlyText null 조건·instanceReached 판정을"
     " 8가지 시나리오에서 같은 구조로 내는지(갈라지면 실패)."),
    ("과거 성과 미리보기 가능 자산군(backtestPreviewScope) 두 벌", "check_backtest_preview_scope_parity.py",
     "데스크톱·모바일 BACKTEST_UNSUPPORTED_ASSET_CLASSES·ASSET_CLASS_LABEL·"
     " backtestPreviewAvailable/BlockNote() 가 7가지 입력에서 같은 값을 내는지"
     "(갈라지면 실패)."),
    ("모의투자 수량 입력 판정(paperQtyInput) 두 벌", "check_paper_qty_input_parity.py",
     "데스크톱·모바일이 같은 paperQtyInput 로직(주석 제외)을 쓰는지(갈라지면 실패)."),
    ("거래소 키 발급 페이지 주소 두 벌", "check_broker_guide_url_parity.py",
     "데스크톱 brokerCatalog.BROKER_GUIDE_URL·모바일 brokerGuideUrl.BROKER_GUIDE_URL 이"
     " 공통 id 에 같은 발급 페이지 주소를 쓰는지(한쪽만 있는 id 는 정상·갈라지면 실패)."),
    ("카페24 신청폼 계약 테스트", "check_contract_tests.py",
     "`_homepage_cafe24/js/__tests__/*.contract.test.mjs` 가 손으로만 돌던 것을 "
     "여기 배선했다 — 실패했으면 전화번호·브로커 가이드 동기화 규칙이 깨졌다."),
]


def main() -> int:
    results = []
    for label, script, hint in CHECKS:
        path = HERE / script
        if not path.exists():
            results.append((label, "없음", f"{script} 가 없다"))
            continue
        print(f"\n── {label} ──────────────────────────────")
        p = subprocess.run([sys.executable, str(path)], text=True,
                           encoding="utf-8", errors="replace",
                           capture_output=True)
        out = (p.stdout or "").rstrip()
        if out:
            print(out)
        if p.returncode == 0:
            results.append((label, "통과", ""))
        else:
            results.append((label, "실패", hint))

    print("\n=== 요약 ===")
    bad = 0
    for label, verdict, hint in results:
        mark = {"통과": "OK  ", "실패": "실패", "없음": "----"}[verdict]
        print(f"  [{mark}] {label}")
        if verdict == "실패":
            bad += 1
            print(f"         → {hint}")
    print(f"\n  {len(results) - bad}/{len(results)} 통과")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())

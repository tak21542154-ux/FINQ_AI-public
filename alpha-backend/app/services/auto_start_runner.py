"""v16 (2026-05-21) — 인스턴스 auto_start 자동 시작 task.

백엔드 lifespan 시작 시 한 번 실행 — auto_start=True 이고 현재 stopped 상태인 모든
인스턴스를 자동으로 start_instance() 호출.

사용자 요구: "최초 1회 증권사 로그인 방식만 선택하면 그 다음부터는 자동 로그인"
"""
from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger(__name__)


async def _notify_failures(db, failures: list) -> dict:
    """못 뜬 인스턴스를 **주인별로 한 번씩** 단말에 알린다(best-effort).

    ★왜 한 번씩인가★ 백엔드 재시작·키 만료처럼 한 번에 여러 대가 함께 못 뜨는 갈래가
    있다. 인스턴스마다 알림을 보내면 잠금화면이 같은 말로 덮인다 — 고객은 그것을
    끄게 되고, 그러면 정작 한 대만 못 뜬 날을 놓친다.

    ★§178★ 여기서 실패해도 자동 시작 결과(`stats`)는 바꾸지 않는다. 알림은 알림이고,
    "켰다/못 켰다" 는 이미 위에서 사실대로 세었다. 보내지 못한 이유는 로그에 남긴다.

    Returns: `{user_id: 발송결과}` — 아무것도 못 보냈으면 빈 dict.
    """
    out: dict = {}
    if not failures:
        return out
    try:
        from app.api.routes.push import is_category_enabled
        from app.models.models import DeviceToken
        from app.services.instance_start_push import (
            PUSH_CATEGORY, send_auto_start_failure_push,
        )

        by_user: dict = {}
        for f in failures:
            uid = (f or {}).get("user_id")
            if uid is None:
                continue
            by_user.setdefault(uid, []).append({"id": f.get("id"), "name": f.get("name")})

        for uid, items in by_user.items():
            # 고객이 「시스템 알림」을 껐으면 토큰을 읽지도 않는다.
            enabled = is_category_enabled(uid, PUSH_CATEGORY, db)
            tokens = []
            if enabled:
                tokens = [t for (t,) in db.query(DeviceToken.token)
                          .filter(DeviceToken.user_id == uid,
                                  DeviceToken.is_active.is_(True)).all() if t]
            res = send_auto_start_failure_push(
                tokens=tokens, instances=items, category_enabled=enabled,
            )
            out[uid] = res
            logger.info(
                "[auto-start] user=%s 실패 알림 - 인스턴스 %d대, 발송 %s건%s",
                uid, len(items), res.get("sent"),
                f" (건너뜀: {res['skipped']})" if res.get("skipped") else "",
            )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[auto-start] 실패 알림 처리 실패: %s", exc)
    return out


async def run_auto_start_once(delay_sec: float = 5.0) -> dict:
    """lifespan 시작 후 N초 후에 1회 실행.

    Returns:
        {"started": N, "skipped": N, "errors": N}
    """
    # 부팅 직후 다른 task (DB migrate, ws 초기화 등) 완료 대기
    await asyncio.sleep(delay_sec)

    # ★"locked" 는 실패가 아니다★ 잠긴 계정을 **일부러** 안 켠 회다
    #   (`instance_manager.is_account_locked`). errors 에 섞으면 운영 로그가
    #   「자동 시작이 고장났다」고 말하고, 고객에게는 눌러도 소용없는 실패 알림이 간다.
    stats = {"started": 0, "skipped": 0, "errors": 0, "locked": 0}
    # ★못 뜬 것만 모은다★ 여기 담긴 것이 그대로 고객 단말로 간다(아래 `_notify_failures`).
    failures: list[dict] = []
    try:
        from app.db.database import SessionLocal
        from app.models.models import TradingInstance
        from app.services.instance_manager import instance_manager

        db = SessionLocal()
        try:
            # auto_start=True 이고 현재 running 아닌 인스턴스
            targets = (
                db.query(TradingInstance)
                .filter(
                    TradingInstance.auto_start == True,  # noqa: E712
                    TradingInstance.status != "running",
                )
                .all()
            )
            logger.info("[auto-start] %d 개 인스턴스 자동 시작 시도", len(targets))

            for inst in targets:
                # ★한 건이 실패해도 뒤를 막지 않는다★ 인스턴스마다 따로 잡는다.
                try:
                    # auto=True — 고객이 누른 적이 없는 갈래다. 실패하면 화면 문구가
                    # "서버가 자동 시작을 시도했지만…" 으로 달라진다.
                    res = await instance_manager.start_instance(
                        db, inst.id, inst.user_id, auto=True
                    )
                except Exception as e:  # noqa: BLE001
                    stats["errors"] += 1
                    failures.append({"user_id": inst.user_id, "id": inst.id, "name": inst.name})
                    logger.warning("[auto-start] inst=%d (%s) 실패: %s", inst.id, inst.name, e)
                    continue

                # ★돌아온 결과를 세지 않고 '켰다' 고 세지 않는다★ (2026-09-06)
                #   start_instance 는 어댑터가 없으면 예외가 아니라 {"status": "error"}
                #   로 돌아온다. 예전에는 그것도 started 로 세어, 운영 로그가
                #   "started=3" 이라고 말하는 동안 실제로는 한 대도 안 떠 있었다(§178).
                st = (res or {}).get("status")
                # ★잠긴 계정은 켜지 않는 것이 맞다★ (2026-09-10)
                #   라이선스 만료로 잠긴 계정은 `stop_user_trading` 이 인스턴스를
                #   내리지만 `auto_start` 는 그대로 True 다 — 예전에는 재시작마다
                #   여기서 되살아나 **로그인조차 못 하는 고객의 실계좌**에서 주문이
                #   다시 나갔다. 지금은 `start_instance` 가 거절한다.
                #   ★알림을 보내지 않는다★ 잠긴 계정은 앱에 들어올 수 없어 눌러도
                #   갈 곳이 없다. 갱신 안내는 라이선스 쪽(`license_reminder`)의 일이다.
                if st == "account_locked":
                    stats["locked"] += 1
                    logger.info(
                        "[auto-start] inst=%d (%s) 계정 잠김 — 켜지 않음", inst.id, inst.name
                    )
                    continue
                if st in ("started", "already_running"):
                    stats["started" if st == "started" else "skipped"] += 1
                    logger.info("[auto-start] inst=%d (%s) %s", inst.id, inst.name, st)
                else:
                    stats["errors"] += 1
                    failures.append({"user_id": inst.user_id, "id": inst.id, "name": inst.name})
                    logger.warning(
                        "[auto-start] inst=%d (%s) 시작 실패: %s",
                        inst.id, inst.name, (res or {}).get("reason") or st,
                    )

            # ★고객이 누른 적이 없는 갈래다★ 화면에만 적어 두면 아무도 안 본다.
            #   알림이 실패해도 자동 시작의 결과는 위에서 이미 사실대로 세었다 —
            #   그래서 이 함수는 예외를 밖으로 던지지 않고 `stats` 도 바꾸지 않는다.
            await _notify_failures(db, failures)
        finally:
            db.close()
    except Exception as e:  # noqa: BLE001
        logger.warning("[auto-start] 초기화 실패: %s", e)

    logger.info(
        "[auto-start] 완료 — started=%d, skipped=%d, errors=%d, locked=%d",
        stats["started"], stats["skipped"], stats["errors"], stats["locked"],
    )
    return stats


def _is_paper_resume_target(inst) -> bool:
    """부팅 때 서버가 다시 켜 줄 모의 인스턴스인가.

    · 실계좌는 **절대** 아니다(서버가 실계좌를 임의로 켜지 않는다 — `reconcile_dead_runtimes`).
    · DB 가 «가동중» 인 채 재시작을 맞은 것, 또는 이전 재시작 때 서버가
      `runtime_lost` 로 내린 것(고객이 끈 것이 아니다)만. 고객이 직접 끈 인스턴스는
      `system_stopped_reason` 이 없으므로 켜지 않는다.
    """
    from app.services.instance_manager import (
        SYSTEM_STOP_REASON_KEY, SYSTEM_STOP_RUNTIME_LOST,
    )

    if not bool(getattr(inst, "is_mock", False)):
        return False
    if inst.status == "running":
        return True
    cfg = inst.config if isinstance(getattr(inst, "config", None), dict) else {}
    return inst.status == "stopped" and cfg.get(SYSTEM_STOP_REASON_KEY) == SYSTEM_STOP_RUNTIME_LOST


async def resume_paper_instances_once(delay_sec: float = 2.0) -> dict:
    """서버 재시작으로 멈춘 **모의투자** 인스턴스를 다시 켜고, 함께 멈춘 전략을 재개한다.

    ★왜 (2026-11-14 운영 실측)★ 배포로 재시작하면 인스턴스 런타임(프로세스 메모리)이
    사라지고, 몇 분 뒤 화면 조회가 그 인스턴스를 stopped 로 내리며 예약매매 전략까지
    일시정지했다. 모의투자 전략은 «실전처럼 계속 도는 모습» 이 존재 이유인데 배포마다
    조용히 멈췄다. 모의는 실주문이 없으므로 서버가 다시 켜도 고객 돈에 닿지 않는다.

    전략 재개는 `resume_strategies_for_instance` 한 벌을 쓴다 — `[instance_stop]` 표식이
    붙은 것(인스턴스와 함께 멈춘 것)만 살리고, 서킷브레이커·긴급정지·고객이 직접 멈춘
    전략은 건드리지 않는다.
    """
    await asyncio.sleep(delay_sec)
    stats = {"started": 0, "errors": 0, "strategies_resumed": 0}
    from app.services.instance_manager import instance_manager

    try:
        from app.db.database import SessionLocal
        from app.engine.scheduled_strategy_engine import resume_strategies_for_instance
        from app.models.models import TradingInstance

        db = SessionLocal()
        try:
            rows = (db.query(TradingInstance)
                    .filter(TradingInstance.is_mock == True)  # noqa: E712
                    .filter(TradingInstance.status.in_(("running", "stopped")))
                    .all())
            targets = [i for i in rows if _is_paper_resume_target(i)]
            logger.info("[paper-resume] 재시작으로 멈춘 모의 인스턴스 %d개 재가동 시도", len(targets))
            for inst in targets:
                try:
                    res = await instance_manager.start_instance(db, inst.id, inst.user_id, auto=True)
                    st = (res or {}).get("status")
                    if st not in ("started", "already_running"):
                        stats["errors"] += 1
                        logger.warning("[paper-resume] inst=%d 시작 실패: %s",
                                       inst.id, (res or {}).get("reason") or st)
                        continue
                    stats["started"] += 1
                    r = resume_strategies_for_instance(db, inst.id, inst.user_id)
                    stats["strategies_resumed"] += len(r.get("resumed") or [])
                    logger.info("[paper-resume] inst=%d (%s) %s · 전략 재개 %s",
                                inst.id, inst.name, st, r.get("resumed"))
                except Exception as e:  # noqa: BLE001
                    stats["errors"] += 1
                    logger.warning("[paper-resume] inst=%d 실패: %s", inst.id, e)
        finally:
            db.close()
    except Exception as e:  # noqa: BLE001
        logger.warning("[paper-resume] 조회 실패: %s", e)
    finally:
        # 끝났다는 표시 — 이후로는 못 뜬 모의 인스턴스도 종전대로 사실대로 내린다.
        instance_manager.paper_boot_resume_done = True
    logger.info("[paper-resume] 완료 %s", stats)
    return stats

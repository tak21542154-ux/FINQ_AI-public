"""인스턴스 여러 개를 «한 루프에» 동시에 굴려도 서로 섞이지 않는가 (2026-09-16)

────────────────────────────────────────────────────────────────────────────
회장님 지시(2026-09-06): "인스턴스 동시에 여러개 가동 되는지도 테스트해봐야돼"
────────────────────────────────────────────────────────────────────────────
실사용자는 계좌·전략 인스턴스를 여러 개 띄운다. 엔진 폴링 루프가 인스턴스 N개를
동시에 굴릴 때 세 가지를 봐야 한다:

  ① 서로 주문이 섞이지 않는가 (교차 오염)
  ② 한 인스턴스의 오류가 다른 인스턴스를 멈추지 않는가
  ③ 같은 전략이 이중 주문을 내지 않는가

★앞선 세 회차가 이 셋을 «따로» 닫았다★
  ③ → `fab49b8db` (시작 경합 · 인스턴스별 락)
  ② → `40ad7468d` (시작 실패를 정직하게 말한다)
  ① → `00b6fe5b0` (모의 어댑터 캐시 키에 instance_id 를 넣었다)

그런데 **셋을 한 루프에 함께 태워 본 기록은 없었다.** 조각마다 단위로 확인했을
뿐이고, 회장님이 말씀하신 「동시에 여러 개 가동」 그 자체는 재지 않았다.
단위가 각각 맞아도 합쳐 놓으면 어긋나는 일은 흔하다 — 이 파일이 그 자리를 잰다.

★실제 루프 본문을 태운다 — 흉내내지 않는다★
`run_scheduled_strategy_cycle()` 은 운영에서 30초마다 도는 바로 그 본문이다
(`run_scheduled_strategy_loop` 이 이 함수를 `while` 로 감쌀 뿐이다). 테스트에서
gather 를 다시 짜 맞추면 «테스트가 테스트를 검사하는» 꼴이 되어, 정작 운영
루프가 바뀌어도 초록으로 남는다.
"""
from __future__ import annotations

import asyncio
from collections import Counter
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.engine.scheduled_strategy_engine as eng
import app.models.models as m
from app.db.database import Base


INSTANCES = 3
STRATS_PER_INSTANCE = 2          # 3 × 2 = 전략 여섯


@pytest.fixture
def world(monkeypatch):
    """인스턴스 셋 · 전략 여섯을 실제 DB 에 심고, 엔진이 그 DB 를 보게 한다."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,       # 같은 in-memory DB 를 여러 세션이 공유하게
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)

    db = Session()
    try:
        user = m.User(username="multi_inst", email="mi@t.local",
                      hashed_password="x", is_active=True, is_admin=False)
        db.add(user)
        db.commit()
        db.refresh(user)

        now = datetime.now(timezone.utc)
        inst_ids: list[int] = []
        strat_ids: list[int] = []
        for i in range(INSTANCES):
            inst = m.TradingInstance(
                user_id=user.id, name=f"인스턴스{i}", broker_type="mock",
                account_no="", status="running", is_mock=True,
            )
            db.add(inst)
            db.commit()
            db.refresh(inst)
            inst_ids.append(inst.id)

            for j in range(STRATS_PER_INSTANCE):
                s = m.ScheduledStrategy(
                    user_id=user.id, instance_id=inst.id, asset_class="stock",
                    symbol=f"00593{i}{j}", status="pending_entry",
                    expires_at=now + timedelta(days=3), user_consent_at=now,
                )
                db.add(s)
                db.commit()
                db.refresh(s)
                strat_ids.append(s.id)
    finally:
        db.close()

    yield Session, inst_ids, strat_ids
    engine.dispose()


def _patch_eval(monkeypatch, seen: list, *, boom_for: set[int] | None = None):
    """`_evaluate_one` 을 가로채 «어느 전략이 몇 번 불렸는지» 기록한다.

    ★루프 본문(gather·예외 기록)은 진짜 것을 그대로 쓴다★ 바꾸는 것은 전략 한
    개를 평가하는 부분뿐이고, 이 파일이 재려는 것은 바로 그 바깥이다.
    """
    boom_for = boom_for or set()

    async def fake(strategy):
        # 실제 평가처럼 한 번은 이벤트 루프를 놓는다 — 동시에 도는 성질을 재현한다.
        await asyncio.sleep(0)
        seen.append((strategy.id, strategy.instance_id))
        if strategy.id in boom_for:
            raise RuntimeError(f"전략 {strategy.id} 평가 실패(모의)")

    monkeypatch.setattr(eng, "_evaluate_one", fake)


# ═══════════════════════════════════════════════════════════════════════════
# ③ 이중 주문 — 한 바퀴에 전략 하나는 «한 번만» 평가된다
# ═══════════════════════════════════════════════════════════════════════════

class TestNoDoubleEvaluation:
    def test_한_바퀴에_전략_여섯이_각각_한_번씩만_돈다(self, world, monkeypatch):
        Session, inst_ids, strat_ids = world
        seen: list = []
        _patch_eval(monkeypatch, seen)

        asyncio.run(eng.run_scheduled_strategy_cycle())

        counts = Counter(sid for sid, _ in seen)
        assert sorted(counts) == sorted(strat_ids), (
            f"평가된 전략이 다르다 — 기대 {sorted(strat_ids)} / 실제 {sorted(counts)}"
        )
        twice = {sid: n for sid, n in counts.items() if n != 1}
        assert not twice, (
            f"한 바퀴에 두 번 이상 평가된 전략: {twice}\n"
            f"평가가 두 번이면 **같은 신호에 주문이 두 번 나간다.**"
        )

    def test_두_바퀴를_돌려도_바퀴당_한_번씩이다(self, world, monkeypatch):
        """연달아 돌 때 앞 바퀴가 남긴 것이 다음 바퀴에 겹쳐 돌지 않는지."""
        Session, inst_ids, strat_ids = world
        seen: list = []
        _patch_eval(monkeypatch, seen)

        async def two():
            await eng.run_scheduled_strategy_cycle()
            await eng.run_scheduled_strategy_cycle()

        asyncio.run(two())

        counts = Counter(sid for sid, _ in seen)
        assert all(n == 2 for n in counts.values()), f"바퀴당 1회가 아니다: {counts}"


# ═══════════════════════════════════════════════════════════════════════════
# ① 교차 오염 — 전략은 «제 인스턴스» 것으로만 돈다
# ═══════════════════════════════════════════════════════════════════════════

class TestNoCrossContamination:
    def test_전략마다_제_인스턴스_번호를_들고_간다(self, world, monkeypatch):
        """엔진이 전략의 instance_id 를 잃거나 바꿔치면 **남의 계좌로 주문이 나간다.**"""
        Session, inst_ids, strat_ids = world
        seen: list = []
        _patch_eval(monkeypatch, seen)

        asyncio.run(eng.run_scheduled_strategy_cycle())

        db = Session()
        try:
            expected = {
                s.id: s.instance_id
                for s in db.query(m.ScheduledStrategy).all()
            }
        finally:
            db.close()

        wrong = [(sid, iid, expected[sid]) for sid, iid in seen if expected[sid] != iid]
        assert not wrong, f"전략이 남의 인스턴스로 갔다 (전략, 간곳, 제자리): {wrong}"

    def test_인스턴스_셋이_모두_제_몫만큼_돈다(self, world, monkeypatch):
        Session, inst_ids, strat_ids = world
        seen: list = []
        _patch_eval(monkeypatch, seen)

        asyncio.run(eng.run_scheduled_strategy_cycle())

        per_inst = Counter(iid for _, iid in seen)
        assert dict(per_inst) == {i: STRATS_PER_INSTANCE for i in inst_ids}, (
            f"인스턴스별 평가 수가 고르지 않다: {dict(per_inst)}"
        )


# ═══════════════════════════════════════════════════════════════════════════
# ② 오류 전파 — 한 인스턴스가 터져도 나머지는 계속 돈다
# ═══════════════════════════════════════════════════════════════════════════

class TestOneFailureDoesNotStopOthers:
    def test_한_인스턴스의_전략이_전부_터져도_나머지는_다_돈다(self, world, monkeypatch):
        """고객이 겪는 일 — 계좌 하나가 말썽이면 **나머지 계좌도 같이 멈추는** 것.

        루프는 `gather(..., return_exceptions=True)` 라 멈추지 않아야 한다.
        """
        Session, inst_ids, strat_ids = world
        db = Session()
        try:
            doomed_inst = inst_ids[1]
            doomed = {s.id for s in db.query(m.ScheduledStrategy)
                      .filter(m.ScheduledStrategy.instance_id == doomed_inst).all()}
        finally:
            db.close()

        seen: list = []
        _patch_eval(monkeypatch, seen, boom_for=doomed)

        asyncio.run(eng.run_scheduled_strategy_cycle())   # 예외가 새어 나오면 여기서 터진다

        evaluated = {sid for sid, _ in seen}
        assert evaluated == set(strat_ids), (
            f"터진 인스턴스 때문에 안 돈 전략이 있다 — 안 돈 것: {set(strat_ids) - evaluated}"
        )

    def test_터진_전략에는_사유가_남는다(self, world, monkeypatch):
        """§178 — 조용히 삼키면 고객은 '실행중' 표시만 보고 아무 일도 안 일어난다."""
        Session, inst_ids, strat_ids = world
        doomed_id = strat_ids[0]
        seen: list = []
        _patch_eval(monkeypatch, seen, boom_for={doomed_id})

        recorded: list = []
        monkeypatch.setattr(eng, "_record_check",
                            lambda sid, note, **kw: recorded.append((sid, note)))

        asyncio.run(eng.run_scheduled_strategy_cycle())

        got = [note for sid, note in recorded if sid == doomed_id]
        assert got, f"터진 전략 {doomed_id} 에 사유가 안 남았다 — 기록: {recorded}"
        assert "RuntimeError" in got[0], f"무엇이 터졌는지 안 적혔다: {got[0]}"

    def test_안_터진_전략에는_오류_사유를_남기지_않는다(self, world, monkeypatch):
        """멀쩡한 전략에 오류를 적으면 고객이 없는 사고를 본다."""
        Session, inst_ids, strat_ids = world
        doomed_id = strat_ids[0]
        seen: list = []
        _patch_eval(monkeypatch, seen, boom_for={doomed_id})

        recorded: list = []
        monkeypatch.setattr(eng, "_record_check",
                            lambda sid, note, **kw: recorded.append((sid, note)))

        asyncio.run(eng.run_scheduled_strategy_cycle())

        others = [sid for sid, _ in recorded if sid != doomed_id]
        assert not others, f"멀쩡한 전략에 오류가 적혔다: {others}"


# ═══════════════════════════════════════════════════════════════════════════
# 루프가 «살아 있다» 고 말하는가
# ═══════════════════════════════════════════════════════════════════════════

class TestPollMarkIsHonest:
    def test_전략이_하나도_없어도_한_바퀴는_돈_것으로_친다(self, world, monkeypatch):
        """활성 전략이 0개인 것과 엔진이 죽은 것은 다르다 — 섞이면 «죽었는데 살았다»가 된다."""
        Session, inst_ids, strat_ids = world
        db = Session()
        try:
            for s in db.query(m.ScheduledStrategy).all():
                s.status = "cancelled"
            db.commit()
        finally:
            db.close()

        marks: list = []
        monkeypatch.setattr(eng, "mark_engine_poll", lambda: marks.append(1))
        _patch_eval(monkeypatch, [])

        active = asyncio.run(eng.run_scheduled_strategy_cycle())
        assert active == []
        assert marks, "전략이 0개라고 폴링 표시를 안 찍으면 감시가 «엔진이 죽었다» 고 본다"

    def test_조회가_터져도_바퀴는_끝난다(self, world, monkeypatch):
        """DB 가 잠깐 죽어도 루프가 통째로 멈추면 안 된다(다음 바퀴에 회복해야 한다)."""
        Session, inst_ids, strat_ids = world

        def boom():
            raise RuntimeError("DB 커넥션 끊김(모의)")

        monkeypatch.setattr(eng, "SessionLocal", boom)
        active = asyncio.run(eng.run_scheduled_strategy_cycle())
        assert active == [], "조회가 터졌으면 빈 목록이어야 한다(지어내지 않는다)"

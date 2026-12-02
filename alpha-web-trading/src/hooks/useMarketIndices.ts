/**
 * useMarketIndices — 지수 두 칸을 그리는 화면이 보는 ★한 벌★.
 *
 * 묻는 쪽은 `lib/marketIndicesStore`(앱 전체에 하나) · 해석은
 * `lib/statusBarView.marketIndicesView`(판정·글자 한 벌). 이 훅은 그 둘을 잇기만
 * 한다 — 상단 툴바와 하단 상태바가 ★한 글자도 다르지 않은★ 답을 본다.
 */
import { useEffect, useState } from "react";
import {
  marketIndicesSnapshot,
  subscribeMarketIndices,
} from "@/lib/marketIndicesStore";
import {
  marketIndicesView,
  type MarketIndicesFetch,
  type MarketIndicesView,
} from "@/lib/statusBarView";

export function useMarketIndices(): MarketIndicesView {
  const [fetched, setFetched] = useState<MarketIndicesFetch>(marketIndicesSnapshot);
  useEffect(() => subscribeMarketIndices(setFetched), []);
  return marketIndicesView(fetched);
}

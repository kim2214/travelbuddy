// 환율 로딩/캐시/에러 상태를 관리하는 훅. 화면에 돌아오면 만료된 환율을 다시 받아요.

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchRates, type Rates } from "../lib/exchangeRate";

export interface UseExchangeRateResult {
  rates: Rates | null;
  /** 환율 제공처가 이 환율을 갱신한 시각 (epoch ms). "○○ 기준" 표시에 써요. */
  updatedAt: number | null;
  /** 최신 환율을 받지 못해 저장된(만료된) 환율을 쓰고 있는지 여부 */
  stale: boolean;
  loading: boolean;
  /** 환율을 전혀 구하지 못했는지 여부 (저장된 환율도 없음) */
  error: boolean;
  reload: () => void;
}

export function useExchangeRate(): UseExchangeRateResult {
  const [rates, setRates] = useState<Rates | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // 가장 최근 요청만 상태에 반영해요. (언마운트/재요청 이후의 늦은 응답이 덮어쓰지 않도록)
  const latestRequestRef = useRef(0);
  const inFlightRef = useRef(false);

  /**
   * 환율을 불러와요.
   * silent면 로딩 표시 없이 조용히 갱신하고, 실패해도 지금 보여주는 상태를 그대로 둬요.
   * (화면에 돌아왔을 때의 자동 갱신용 — fetchRates는 캐시가 신선하면 요청 없이 캐시를 돌려줘요)
   */
  const load = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    const requestId = (latestRequestRef.current += 1);
    const isLatest = () => latestRequestRef.current === requestId;
    inFlightRef.current = true;
    if (!silent) {
      setLoading(true);
      setError(false);
    }
    try {
      const result = await fetchRates();
      if (!isLatest()) {
        return;
      }
      setRates(result.rates);
      setUpdatedAt(result.updatedAt);
      setStale(result.stale);
      setError(false);
    } catch {
      if (isLatest() && !silent) {
        setError(true);
      }
    } finally {
      if (isLatest()) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();

    // 앱을 켜 둔 채 다른 화면에 다녀오면 환율이 진입 시점 값에 머물러요.
    // 화면에 돌아올 때 다시 확인해, 캐시가 만료됐으면 새 환율로 바꿔요.
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !inFlightRef.current) {
        void load({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      // 진행 중인 요청의 응답이 언마운트 후 상태를 건드리지 않게 무효화해요.
      latestRequestRef.current += 1;
    };
  }, [load]);

  return { rates, updatedAt, stale, loading, error, reload: () => void load() };
}

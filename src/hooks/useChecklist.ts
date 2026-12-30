// 국가별 체크리스트 상태(체크 토글 + 커스텀 항목 추가/삭제)를 관리하고 Storage에 동기화하는 훅.

import { useCallback, useEffect, useMemo, useState } from "react";

import { getCountry, type ChecklistCategory } from "../data/countries";
import {
  loadChecklist,
  saveChecklist,
  type ChecklistState,
  type CustomChecklistItem,
} from "../lib/checklistStorage";

export interface ChecklistRow {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  custom: boolean;
  category: ChecklistCategory;
}

interface UseChecklistResult {
  rows: ChecklistRow[];
  checkedCount: number;
  totalCount: number;
  /** 0~1 진행률 */
  progress: number;
  loading: boolean;
  toggle: (id: string) => void;
  addCustom: (label: string) => void;
  removeCustom: (id: string) => void;
  /** 체크를 모두 풀어요. 직접 추가한 항목은 그대로 둬요. (같은 여행지를 다시 준비할 때) */
  uncheckAll: () => void;
}

const EMPTY_STATE: ChecklistState = { checkedIds: [], customItems: [], nextSeq: 0 };

export function useChecklist(countryCode: string): UseChecklistResult {
  const country = useMemo(() => getCountry(countryCode), [countryCode]);
  // 상태를 어느 국가의 것인지와 함께 들고 있어요. 국가가 바뀐 직후 렌더에서 이전 국가의
  // 체크 상태가 새 국가 목록에 잠깐 적용되는 일(공통 항목 id가 같아 체크된 것처럼 보임)을
  // 막기 위해, 국가가 일치하지 않으면 로딩 중(빈 상태)으로 취급해요.
  const [loaded, setLoaded] = useState<{ countryCode: string; state: ChecklistState } | null>(
    null,
  );
  const loading = loaded == null || loaded.countryCode !== countryCode;
  const state = loading ? EMPTY_STATE : loaded.state;

  // 국가가 바뀌면 해당 국가 상태를 로드해요.
  useEffect(() => {
    let active = true;
    void loadChecklist(countryCode).then((next) => {
      if (active) {
        setLoaded({ countryCode, state: next });
      }
    });
    return () => {
      active = false;
    };
  }, [countryCode]);

  // 상태 변경 시 Storage에 반영해요.
  // 로드가 끝나기 전의 조작은 무시해요 — 빈 상태 기반으로 저장하면
  // 곧 도착할 로드 결과가 사용자의 변경을 덮어써 유실돼요.
  const persist = useCallback(
    (next: ChecklistState) => {
      if (loading) {
        return;
      }
      setLoaded({ countryCode, state: next });
      void saveChecklist(countryCode, next);
    },
    [countryCode, loading],
  );

  const checkedSet = useMemo(() => new Set(state.checkedIds), [state.checkedIds]);

  const rows = useMemo<ChecklistRow[]>(() => {
    const presetRows: ChecklistRow[] = country.checklistPreset.map((item) => ({
      id: item.id,
      label: item.label,
      hint: item.hint,
      checked: checkedSet.has(item.id),
      custom: false,
      category: item.category,
    }));
    const customRows: ChecklistRow[] = state.customItems.map((item) => ({
      id: item.id,
      label: item.label,
      checked: checkedSet.has(item.id),
      custom: true,
      category: "기타",
    }));
    return [...presetRows, ...customRows];
  }, [country.checklistPreset, state.customItems, checkedSet]);

  const checkedCount = rows.filter((r) => r.checked).length;
  const totalCount = rows.length;
  const progress = totalCount === 0 ? 0 : checkedCount / totalCount;

  const toggle = useCallback(
    (id: string) => {
      const nextChecked = checkedSet.has(id)
        ? state.checkedIds.filter((x) => x !== id)
        : [...state.checkedIds, id];
      persist({ ...state, checkedIds: nextChecked });
    },
    [checkedSet, state, persist],
  );

  const addCustom = useCallback(
    (label: string) => {
      const trimmed = label.trim();
      if (trimmed === "") {
        return;
      }
      const seq = state.nextSeq;
      const item: CustomChecklistItem = {
        id: `custom_${countryCode}_${seq}`,
        label: trimmed,
      };
      persist({
        ...state,
        customItems: [...state.customItems, item],
        nextSeq: seq + 1,
      });
    },
    [countryCode, state, persist],
  );

  const removeCustom = useCallback(
    (id: string) => {
      persist({
        ...state,
        checkedIds: state.checkedIds.filter((x) => x !== id),
        customItems: state.customItems.filter((x) => x.id !== id),
      });
    },
    [state, persist],
  );

  const uncheckAll = useCallback(() => {
    persist({ ...state, checkedIds: [] });
  }, [state, persist]);

  return {
    rows,
    checkedCount,
    totalCount,
    progress,
    loading,
    toggle,
    addCustom,
    removeCustom,
    uncheckAll,
  };
}

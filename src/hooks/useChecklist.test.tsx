// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useChecklist } from "./useChecklist";

vi.mock("@apps-in-toss/web-framework", () => ({
  Storage: { getItem: vi.fn(), setItem: vi.fn() },
}));

import { Storage } from "@apps-in-toss/web-framework";

const getItem = vi.mocked(Storage.getItem);
const setItem = vi.mocked(Storage.setItem);

beforeEach(() => {
  getItem.mockResolvedValue(null);
  setItem.mockResolvedValue(undefined);
});

async function renderChecklist(code = "JP") {
  const view = renderHook(() => useChecklist(code));
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

describe("useChecklist", () => {
  it("프리셋 항목을 카테고리와 함께 로드한다", async () => {
    const { result } = await renderChecklist();
    const passport = result.current.rows.find((r) => r.id === "passport");
    expect(passport).toBeDefined();
    expect(passport?.category).toBe("서류");
    expect(result.current.totalCount).toBeGreaterThan(0);
    expect(result.current.checkedCount).toBe(0);
    expect(result.current.progress).toBe(0);
  });

  it("toggle이 체크 상태를 바꾸고 저장한다", async () => {
    const { result } = await renderChecklist();

    act(() => result.current.toggle("passport"));
    expect(result.current.rows.find((r) => r.id === "passport")?.checked).toBe(true);
    expect(result.current.checkedCount).toBe(1);
    expect(setItem).toHaveBeenCalled();

    act(() => result.current.toggle("passport"));
    expect(result.current.rows.find((r) => r.id === "passport")?.checked).toBe(false);
    expect(result.current.checkedCount).toBe(0);
  });

  it("addCustom이 공백을 제거해 기타 카테고리에 추가한다", async () => {
    const { result } = await renderChecklist();
    const before = result.current.totalCount;

    act(() => result.current.addCustom("  보조배터리  "));

    const added = result.current.rows.find((r) => r.custom);
    expect(added?.label).toBe("보조배터리");
    expect(added?.category).toBe("기타");
    expect(result.current.totalCount).toBe(before + 1);
  });

  it("공백만 입력하면 추가하지 않는다", async () => {
    const { result } = await renderChecklist();
    const before = result.current.totalCount;

    act(() => result.current.addCustom("   "));

    expect(result.current.totalCount).toBe(before);
  });

  it("removeCustom 후 재추가 시 id가 겹치지 않는다", async () => {
    const { result } = await renderChecklist();

    act(() => result.current.addCustom("칫솔"));
    const first = result.current.rows.find((r) => r.custom);
    expect(first).toBeDefined();

    act(() => result.current.toggle(first!.id));
    expect(result.current.rows.find((r) => r.id === first!.id)?.checked).toBe(true);

    act(() => result.current.removeCustom(first!.id));
    expect(result.current.rows.find((r) => r.id === first!.id)).toBeUndefined();
    // 체크 상태도 함께 제거돼요.
    expect(result.current.checkedCount).toBe(0);

    act(() => result.current.addCustom("칫솔"));
    const second = result.current.rows.find((r) => r.custom);
    expect(second!.id).not.toBe(first!.id);
  });

  it("로드가 끝나기 전의 토글은 무시한다 (로드 결과를 덮어쓰지 않음)", async () => {
    let resolveLoad!: (value: string | null) => void;
    getItem.mockReturnValue(
      new Promise<string | null>((resolve) => {
        resolveLoad = resolve;
      }),
    );

    const { result } = renderHook(() => useChecklist("JP"));
    expect(result.current.loading).toBe(true);

    // 로딩 중 토글: 저장되지도, 상태에 반영되지도 않아요.
    act(() => result.current.toggle("passport"));
    expect(setItem).not.toHaveBeenCalled();
    expect(result.current.checkedCount).toBe(0);

    await act(async () => {
      resolveLoad(JSON.stringify({ checkedIds: ["esim"], customItems: [], nextSeq: 0 }));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    // 로드 결과가 온전히 반영돼요.
    expect(result.current.rows.find((r) => r.id === "passport")?.checked).toBe(false);
    expect(result.current.rows.find((r) => r.id === "esim")?.checked).toBe(true);
  });

  it("저장된 상태(체크·커스텀)를 복원한다", async () => {
    getItem.mockResolvedValue(
      JSON.stringify({
        checkedIds: ["passport", "custom_JP_0"],
        customItems: [{ id: "custom_JP_0", label: "우산" }],
        nextSeq: 1,
      }),
    );
    const { result } = await renderChecklist();

    expect(result.current.rows.find((r) => r.id === "passport")?.checked).toBe(true);
    const custom = result.current.rows.find((r) => r.id === "custom_JP_0");
    expect(custom?.label).toBe("우산");
    expect(custom?.checked).toBe(true);
  });

  it("uncheckAll이 체크만 풀고 직접 추가한 항목은 남긴다", async () => {
    const { result } = await renderChecklist();

    act(() => result.current.addCustom("보조 배터리"));
    act(() => result.current.toggle("passport"));
    act(() => result.current.toggle(result.current.rows.find((r) => r.custom)!.id));
    expect(result.current.checkedCount).toBe(2);

    act(() => result.current.uncheckAll());

    expect(result.current.checkedCount).toBe(0);
    expect(result.current.rows.find((r) => r.custom)?.label).toBe("보조 배터리");
    expect(JSON.parse(setItem.mock.lastCall![1] as string).checkedIds).toEqual([]);
  });

  it("국가가 바뀐 직후에도 이전 국가의 체크 상태를 보여주지 않는다", async () => {
    getItem.mockImplementation(async (key: string) =>
      key === "checklist_JP_v1"
        ? JSON.stringify({ checkedIds: ["passport"], customItems: [], nextSeq: 0 })
        : null,
    );
    const seen: { code: string; checked: number; loading: boolean }[] = [];
    const { result, rerender } = renderHook(
      ({ code }: { code: string }) => {
        const value = useChecklist(code);
        seen.push({ code, checked: value.checkedCount, loading: value.loading });
        return value;
      },
      { initialProps: { code: "JP" } },
    );
    await waitFor(() => expect(result.current.checkedCount).toBe(1));

    rerender({ code: "US" });
    await waitFor(() => expect(result.current.loading).toBe(false));

    // 여권(passport)은 두 나라 공통 id라, 이전 상태가 새 나라에 적용되면 체크된 것으로 보여요.
    const usRenders = seen.filter((s) => s.code === "US");
    expect(usRenders.length).toBeGreaterThan(0);
    expect(usRenders.every((s) => s.checked === 0)).toBe(true);
    expect(usRenders[0].loading).toBe(true);
  });
});

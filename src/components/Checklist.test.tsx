// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@apps-in-toss/web-framework", () => ({
  Storage: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("../lib/countryPreference", () => ({
  loadSelectedCountry: vi.fn(),
  saveSelectedCountry: vi.fn(),
}));
vi.mock("../lib/geo", () => ({ detectCountryByGPS: vi.fn() }));
// TDS 확인 창은 테스트 환경(jsdom)에서 닫힐 때 오류가 나서, 사용자의 선택만 흉내 내요.
const { openConfirm } = vi.hoisted(() => ({ openConfirm: vi.fn() }));
vi.mock("@toss/tds-mobile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@toss/tds-mobile")>()),
  useDialog: () => ({ openConfirm }),
}));

import { ThemeProvider } from "@toss/tds-mobile";

import { Storage } from "@apps-in-toss/web-framework";
import { loadSelectedCountry, saveSelectedCountry } from "../lib/countryPreference";
import { detectCountryByGPS } from "../lib/geo";
import { CountryProvider } from "../context/CountryProvider";
import { Checklist } from "./Checklist";

beforeEach(() => {
  vi.mocked(Storage.getItem).mockResolvedValue(null);
  vi.mocked(Storage.setItem).mockResolvedValue(undefined);
  vi.mocked(loadSelectedCountry).mockResolvedValue(null);
  vi.mocked(saveSelectedCountry).mockResolvedValue(undefined);
  vi.mocked(detectCountryByGPS).mockResolvedValue(null); // 기본 국가(JP) 유지
});

function renderChecklist(children: ReactNode = <Checklist />) {
  return render(
    <ThemeProvider>
      <CountryProvider>{children}</CountryProvider>
    </ThemeProvider>,
  );
}

describe("<Checklist />", () => {
  it("카테고리와 프리셋 항목을 렌더한다", async () => {
    renderChecklist();

    // 기본 국가 일본의 프리셋 항목
    expect(await screen.findByText("여권 (유효기간 6개월 이상)")).toBeInTheDocument();
    expect(screen.getByText("Visit Japan Web 사전 등록")).toBeInTheDocument();
    // 카테고리 헤더
    expect(screen.getByText("📄 서류")).toBeInTheDocument();
    expect(screen.getByText("🔌 전자기기")).toBeInTheDocument();
    // 입국 서류는 점검 시점과 재확인 안내를 함께 보여줘요.
    expect(screen.getByText(/입국 서류는 \d{4}년 \d{1,2}월 기준이에요/)).toBeInTheDocument();
  });

  it("항목을 탭하면 체크 상태가 토글된다", async () => {
    renderChecklist();

    const label = await screen.findByText("여권 (유효기간 6개월 이상)");
    const checkbox = screen.getByRole("checkbox", {
      name: "여권 (유효기간 6개월 이상)",
    });
    expect(checkbox).toHaveAttribute("aria-checked", "false");

    await userEvent.click(label);

    await waitFor(() => expect(checkbox).toHaveAttribute("aria-checked", "true"));
  });

  it("체크 모두 풀기는 확인을 받은 뒤 체크를 모두 푼다", async () => {
    renderChecklist();

    const label = await screen.findByText("여권 (유효기간 6개월 이상)");
    const checkbox = screen.getByRole("checkbox", { name: "여권 (유효기간 6개월 이상)" });
    // 체크한 항목이 없으면 버튼을 보여주지 않아요.
    expect(screen.queryByText("체크 모두 풀기")).not.toBeInTheDocument();

    await userEvent.click(label);
    await waitFor(() => expect(checkbox).toHaveAttribute("aria-checked", "true"));

    // 취소하면 그대로 둬요.
    openConfirm.mockResolvedValueOnce(false);
    await userEvent.click(screen.getByText("체크 모두 풀기"));
    await waitFor(() => expect(openConfirm).toHaveBeenCalledTimes(1));
    expect(checkbox).toHaveAttribute("aria-checked", "true");

    openConfirm.mockResolvedValueOnce(true);
    await userEvent.click(screen.getByText("체크 모두 풀기"));
    await waitFor(() => expect(checkbox).toHaveAttribute("aria-checked", "false"));
    expect(screen.queryByText("체크 모두 풀기")).not.toBeInTheDocument();
  });
});

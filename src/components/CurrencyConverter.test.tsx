// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@apps-in-toss/web-framework", () => ({
  Storage: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("../lib/countryPreference", () => ({
  loadSelectedCountry: vi.fn(),
  saveSelectedCountry: vi.fn(),
}));
vi.mock("../lib/geo", () => ({ detectCountryByGPS: vi.fn() }));

import { ThemeProvider } from "@toss/tds-mobile";

import { Storage } from "@apps-in-toss/web-framework";
import { loadSelectedCountry, saveSelectedCountry } from "../lib/countryPreference";
import { detectCountryByGPS } from "../lib/geo";
import { useCountry } from "../context/CountryContext";
import { CountryProvider } from "../context/CountryProvider";
import { ExchangeRateProvider } from "../context/ExchangeRateProvider";
import { CurrencyConverter } from "./CurrencyConverter";

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  vi.mocked(Storage.getItem).mockResolvedValue(null);
  vi.mocked(Storage.setItem).mockResolvedValue(undefined);
  vi.mocked(loadSelectedCountry).mockResolvedValue(null);
  vi.mocked(saveSelectedCountry).mockResolvedValue(undefined);
  vi.mocked(detectCountryByGPS).mockResolvedValue(null); // 기본 국가 JP (JPY)
});

function renderConverter() {
  return render(
    <ThemeProvider>
      <CountryProvider>
        <ExchangeRateProvider>
          <CurrencyConverter />
        </ExchangeRateProvider>
      </CountryProvider>
    </ThemeProvider>,
  );
}

// 국가 변경 테스트용 트리거. 실제 앱의 CountryPickerSheet 역할을 대신해요.
function CountrySwitcher({ to }: { to: string }) {
  const { setCountryCode } = useCountry();
  return (
    <button type="button" onClick={() => setCountryCode(to)}>
      국가 변경
    </button>
  );
}

function renderConverterWithSwitcher(to: string) {
  return render(
    <ThemeProvider>
      <CountryProvider>
        <ExchangeRateProvider>
          <CountrySwitcher to={to} />
          <CurrencyConverter />
        </ExchangeRateProvider>
      </CountryProvider>
    </ThemeProvider>,
  );
}

describe("<CurrencyConverter />", () => {
  it("환율을 받아 기본 입력(10,000엔)을 원화로 환산해 보여준다", async () => {
    // 1엔 = 10원 (rates.JPY = 0.1 → 1 KRW당 0.1엔)
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ result: "success", rates: { JPY: 0.1 } })),
    );

    renderConverter();

    // 10,000엔 → 100,000원 (결과 카드: 통화 라벨 + 금액)
    expect(await screen.findByText("100,000")).toBeInTheDocument();
    expect(screen.getByText("₩ KRW")).toBeInTheDocument();
  });

  it("방향 바꾸기를 누르면 KRW→JPY로 환산한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ result: "success", rates: { JPY: 0.1 } })),
    );

    renderConverter();
    await screen.findByText("100,000");

    await userEvent.click(screen.getByText("⇅ 방향 바꾸기"));

    // 10,000원 → 1,000엔
    expect(await screen.findByText("¥ JPY")).toBeInTheDocument();
    expect(await screen.findByText("1,000")).toBeInTheDocument();
  });

  it("금액을 이어서 입력해도 콤마가 누적되지 않는다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ result: "success", rates: { JPY: 0.1 } })),
    );

    renderConverter();
    await screen.findByText("100,000");

    const field = screen.getByPlaceholderText("금액을 입력해요");
    await userEvent.clear(field);
    await userEvent.type(field, "1000000");

    // 이전에는 "1,0,0,0,000"처럼 콤마가 누적됐어요.
    expect(field).toHaveValue("1,000,000");
    // 1,000,000엔 → 10,000,000원
    expect(await screen.findByText("10,000,000")).toBeInTheDocument();
  });

  it("국가를 바꾸면 입력 금액이 새 통화의 기본값으로 리셋된다", async () => {
    // 1엔 = 10원, 1달러 = 1,250원
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ result: "success", rates: { JPY: 0.1, USD: 0.0008 } }),
        ),
    );

    renderConverterWithSwitcher("US");

    // 기본 국가 일본: ¥10,000 → 100,000원
    expect(await screen.findByText("100,000")).toBeInTheDocument();

    await userEvent.click(screen.getByText("국가 변경"));

    // 미국 전환 시 입력이 $100으로 리셋: $100 → 125,000원
    // (이전 값이 남으면 $10,000 → 12,500,000원이 돼요)
    expect(await screen.findByText("125,000")).toBeInTheDocument();
  });

  it("KRW 입력 모드에서는 국가를 바꿔도 입력 금액을 유지한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ result: "success", rates: { JPY: 0.1, USD: 0.0008 } }),
        ),
    );

    renderConverterWithSwitcher("US");
    await screen.findByText("100,000");

    // KRW 입력 모드로 전환: ₩10,000 → ¥1,000
    await userEvent.click(screen.getByText("⇅ 방향 바꾸기"));
    await screen.findByText("1,000");

    // 국가를 바꿔도 입력 통화는 여전히 KRW라 값이 유지돼요: ₩10,000 → $8.00
    await userEvent.click(screen.getByText("국가 변경"));
    expect(await screen.findByText("8.00")).toBeInTheDocument();
    expect(screen.getByText("$ USD")).toBeInTheDocument();
  });

  it("환율을 못 받고 캐시도 없으면 재시도 안내를 보여준다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    renderConverter();

    expect(await screen.findByText("환율을 불러오지 못했어요")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });
  it("최신 환율을 못 받아 저장된 환율로 폴백하면 알리고, 다시 시도하면 갱신한다", async () => {
    const DAY = 24 * 60 * 60 * 1000;
    // 만료된(하루 지난) 캐시만 있고 네트워크는 실패해요.
    vi.mocked(Storage.getItem).mockImplementation(async (key: string) =>
      key === "rates_cache_v1"
        ? JSON.stringify({
            rates: { JPY: 0.1 },
            fetchedAt: Date.now() - DAY,
            updatedAt: Date.now() - DAY,
          })
        : null,
    );
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);

    renderConverter();

    // 저장된 환율로 계산은 계속 되고(10,000엔 = 100,000원), 폴백 사실을 알려요.
    expect(await screen.findByText("100,000")).toBeInTheDocument();
    expect(screen.getByText("최신 환율을 받지 못해 저장된 환율이에요")).toBeInTheDocument();

    // 네트워크가 돌아온 뒤 다시 시도하면 새 환율로 바뀌고 안내가 사라져요.
    fetchMock.mockResolvedValue(jsonResponse({ result: "success", rates: { JPY: 0.125 } }));
    await userEvent.click(screen.getByText("다시 시도"));

    expect(await screen.findByText("80,000")).toBeInTheDocument();
    expect(screen.queryByText("최신 환율을 받지 못해 저장된 환율이에요")).not.toBeInTheDocument();
  });

  it("기준 시각은 받아온 시각이 아니라 제공처의 환율 갱신 시각을 보여준다", async () => {
    // 제공처 갱신 시각: 2024-01-01 00:00 UTC
    const updatedMs = Date.parse("2024-01-01T00:00:00Z");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          result: "success",
          time_last_update_unix: updatedMs / 1000,
          rates: { JPY: 0.1 },
        }),
      ),
    );

    renderConverter();

    const expected = new Date(updatedMs).toLocaleString("ko-KR", {
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(await screen.findByText(`${expected} 기준`)).toBeInTheDocument();
  });
});

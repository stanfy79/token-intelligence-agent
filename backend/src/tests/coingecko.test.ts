import { afterEach, describe, it, expect, vi } from "vitest";
import { coingecko, parseTopHolders, parseOhlcvPoints, parseProToken, parsePublicToken } from "../services/coingecko/coingecko.client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseTopHolders", () => {
  it("parses CoinGecko Pro attributes.holders object payload", () => {
    const payload = {
      data: {
        id: "solana_JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        type: "top_holder",
        attributes: {
          last_updated_at: "2026-12-07T22:00:00Z",
          holders: [
            {
              rank: 1,
              address: "Wallet111",
              percentage: "31.0041",
              value: "6157733.22",
            },
            {
              rank: 2,
              address: "Wallet222",
              percentage: 8.75,
              value: null,
            },
          ],
        },
      },
    };

    expect(parseTopHolders(payload)).toEqual([
      { address: "Wallet111", sharePct: 31.0041, balanceUsd: 6157733.22 },
      { address: "Wallet222", sharePct: 8.75, balanceUsd: null },
    ]);
  });

  it("supports legacy array data entries with attributes", () => {
    const payload = {
      data: [
        { attributes: { address: "WalletA", percentage: "12.5", balance_usd: "1000" } },
      ],
    };

    expect(parseTopHolders(payload)).toEqual([
      { address: "WalletA", sharePct: 12.5, balanceUsd: 1000 },
    ]);
  });

  it("returns empty array when data is a non-array object without holders", () => {
    expect(parseTopHolders({ data: { id: "x", attributes: {} } })).toEqual([]);
    expect(parseTopHolders({})).toEqual([]);
    expect(parseTopHolders(null)).toEqual([]);
  });
});

describe("parseOhlcvPoints", () => {
  it("sorts descending OHLCV rows ascending by time and deduplicates timestamps", () => {
    const raw = [
      [1796680800, 1.2, 1.3, 1.1, 1.25, 100],
      [1796677200, 1.0, 1.2, 0.9, 1.15, 200],
      [1796677200, 1.05, 1.25, 0.95, 1.2, 250],
    ];

    expect(parseOhlcvPoints(raw)).toEqual([
      { time: 1796677200_000, open: 1.05, high: 1.25, low: 0.95, close: 1.2, volume: 250 },
      { time: 1796680800_000, open: 1.2, high: 1.3, low: 1.1, close: 1.25, volume: 100 },
    ]);
  });

  it("handles missing or non-array ohlcv_list", () => {
    expect(parseOhlcvPoints(null)).toEqual([]);
    expect(parseOhlcvPoints({})).toEqual([]);
  });
});

describe("getOhlcv", () => {
  it.each([
    ["24H", 24],
    ["7D", 168],
    ["30D", 720],
  ] as const)("requests enough hourly candles for %s", async (range, limit) => {
    const fetchMock = vi.fn(async (_input: string) =>
      new Response(JSON.stringify({ data: { attributes: { ohlcv_list: [] } }, meta: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await coingecko.getOhlcv(`pool-for-${range}`, range);

    expect(fetchMock.mock.calls[0]?.[0]?.toString()).toContain(`limit=${limit}`);
  });
});

describe("token imageUrl parsing", () => {
  it("extracts valid image_url from Pro and public token payloads", () => {
    const pro = parseProToken({
      data: {
        attributes: {
          name: "Bonk",
          symbol: "BONK",
          image_url: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg",
          price_usd: "0.00002",
        },
      },
    });
    expect(pro.imageUrl).toBe("https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg");

    const pub = parsePublicToken({
      data: {
        attributes: {
          name: "Unknown",
          symbol: "UNK",
          image_url: "missing.png",
        },
      },
    });
    expect(pub.imageUrl).toBeNull();
  });
});


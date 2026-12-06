// tests/unit/pwned-password.test.ts
// Unit tests for privacy-preserving HIBP k-anonymity password breach detection and fail-open behavior.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { assertPasswordNotBreached, isPasswordBreached } from "@/server/security/pwned-password";

describe("pwned-password (HIBP k-anonymity)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("sends only the 5-char uppercase SHA-1 prefix and rejects matching non-zero breach counts", async () => {
    // SHA-1("password123") = CBFDAC6008F9CAB4083784CBD1874F76618D2A97
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          [
            "00000000000000000000000000000000000:0",
            "C6008F9CAB4083784CBD1874F76618D2A97:126425",
          ].join("\r\n"),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      assertPasswordNotBreached("password123", { forceInTest: true })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.pwnedpasswords.com/range/CBFDA");
    expect(url).not.toContain("password123");
    expect(url).not.toContain("C6008F9CAB4083784CBD1874F76618D2A97");
    expect((init.headers as Record<string, string>)["Add-Padding"]).toBe("true");
  });

  it("ignores HIBP Add-Padding zero-count entries and allows unbreached passwords", async () => {
    // SHA-1("password123") suffix with count 0 (padded dummy line)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("C6008F9CAB4083784CBD1874F76618D2A97:0\n", { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:42\n", { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await isPasswordBreached("password123")).toBe(false);
    await expect(
      assertPasswordNotBreached("unique-tiffin-passphrase-9912!", { forceInTest: true })
    ).resolves.toBeUndefined();
  });

  it("fails open cleanly without logging passwords on HTTP errors or network timeouts", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockRejectedValueOnce(new Error("AbortError: timeout"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      assertPasswordNotBreached("password123", { forceInTest: true })
    ).resolves.toBeUndefined();
    await expect(
      assertPasswordNotBreached("password123", { forceInTest: true })
    ).resolves.toBeUndefined();

    const logs = stderrSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logs).toContain("hibp_range_http_error");
    expect(logs).toContain("hibp_range_network_error");
    expect(logs).not.toContain("password123");
    expect(logs).not.toContain("CBFDA");
  });
});

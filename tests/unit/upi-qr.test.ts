// tests/unit/upi-qr.test.ts
// Unit tests for NPCI UPI intent URI formatting and pure TypeScript ISO/IEC 18004 QR matrix generator.
import { describe, expect, it } from "vitest";

import { encodeQrMatrix } from "@/lib/upi/qr-matrix";
import { buildUpiPaymentUri, formatUpiAmountFromPaise } from "@/lib/upi/upi-qr";

function assertFinderPattern(modules: readonly (readonly boolean[])[], top: number, left: number) {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      expect(modules[top + r]?.[left + c]).toBe(isOuter || isCenter);
    }
  }
}

describe("UPI Payment URI Builder & QR Matrix Generator", () => {
  it("formats integer paise to exact 2-decimal INR UPI URIs and rejects invalid inputs", () => {
    expect(formatUpiAmountFromPaise(14950)).toBe("149.50");
    expect(formatUpiAmountFromPaise(42000)).toBe("420.00");

    const uri = buildUpiPaymentUri({
      vpa: "kitchen@okaxis",
      payeeName: "Neighbourhood Kitchens",
      amountPaise: 14950,
      orderNumber: "ORD-2026-0091",
    });

    expect(uri).toBe(
      "upi://pay?pa=kitchen%40okaxis&pn=Neighbourhood%20Kitchens&am=149.50&cu=INR&tn=Order%20ORD-2026-0091"
    );

    expect(() => buildUpiPaymentUri({ vpa: "   ", amountPaise: 1000 })).toThrow();
    expect(() => buildUpiPaymentUri({ vpa: "kitchen@okaxis", amountPaise: -1 })).toThrow();
  });

  it("encodes UPI payloads into valid square QR matrices with intact 7x7 finders, timing lines, and format copies", () => {
    const uri = buildUpiPaymentUri({
      vpa: "merchant@okicici",
      payeeName: "Home Kitchen Desk",
      amountPaise: 42000,
      orderNumber: "ORD-2026-0101",
    });

    const matrix = encodeQrMatrix(uri);
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect((matrix.size - 17) % 4).toBe(0);
    expect(matrix.modules).toHaveLength(matrix.size);
    for (const row of matrix.modules) {
      expect(row).toHaveLength(matrix.size);
    }

    // Verify all three 7x7 finder patterns cleanly intact.
    assertFinderPattern(matrix.modules, 0, 0);
    assertFinderPattern(matrix.modules, 0, matrix.size - 7);
    assertFinderPattern(matrix.modules, matrix.size - 7, 0);

    // Verify horizontal & vertical timing patterns and fixed dark module.
    for (let i = 8; i < matrix.size - 8; i += 1) {
      expect(matrix.modules[6]?.[i]).toBe(i % 2 === 0);
      expect(matrix.modules[i]?.[6]).toBe(i % 2 === 0);
    }
    expect(matrix.modules[matrix.size - 8]?.[8]).toBe(true);

    // Verify Format Info Copy 1 matches Copy 2 bit-for-bit across all 15 modules.
    const copy1 = [
      ...[0, 1, 2, 3, 4, 5, 7, 8].map((r) => matrix.modules[r]?.[8]),
      matrix.modules[8]?.[7],
      ...[5, 4, 3, 2, 1, 0].map((c) => matrix.modules[8]?.[c]),
    ];
    const copy2 = [
      ...Array.from({ length: 8 }, (_, idx) => matrix.modules[8]?.[matrix.size - 1 - idx]),
      ...Array.from({ length: 7 }, (_, idx) => matrix.modules[matrix.size - 7 + idx]?.[8]),
    ];
    expect(copy1).toEqual(copy2);
  });

  it("supports longer URIs spanning QR Version 7+ with version blocks without throwing", () => {
    const longUri = buildUpiPaymentUri({
      vpa: "longmerchantidentifier.operations@okhdfcbank",
      payeeName: "Community Verified Home Kitchens Marketplace Escrow",
      amountPaise: 125075,
      orderNumber: "ORD-2026-LONG-REFERENCE-998877",
    });
    expect(new TextEncoder().encode(longUri).length).toBeGreaterThan(125);

    const matrix = encodeQrMatrix(longUri);
    expect(matrix.size).toBeGreaterThanOrEqual(45);
    assertFinderPattern(matrix.modules, 0, 0);
    assertFinderPattern(matrix.modules, 0, matrix.size - 7);
    assertFinderPattern(matrix.modules, matrix.size - 7, 0);
  });
});

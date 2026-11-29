import { describe, expect, it } from "vitest";
import {
  clampTextOffset,
  decodeTextBytes,
  findTextRanges,
  textOffsetProgress,
} from "./nativeTextModel";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("nativeTextModel", () => {
  it("decodes UTF-8 with and without BOM", () => {
    expect(decodeTextBytes(bytes(0xef, 0xbb, 0xbf, 0x48, 0xc3, 0xa9))).toBe("Hé");
    expect(decodeTextBytes(bytes(0x48, 0xc3, 0xa9))).toBe("Hé");
  });

  it("decodes UTF-16 little and big endian BOMs", () => {
    expect(decodeTextBytes(bytes(0xff, 0xfe, 0x48, 0x00, 0xe9, 0x00))).toBe("Hé");
    expect(decodeTextBytes(bytes(0xfe, 0xff, 0x00, 0x48, 0x00, 0xe9))).toBe("Hé");
  });

  it("falls back to GB18030 for Chinese text without a BOM", () => {
    const gbk = Uint8Array.from(Buffer.from("b5dad2bbd5c220c4e3bac3a3accac0bde7a1a30acbfdcbb5a3baa1b0b6c1cae9a1a3a1b1", "hex"));
    expect(decodeTextBytes(gbk)).toBe("第一章 你好，世界。\n她说：“读书。”");
  });

  it("keeps rejecting Latin-1 text instead of reading it as Chinese", () => {
    const latin1 = Uint8Array.from(Buffer.from("636166e920652061e7e36f", "hex"));
    expect(() => decodeTextBytes(latin1)).toThrow(/encoding/i);
  });

  it("rejects malformed encodings instead of silently replacing characters", () => {
    expect(() => decodeTextBytes(bytes(0xc3, 0x28))).toThrow(/encoding/i);
    expect(() => decodeTextBytes(bytes(0xff, 0xfe, 0x41))).toThrow(/encoding/i);
  });

  it("maps normalized search ranges back to UTF-16 source offsets", () => {
    const source = "🙂 Café\n  café e\u0301";
    const ranges = findTextRanges(source, "cafe");
    expect(ranges).toEqual([
      { start: 3, end: 7 },
      { start: 10, end: 14 },
    ]);
    expect(findTextRanges(source, "é")).toEqual([
      { start: 6, end: 7 },
      { start: 13, end: 14 },
      { start: 15, end: 17 },
    ]);
  });

  it("collapses repeated whitespace while preserving the complete original match range", () => {
    const source = "alpha\n   beta\tgamma";
    expect(findTextRanges(source, "alpha beta gamma")).toEqual([
      { start: 0, end: source.length },
    ]);
  });

  it("finds overlapping repeated matches and clamps logical offsets", () => {
    expect(findTextRanges("aaaa", "aa")).toEqual([
      { start: 0, end: 2 },
      { start: 1, end: 3 },
      { start: 2, end: 4 },
    ]);
    expect(clampTextOffset(-2, 10)).toBe(0);
    expect(clampTextOffset(40, 10)).toBe(10);
    expect(textOffsetProgress(25, 100)).toBe(0.25);
    expect(textOffsetProgress(0, 0)).toBe(0);
  });
});

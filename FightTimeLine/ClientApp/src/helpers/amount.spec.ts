import { formatAmount, parseAmount } from "./amount";

describe("parseAmount", () => {
  it.each([
    ["120000", 120000],
    ["120,000", 120000],
    ["120.000", 120000],
    ["120 000", 120000],
    ["120 000", 120000],
    ["1,234,567", 1234567],
    ["300k", 300000],
    ["300K", 300000],
    ["1.5k", 1500],
    ["1,5k", 1500],
    ["2m", 2000000],
    ["0", 0],
    ["  42  ", 42],
  ])("reads %j as %d", (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each([[""], ["   "], [null], [undefined]])("reads %j as not set", (text) => {
    expect(parseAmount(text)).toBeNull();
  });

  it.each([["abc"], ["1.5"], ["12,34"], ["1,2345"], ["-5"], ["5kk"], ["k"]])("does not read %j", (text) => {
    expect(parseAmount(text)).toBeNaN();
  });
});

describe("formatAmount", () => {
  it("writes the number as the language does", () => {
    expect(formatAmount(120000, "en")).toBe("120,000");
    expect(formatAmount(120000, "de")).toBe("120.000");
  });

  it("writes nothing for no number", () => {
    expect(formatAmount(null, "en")).toBe("");
    expect(formatAmount(NaN, "en")).toBe("");
  });

  it("is read back as the same number in every language", () => {
    for (const locale of ["en", "de", "fr", "ja", "zh-CN"]) {
      expect(parseAmount(formatAmount(1234567, locale))).toBe(1234567);
    }
  });
});

import { describe, it, expect } from "vitest";
import { isImeEnter } from "./ime";

describe("isImeEnter", () => {
  it("输入法正在拼字时的回车（Chrome：isComposing）", () => {
    expect(isImeEnter({ key: "Enter", isComposing: true, keyCode: 229 })).toBe(true);
  });
  it("Safari：compositionend 先到，isComposing 已经 false，只剩 keyCode 229", () => {
    expect(isImeEnter({ key: "Enter", isComposing: false, keyCode: 229 })).toBe(true);
  });
  it("普通回车不算", () => {
    expect(isImeEnter({ key: "Enter", isComposing: false, keyCode: 13 })).toBe(false);
  });
  it("别的键不算", () => {
    expect(isImeEnter({ key: "a", isComposing: true, keyCode: 229 })).toBe(false);
  });
});

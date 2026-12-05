import { describe, expect, it } from "vitest";
import { settleDrawer } from "./edgeDrawer";

describe("settleDrawer", () => {
  it("慢慢拖：过一半开、不到一半收", () => {
    expect(settleDrawer(160, 300, 0)).toBe(true);
    expect(settleDrawer(140, 300, 0)).toBe(false);
  });
  it("甩得快按方向，不管拖了多少", () => {
    expect(settleDrawer(40, 300, 0.8)).toBe(true);
    expect(settleDrawer(260, 300, -0.8)).toBe(false);
  });
});

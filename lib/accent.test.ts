import { describe, expect, it } from "vitest";
import { ACCENTS, accentCss, accentIndexFor, accentScript } from "./theme";

describe("每天换的强调色", () => {
  it("相邻两天不一样，轮完一圈回到原来那套", () => {
    const a = accentIndexFor(2026, 12, 5);
    expect(accentIndexFor(2026, 12, 6)).not.toBe(a);
    expect(accentIndexFor(2026, 12, 4)).not.toBe(a);
    const later = new Date(Date.UTC(2026, 11, 5 + ACCENTS.length));
    expect(accentIndexFor(later.getUTCFullYear(), later.getUTCMonth() + 1, later.getUTCDate())).toBe(a);
  });

  it("<head> 里那段脚本算出来的跟 accentIndexFor 一样", () => {
    const attrs: Record<string, string> = {};
    const fakeDoc = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
    new Function("document", accentScript())(fakeDoc);
    const t = new Date();
    expect(attrs["data-accent"]).toBe(String(accentIndexFor(t.getFullYear(), t.getMonth() + 1, t.getDate())));
  });

  it("每套都有亮色、跟系统暗色、手动暗色三条", () => {
    const css = accentCss();
    ACCENTS.forEach((a, i) => {
      expect(css).toContain(`:root[data-accent="${i}"]{--day-pick:${a.pick[0]}`);
      expect(css).toContain(`:root[data-accent="${i}"][data-theme="dark"]{--day-pick:${a.pick[1]}`);
    });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCENTS, accentCss, accentIndexFor, accentScript } from "./theme";

function runScript(): string {
  const attrs: Record<string, string> = {};
  const fakeDoc = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
  new Function("document", accentScript())(fakeDoc);
  return attrs["data-accent"];
}

describe("每天随机换的强调色", () => {
  afterEach(() => vi.useRealTimers());

  it("两年里相邻两天都不一样，每一套都轮得到", () => {
    const seen = new Set<number>();
    let prev = -1;
    for (let i = 0; i < 730; i++) {
      const t = new Date(Date.UTC(2026, 0, 1 + i));
      const a = accentIndexFor(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
      expect(a).not.toBe(prev);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(ACCENTS.length);
      seen.add(a);
      prev = a;
    }
    expect(seen.size).toBe(ACCENTS.length);
  });

  it("不是按顺序轮的（看着随机）", () => {
    const seq = Array.from({ length: 20 }, (_, i) => accentIndexFor(2026, 12, 1 + i));
    const steps = new Set(seq.slice(1).map((v, i) => (v - seq[i] + ACCENTS.length) % ACCENTS.length));
    expect(steps.size).toBeGreaterThan(3);
  });

  it("<head> 里那段脚本跟 accentIndexFor 逐天一样（三年）", () => {
    vi.useFakeTimers();
    for (let i = 0; i < 1100; i += 1) {
      const t = new Date(2025, 9, 1 + i, 12);
      vi.setSystemTime(t);
      expect(runScript()).toBe(String(accentIndexFor(t.getFullYear(), t.getMonth() + 1, t.getDate())));
    }
  });

  it("每套都有亮色、跟系统暗色、手动暗色三条", () => {
    const css = accentCss();
    ACCENTS.forEach((a, i) => {
      expect(css).toContain(`:root[data-accent="${i}"]{--day-pick:${a.pick[0]}`);
      expect(css).toContain(`:root[data-accent="${i}"][data-theme="dark"]{--day-pick:${a.pick[1]}`);
    });
  });
});

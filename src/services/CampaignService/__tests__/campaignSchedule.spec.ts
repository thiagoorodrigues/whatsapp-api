import { sendTimes, sendTimesCapped } from "../campaignSchedule";

const start = new Date("2026-10-08T12:00:00Z");
const gaps = (times: Date[]) => times.map((t, i) => (t.getTime() - (i ? times[i - 1] : start).getTime()) / 1000);
const DAY_MS = 86400000;

describe("sendTimes", () => {
  it("uses the longer interval after the given number of messages", () => {
    const times = sendTimes(start, 5, { messageInterval: 20, longerIntervalAfter: 3, greaterInterval: 60 });
    expect(gaps(times)).toEqual([20, 20, 20, 60, 60]);
  });

  it("never uses the longer interval when it is disabled (0)", () => {
    const times = sendTimes(start, 4, { messageInterval: 5, longerIntervalAfter: 0, greaterInterval: 600 });
    expect(gaps(times)).toEqual([5, 5, 5, 5]);
  });

  it("treats missing or invalid values as no interval", () => {
    const times = sendTimes(start, 2, { messageInterval: undefined as any, longerIntervalAfter: "x" as any, greaterInterval: -1 });
    expect(gaps(times)).toEqual([0, 0]);
  });
});

describe("sendTimesCapped", () => {
  it("spaces all messages by intervalSeconds when there is no daily cap", () => {
    const times = sendTimesCapped(start, 4, { intervalSeconds: 30, dailyLimit: 0 });
    expect(gaps(times)).toEqual([30, 30, 30, 30]);
    // First message one interval after start (same offset as sendTimes).
    expect(times[0].getTime()).toBe(start.getTime() + 30 * 1000);
  });

  it("caps at dailyLimit per window and carries the overflow to the next day", () => {
    const dailyLimit = 200;
    const intervalSeconds = 120;
    const times = sendTimesCapped(start, 201, { intervalSeconds, dailyLimit });

    // The 200 of the first window are spaced by 120s.
    expect(gaps(times.slice(0, dailyLimit))).toEqual(Array(dailyLimit).fill(intervalSeconds));
    // Last of the first window: 200 * 120s after start.
    expect(times[199].getTime()).toBe(start.getTime() + dailyLimit * intervalSeconds * 1000);
    // The 201st opens the second window: ~24h + one interval after start.
    expect(times[200].getTime()).toBe(start.getTime() + DAY_MS + intervalSeconds * 1000);
  });

  it("distributes across windows with a small daily cap (carry)", () => {
    const intervalSeconds = 60;
    const times = sendTimesCapped(start, 5, { intervalSeconds, dailyLimit: 2 });
    const at = (ms: number) => new Date(start.getTime() + ms).getTime();
    // [0,1] day0, [2,3] day1, [4] day2.
    expect(times[0].getTime()).toBe(at(1 * intervalSeconds * 1000));
    expect(times[1].getTime()).toBe(at(2 * intervalSeconds * 1000));
    expect(times[2].getTime()).toBe(at(DAY_MS + 1 * intervalSeconds * 1000));
    expect(times[3].getTime()).toBe(at(DAY_MS + 2 * intervalSeconds * 1000));
    expect(times[4].getTime()).toBe(at(2 * DAY_MS + 1 * intervalSeconds * 1000));
  });

  it("treats an invalid/zero intervalSeconds as 0, like seconds()", () => {
    const times = sendTimesCapped(start, 3, { intervalSeconds: 0, dailyLimit: 2 });
    // interval 0 => every message of a window lands on the window start.
    expect(times[0].getTime()).toBe(start.getTime());
    expect(times[1].getTime()).toBe(start.getTime());
    expect(times[2].getTime()).toBe(start.getTime() + DAY_MS);

    const invalid = sendTimesCapped(start, 2, { intervalSeconds: "x" as any, dailyLimit: 0 });
    expect(gaps(invalid)).toEqual([0, 0]);
  });
});

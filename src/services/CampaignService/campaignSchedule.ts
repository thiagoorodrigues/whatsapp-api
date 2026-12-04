// Campaign settings: intervals in seconds, `longerIntervalAfter` in number of
// messages (0 = never). The first `longerIntervalAfter` messages are spaced
// by `messageInterval`; from then on, by `greaterInterval`.
export interface CampaignIntervals {
  messageInterval: number;
  longerIntervalAfter: number;
  greaterInterval: number;
}

const seconds = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** When each of the `count` messages goes out, starting at `start`. */
export const sendTimes = (start: Date, count: number, intervals: CampaignIntervals): Date[] => {
  const messageInterval = seconds(intervals.messageInterval);
  const greaterInterval = seconds(intervals.greaterInterval);
  const after = Math.floor(seconds(intervals.longerIntervalAfter));

  const times: Date[] = [];
  let at = new Date(start).getTime();
  for (let i = 0; i < count; i += 1) {
    const longer = after > 0 && i >= after;
    at += (longer ? greaterInterval : messageInterval) * 1000;
    times.push(new Date(at));
  }
  return times;
};

const DAY_MS = 86400000;

// Per-connection schedule (B3): all `count` messages spaced by `intervalSeconds`,
// capped at `dailyLimit` per rolling window of `windowMs` (24h from `start`).
// The overflow of each window starts again at the beginning of the next one
// (carry). With `dailyLimit` <= 0 there is no cap: a flat spacing.
//
// Offset matches `sendTimes`: the first message (i=0) goes out one interval
// after `start`, never at `start` itself.
export const sendTimesCapped = (
  start: Date,
  count: number,
  opts: { intervalSeconds: number; dailyLimit: number; windowMs?: number }
): Date[] => {
  const intervalMs = seconds(opts.intervalSeconds) * 1000;
  const dailyLimit = Math.floor(seconds(opts.dailyLimit));
  const windowMs = seconds(opts.windowMs) > 0 ? Number(opts.windowMs) : DAY_MS;

  const base = new Date(start).getTime();
  const times: Date[] = [];
  for (let i = 0; i < count; i += 1) {
    if (dailyLimit <= 0) {
      // No cap: flat spacing.
      times.push(new Date(base + (i + 1) * intervalMs));
    } else {
      const k = Math.floor(i / dailyLimit); // which rolling window
      const pos = i % dailyLimit; // position inside the window
      times.push(new Date(base + k * windowMs + (pos + 1) * intervalMs));
    }
  }
  return times;
};

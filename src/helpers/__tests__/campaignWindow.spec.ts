import { campaignWindow } from "../campaignWindow";

describe("campaignWindow", () => {
  const now = new Date("2026-10-12T04:13:00.050Z");

  afterEach(() => {
    delete process.env.CAMPAIGN_MAX_LAG_HOURS;
  });

  it("takes a campaign whose time passed a moment ago (scheduled for the current minute)", () => {
    const { from, to } = campaignWindow(now);
    const scheduledAt = new Date("2026-10-12T04:13:00.000Z");
    expect(scheduledAt >= from && scheduledAt <= to).toBe(true);
  });

  it("takes a campaign scheduled 30 minutes ahead", () => {
    const { from, to } = campaignWindow(now);
    const scheduledAt = new Date("2026-10-12T04:43:00.050Z");
    expect(scheduledAt >= from && scheduledAt <= to).toBe(true);
  });

  it("still looks exactly one hour ahead (look-ahead preserved)", () => {
    const { to } = campaignWindow(now);
    expect(to.toISOString()).toBe("2026-10-12T05:13:00.050Z");
    const scheduledAt = new Date("2026-10-12T05:13:00.050Z");
    expect(scheduledAt <= to).toBe(true);
  });

  it("takes a campaign that came due 3 hours ago (within the 24h cap)", () => {
    const { from } = campaignWindow(now);
    const scheduledAt = new Date("2026-10-12T01:13:00.050Z");
    expect(scheduledAt >= from).toBe(true);
  });

  it("takes a campaign that came due 23h59 ago (just within the cap)", () => {
    const { from } = campaignWindow(now);
    const scheduledAt = new Date(now.getTime() - (23 * 60 + 59) * 60 * 1000);
    expect(scheduledAt >= from).toBe(true);
  });

  it("leaves out a campaign that came due 24h01 ago (beyond the cap)", () => {
    const { from } = campaignWindow(now);
    const scheduledAt = new Date(now.getTime() - (24 * 60 + 1) * 60 * 1000);
    expect(scheduledAt < from).toBe(true);
  });

  it("defaults the lower bound to 24 hours back", () => {
    const { from } = campaignWindow(now);
    expect(from.toISOString()).toBe("2026-10-11T04:13:00.050Z");
  });

  it("honours CAMPAIGN_MAX_LAG_HOURS set at runtime", () => {
    process.env.CAMPAIGN_MAX_LAG_HOURS = "48";
    const { from } = campaignWindow(now);
    expect(from.toISOString()).toBe("2026-10-10T04:13:00.050Z");
  });
});

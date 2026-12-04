const HOUR = 60 * 60 * 1000;

/**
 * Scheduled times a "PROGRAMADA" campaign may have to be started now. The
 * check runs every 20 s, so a campaign set for the current minute is already
 * in the past when it is first seen; one whose time fell while the api was
 * down is too.
 *
 * The lower bound reaches back `CAMPAIGN_MAX_LAG_HOURS` (default 24 h), so a
 * campaign that came due while the api was down still fires on catch-up, up to
 * that lag cap. Older ones stay put (they keep status PROGRAMADA for a manual
 * reschedule). The env is read inside the function on purpose, so a value set
 * at runtime (e.g. in tests) takes effect. The upper bound keeps the one-hour
 * look-ahead unchanged.
 */
export const campaignWindow = (now: Date = new Date()): { from: Date; to: Date } => {
  const maxLagHours = Number(process.env.CAMPAIGN_MAX_LAG_HOURS || 24);
  const maxLag = maxLagHours * HOUR;
  return {
    from: new Date(now.getTime() - maxLag),
    to: new Date(now.getTime() + HOUR)
  };
};

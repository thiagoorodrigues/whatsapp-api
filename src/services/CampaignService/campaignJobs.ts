// Timing rules for the campaign queue jobs, kept apart from queues.ts so
// they can be tested without Redis.

const MINUTE = 60 * 1000;

/**
 * Time limits per job. The campaign queue runs few jobs at once, shared by
 * every kind of job: one that never finishes holds a slot forever, and a few
 * of them stop every campaign. Dispatch waits on the gateway (up to 130 s),
 * so its limit stays well above that.
 */
export const JOB_TIMEOUT = {
  VerifyCampaigns: 1 * MINUTE,
  ProcessCampaign: 5 * MINUTE,
  PrepareContact: 2 * MINUTE,
  DispatchCampaign: 5 * MINUTE
};

/** A timed-out dispatch is tried again; the handler skips delivered ones. */
export const DISPATCH_ATTEMPTS = 3;
export const DISPATCH_BACKOFF = MINUTE;

/** While the connection is down, a dispatch is put back this often... */
export const NOT_READY_RETRY_DELAY = MINUTE;
/** ...up to this many times (about two hours) before giving up. */
export const NOT_READY_MAX_RETRIES = 120;

/**
 * The campaign starts at its scheduled time, or now when that time has
 * passed (a restart, or the api coming back late): otherwise every message
 * would be due at once and go out with no interval.
 */
export const campaignStart = (scheduledAt: Date | string, now: number = Date.now()): Date =>
  new Date(Math.max(new Date(scheduledAt).getTime(), now));

/**
 * Delay for the dispatch job, measured when it is queued. `sendAt` is the
 * absolute time chosen when the campaign was processed, so a slow prepare
 * step no longer pushes the message later. `delay` is the old relative
 * value, still carried by jobs queued before this change.
 */
export const dispatchDelay = (
  data: { sendAt?: number; delay?: number },
  now: number = Date.now()
): number => {
  if (typeof data.sendAt === "number" && Number.isFinite(data.sendAt)) {
    return Math.max(0, data.sendAt - now);
  }
  return Math.max(0, Number(data.delay) || 0);
};

/** Delay before trying again with the connection down, or null to give up. */
export const notReadyRetry = (retries: number | undefined): number | null =>
  (retries || 0) < NOT_READY_MAX_RETRIES ? NOT_READY_RETRY_DELAY : null;

/** Reasons recorded in CampaignShipping.failReason, kept in one place. */
export const SHIPPING_FAIL = {
  connectionDown: (whatsappId: number) =>
    `Conexão ${whatsappId} fora há muito tempo; envio desistido.`
};

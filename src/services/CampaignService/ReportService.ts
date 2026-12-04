import { Op, fn, col } from "sequelize";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import AppError from "../../errors/AppError";

interface Request {
  id: string | number;
  companyId: number;
}

// Pure, side-effect-free so it can be unit-tested without a database.
export const computeRates = (counts: {
  total: number;
  delivered: number;
  confirmed: number;
}) => ({
  deliveryRate: counts.total > 0 ? counts.delivered / counts.total : 0,
  responseRate: counts.delivered > 0 ? counts.confirmed / counts.delivered : 0
});

const ReportService = async ({ id, companyId }: Request) => {
  // Scope by companyId: 404 for both non-existent and other-company
  // campaigns, so the endpoint never leaks another company's data nor
  // allows enumeration of valid ids.
  const campaign = await Campaign.findOne({ where: { id, companyId } });

  if (!campaign) {
    throw new AppError("ERR_NO_CAMPAIGN_FOUND", 404);
  }

  // Aggregate in the database (COUNT/GROUP BY) rather than loading rows.
  const statusRows = (await CampaignShipping.findAll({
    where: { campaignId: id },
    attributes: ["status", [fn("COUNT", col("id")), "count"]],
    group: ["status"],
    raw: true
  })) as unknown as Array<{ status: string | null; count: number }>;

  let delivered = 0;
  let dropped = 0;
  let failed = 0;
  let pending = 0;
  let total = 0;

  statusRows.forEach(row => {
    const count = Number(row.count) || 0;
    // total is the real sum of every bucket, including rows whose status is
    // null/unknown (pre-B7 rows that escaped the backfill).
    total += count;

    switch (row.status) {
      case "delivered":
        delivered += count;
        break;
      case "dropped":
        dropped += count;
        break;
      case "failed":
        failed += count;
        break;
      default:
        // "pending" plus any null/unknown status counts as pending.
        pending += count;
        break;
    }
  });

  const confirmed = await CampaignShipping.count({
    where: { campaignId: id, confirmedAt: { [Op.ne]: null } }
  });

  const confirmationRequested = await CampaignShipping.count({
    where: { campaignId: id, confirmationRequestedAt: { [Op.ne]: null } }
  });

  // delivered is derived from the `status` column (B7 contract), not deliveredAt.
  const rates = computeRates({ total, delivered, confirmed });

  return {
    campaign: {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      confirmation: campaign.confirmation,
      scheduledAt: campaign.scheduledAt,
      completedAt: campaign.completedAt
    },
    counts: {
      total,
      delivered,
      pending,
      dropped,
      failed,
      confirmationRequested,
      confirmed,
      // Opt-out tracking arrives with B2; fixed at 0 until then.
      optedOut: 0
    },
    rates
  };
};

export default ReportService;

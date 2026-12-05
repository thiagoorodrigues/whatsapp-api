import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Tag from "../../models/Tag";

interface AudienceRules {
  antiFloodDays?: number | null;
  excludeTagIds?: number[] | null;
  companyId: number;
}

const isInteger = (value: unknown): boolean =>
  typeof value === "number" && Number.isInteger(value);

// Validates the audience-segmentation fields (B1 PR1) for create/update:
// - antiFloodDays: integer >= 0, or null.
// - excludeTagIds: array of integers; every tag must belong to the same
//   company. A missing/foreign tag throws ERR_CAMPAIGN_INVALID_TAG.
export const validateAudienceRules = async (
  data: AudienceRules
): Promise<void> => {
  const { antiFloodDays, excludeTagIds, companyId } = data;

  if (antiFloodDays !== undefined && antiFloodDays !== null) {
    if (!isInteger(antiFloodDays) || antiFloodDays < 0) {
      throw new AppError("ERR_CAMPAIGN_INVALID_ANTIFLOOD", 400);
    }
  }

  if (excludeTagIds !== undefined && excludeTagIds !== null) {
    if (!Array.isArray(excludeTagIds)) {
      throw new AppError("ERR_CAMPAIGN_INVALID_TAG", 400);
    }
    if (!excludeTagIds.every(isInteger)) {
      throw new AppError("ERR_CAMPAIGN_INVALID_TAG", 400);
    }
    if (excludeTagIds.length > 0) {
      const tags = await Tag.findAll({
        where: { id: { [Op.in]: excludeTagIds }, companyId }
      });
      const found = new Set(tags.map(t => t.id));
      const allExist = excludeTagIds.every(id => found.has(id));
      if (!allExist) {
        throw new AppError("ERR_CAMPAIGN_INVALID_TAG", 400);
      }
    }
  }
};

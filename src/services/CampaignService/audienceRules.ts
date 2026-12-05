// Pure audience-segmentation rules for campaigns. No Sequelize/Redis here, so
// the exclusion logic (anti-flood + exclude-by-tag) can be unit-tested on
// plain data. getCampaign builds the number sets from the database and hands
// them to these functions.

/**
 * Union of every number to exclude from a campaign: the anti-flood set (numbers
 * that already received another campaign of the company inside the window) plus
 * the tag-exclusion set. Dedup is free with a Set, so a number present in both
 * sets is counted once.
 */
export const mergeExcludedNumbers = (
  ...sets: Iterable<string>[]
): Set<string> => {
  const excluded = new Set<string>();
  for (const set of sets) {
    for (const number of set) {
      excluded.add(number);
    }
  }
  return excluded;
};

/**
 * Keeps only the numbers not in `excluded`. With an empty exclusion set the
 * whole list passes through unchanged.
 */
export const filterEligibleNumbers = (
  allNumbers: string[],
  excluded: Set<string>
): string[] => allNumbers.filter(number => !excluded.has(number));

/**
 * The exclusion set is constant for a campaign run, so getCampaign computes it
 * once and caches it in Redis (a plain string). These two keep the on-the-wire
 * shape (a JSON array) in one place, so the write and the read can never drift.
 */
export const serializeExcludedNumbers = (excluded: Set<string>): string =>
  JSON.stringify([...excluded]);

export const deserializeExcludedNumbers = (raw: string): Set<string> =>
  new Set<string>(JSON.parse(raw) as string[]);

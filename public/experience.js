export const MAX_EXPERIENCE_YEARS = 80;

/** @param {unknown} value */
export function isExperienceYears(value) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= 0 && value <= MAX_EXPERIENCE_YEARS
    && Math.round(value * 10) / 10 === value;
}

/**
 * @param {unknown} actual
 * @param {unknown} minimum
 * @returns {number | null}
 */
export function experienceMatch(actual, minimum) {
  if (!isExperienceYears(actual) || !isExperienceYears(minimum)) return null;
  const actualTenths = Math.round(Number(actual) * 10);
  const minimumTenths = Math.round(Number(minimum) * 10);
  return actualTenths >= minimumTenths ? 100 : Math.floor(actualTenths * 100 / minimumTenths);
}

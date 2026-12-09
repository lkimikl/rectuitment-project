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

/** @param {string} skill */
export function skillKey(skill) {
  const key = skill.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return key === 'golang' ? 'go' : key;
}

/**
 * @param {unknown} actual
 * @param {unknown} minimum
 * @param {unknown} candidateSkills
 * @param {unknown} requiredSkills
 */
export function candidateMatch(actual, minimum, candidateSkills, requiredSkills) {
  const candidate = new Set((Array.isArray(candidateSkills) ? candidateSkills : [])
    .filter(skill => typeof skill === 'string').map(skillKey));
  const required = new Map((Array.isArray(requiredSkills) ? requiredSkills : [])
    .filter(skill => typeof skill === 'string' && skill.trim())
    .map(skill => [skillKey(skill), skill]));
  const missingSkills = [...required].filter(([key]) => !candidate.has(key)).map(([, skill]) => skill);
  const matchedSkills = required.size - missingSkills.length;
  const experiencePercent = experienceMatch(actual, minimum);
  const fitPercent = required.size && experiencePercent !== null
    ? Math.floor(experiencePercent * matchedSkills / required.size) : null;
  return { fitPercent, experiencePercent, matchedSkills, missingSkills, totalSkills: required.size };
}

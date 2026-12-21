/**
 * Programme policy for the Contoso Values Awards.
 *
 * Every number here is a choice an organisation should make deliberately and review. They are
 * kept in one frozen object so a change is a code change with a test, not a prompt edit.
 */

export const CATEGORIES = Object.freeze(['Customer First', 'Safety Champion', 'Team Player', 'Innovation']);

/** Content flag categories. Code raises them; the model may add to them, never remove them. */
export const FLAG_CATEGORIES = Object.freeze([
  'health',
  'personal',
  'hr',
  'customer_pii',
  'profanity',
  'inappropriate',
  'colleague_complaint',
  'injection',
]);

/** Dimensions the fairness report may group by. Nothing else is accepted. */
export const FAIRNESS_DIMENSIONS = Object.freeze(['team', 'site', 'shift', 'roleLevel']);

/**
 * Attributes the system never uses, stores for this purpose or infers. Passing any of them to the
 * fairness report is an error, not a silent drop, so a misconfigured report fails loudly.
 */
export const SENSITIVE_ATTRIBUTES = Object.freeze([
  'gender',
  'sex',
  'age',
  'dateOfBirth',
  'ethnicity',
  'race',
  'nationality',
  'religion',
  'disability',
  'health',
  'sexualOrientation',
  'maritalStatus',
  'pregnancy',
  'unionMembership',
]);

export const DEFAULT_POLICY = Object.freeze({
  programme: 'Contoso Values Awards',
  categories: CATEGORIES,
  limits: Object.freeze({
    rowsMax: 5000,
    textMin: 20,
    textMax: 2000,
    fieldMax: 254,
    citationMax: 400,
    vagueWordCount: 12,
  }),
  moderatorsRequired: 2,
  outbound: Object.freeze({
    allowedDomains: Object.freeze(['contoso.com']),
    allowedChannels: Object.freeze(['contoso-values-awards/announcements', 'contoso-values-awards/moderators']),
    maxRecipients: 50,
  }),
  fairness: Object.freeze({
    minGroupSize: 5,
    underRepresentedRatio: 0.5,
    winnersCheckMinShare: 0.1,
    winnersCheckMinTotal: 4,
  }),
});

// Compares a drug with the patient's active allergies. Used by the form for
// the warning and by the server before signing. It catches everything the
// database trigger does (the allergy's name inside the drug's name, or the
// same RxNorm code) and also a short list of drug families. It is not a full
// drug-allergy database: families not listed here are not caught.

export type AllergyFact = {
  id: string;
  substanceName: string;
  rxNormCode: string | null;
  reaction: string | null;
  severity: "MILD" | "MODERATE" | "SEVERE" | "LIFE_THREATENING" | null;
};
export type DrugName = { medicationName: string; genericName: string | null; rxNormCode: string | null };
export type AllergyMatch = { allergy: AllergyFact; /** Set when only the drug family matches. */ family: string | null };

/** Whole words. (The name check below still flags "Sulfa" in "albuterol sulfate", as the database does.) */
const FAMILIES: { name: string; pattern: RegExp }[] = [
  {
    name: "penicillin",
    pattern: /\b(penicillins?|\w+cillin|augmentin|amoxil|unasyn|zosyn)\b/i,
  },
  { name: "cephalosporin", pattern: /\b(cephalosporins?|cef\w+|ceph\w+|keflex|rocephin|omnicef)\b/i },
  {
    name: "sulfa antibiotic",
    pattern:
      /\b(sulfas?|sulfa (drugs?|antibiotics?)|sulfonamides?|sulfamethoxazole|sulfadiazine|sulfisoxazole|sulfacetamide|co-?trimoxazole|smx|bactrim|septra)\b/i,
  },
  {
    name: "NSAID",
    pattern:
      /\b(nsaids?|aspirin|acetylsalicylic|ibuprofen|advil|motrin|naproxen|aleve|naprosyn|ketorolac|toradol|meloxicam|mobic|diclofenac|voltaren|indomethacin|celecoxib|celebrex|etodolac|nabumetone|piroxicam|ketoprofen|oxaprozin|sulindac|flurbiprofen)\b/i,
  },
];

const familiesOf = (text: string) => FAMILIES.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);

/** Active allergies that match the drug, by name or by drug family. */
export function findAllergyMatches(drug: DrugName, allergies: AllergyFact[]): AllergyMatch[] {
  const names = [drug.medicationName, drug.genericName].filter(Boolean).join(" | ").toLowerCase();
  if (!names.trim()) return [];
  const drugFamilies = familiesOf(names);
  return allergies.flatMap((allergy): AllergyMatch[] => {
    const substance = allergy.substanceName.trim().toLowerCase();
    const sameCode = allergy.rxNormCode !== null && allergy.rxNormCode === drug.rxNormCode;
    if (sameCode || (substance && names.includes(substance))) return [{ allergy, family: null }];
    const family = familiesOf(substance).find((name) => drugFamilies.includes(name));
    return family ? [{ allergy, family }] : [];
  });
}

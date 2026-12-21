// Demo data for local development. Run with: npx prisma db seed
//
// Safe to run repeatedly: missing rows are created and nothing is deleted.
// Existing rows are left as they are, with two exceptions: permission labels are
// kept in sync with this file, and Dr. Patel's original single-location hours,
// if never changed, are retired in favor of the two-location ones. Everything runs in one transaction, so a failed run
// leaves nothing behind. All people and identifiers are fictional.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import type { Prisma } from "../app/generated/prisma/client";
import { localDateTimeIn, zonedTimeToUtc } from "../src/lib/clinical-input";
import { FEE_SCHEDULE, PERMISSIONS, PLATFORM_NAME, PLATFORM_ROLE, PLATFORM_ROLES, ROLES, STARTER_ROOMS } from "../src/lib/clinic-defaults";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const ORGANIZATION = {
  name: "Demo Clinic LLC",
  // Standard documentation example NPI (valid check digit), not a real clinic.
  npi: "1234567893",
  taxId: "12-3456789",
  timezone: "America/Chicago",
};

const LOCATION = {
  name: "Main Clinic - McKinney",
  type: "PHYSICAL",
  addressLine1: "2100 W Virginia Pkwy, Suite 200",
  city: "McKinney",
  state: "TX",
  postalCode: "75070",
  phone: "(972) 555-0100",
} as const;

const TELEHEALTH_LOCATION = {
  name: "North Plano Telehealth",
  type: "TELEHEALTH",
  city: "Plano",
  state: "TX",
  phone: "(972) 555-0110",
} as const;

// Operating hours for both locations: open Monday (1) to Friday (5).
const LOCATION_HOURS = Array.from({ length: 7 }, (_, dayOfWeek) =>
  dayOfWeek >= 1 && dayOfWeek <= 5
    ? { dayOfWeek, isClosed: false, openTimeLocal: "08:00", closeTimeLocal: "18:00" }
    : { dayOfWeek, isClosed: true, openTimeLocal: null, closeTimeLocal: null },
);

// One user per standard role. The roles themselves are in clinic-defaults.ts.
const ROLE_USERS: Record<(typeof ROLES)[number]["name"], { firstName: string; lastName: string; email: string }> = {
  "Clinic Admin": { firstName: "Maria", lastName: "Gonzalez", email: "maria.gonzalez@democlinic.local" },
  Provider: { firstName: "James", lastName: "Patel", email: "james.patel@democlinic.local" },
  Nurse: { firstName: "Carlos", lastName: "Rivera, RN", email: "nurse@democlinic.local" },
  Receptionist: { firstName: "Emily", lastName: "Carter", email: "emily.carter@democlinic.local" },
  Biller: { firstName: "David", lastName: "Nguyen", email: "david.nguyen@democlinic.local" },
};

const PLATFORM_ADMIN = { firstName: "Platform", lastName: "Admin", email: "platform.admin@nextgenpms.local" };

// A second user with the Provider role. ROLE_USERS has one user per role, and the
// sample clinical data belongs to that one.
const SECOND_PROVIDER = { firstName: "Sarah", lastName: "Chen", email: "sarah.chen@democlinic.local" };

// Test patients. Names, member IDs, phone numbers (555-01xx) and NCPDP IDs are
// fictional. Payer names and EDI payer IDs are real so claims work can use
// them later; the Medicare MBI is the example published by CMS.
// ssnLast4Encrypted is left empty until the encryption helper exists.
type SeedPatient = Omit<Prisma.PatientUncheckedCreateInput, "organizationId" | "mrn" | "primaryProviderId"> & {
  dateOfBirth: Date;
  primaryProviderRole?: string;
  insurances: Prisma.PatientInsuranceUncheckedCreateWithoutPatientInput[];
};

const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const PATIENTS: SeedPatient[] = [
  {
    firstName: "Robert",
    middleName: "Allen",
    lastName: "Thompson",
    preferredName: "Bob",
    dateOfBirth: date("1958-03-14"),
    administrativeSex: "MALE",
    preferredLanguage: "en",
    email: "bob.thompson@example.com",
    phoneMobile: "(972) 555-0141",
    phoneHome: "(972) 555-0142",
    preferredContactMethod: "PHONE",
    addressLine1: "4817 Stonebridge Dr",
    city: "McKinney",
    state: "TX",
    postalCode: "75070",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "CVS Pharmacy - Eldorado Pkwy",
    preferredPharmacyNcpdpId: "4598213",
    preferredPharmacyPhone: "(972) 555-0177",
    preferredPharmacyAddress: "3001 W Eldorado Pkwy, McKinney, TX 75070",
    emergencyContactName: "Linda Thompson",
    emergencyContactRelationship: "Spouse",
    emergencyContactPhone: "(972) 555-0143",
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "MEDICARE",
        payerName: "Novitas Solutions - Medicare Part B (JH, Texas)",
        payerId: "04412",
        planName: "Original Medicare Part B",
        memberId: "1EG4TE5MK72",
        relationshipToPatient: "SELF",
        effectiveDate: date("2023-03-01"),
      },
      {
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "AARP Medicare Supplement (UnitedHealthcare)",
        payerId: "36273",
        planName: "Medicare Supplement Plan G",
        memberId: "AARP3381045927",
        relationshipToPatient: "SELF",
        effectiveDate: date("2023-03-01"),
      },
    ],
  },
  {
    firstName: "Sofia",
    middleName: "Isabel",
    lastName: "Ramirez",
    preferredName: "Sofi",
    dateOfBirth: date("1987-09-22"),
    administrativeSex: "FEMALE",
    genderIdentity: "Female",
    preferredLanguage: "es",
    email: "sofia.ramirez@example.com",
    phoneMobile: "(469) 555-0128",
    preferredContactMethod: "SMS",
    addressLine1: "912 Hidden Creek Ln",
    addressLine2: "Apt 3B",
    city: "Allen",
    state: "TX",
    postalCode: "75013",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "Walgreens - Stacy Rd",
    preferredPharmacyNcpdpId: "4587760",
    preferredPharmacyPhone: "(469) 555-0182",
    preferredPharmacyAddress: "190 E Stacy Rd, Allen, TX 75002",
    emergencyContactName: "Miguel Ramirez",
    emergencyContactRelationship: "Spouse",
    emergencyContactPhone: "(469) 555-0129",
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "COMMERCIAL",
        payerName: "Blue Cross Blue Shield of Texas",
        payerId: "84980",
        planName: "Blue Choice PPO",
        memberId: "XOJ847215936",
        groupNumber: "TX0193847",
        relationshipToPatient: "SELF",
        effectiveDate: date("2025-01-01"),
      },
      {
        // Spouse's employer plan covers her as a dependent.
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "Aetna",
        payerId: "60054",
        planName: "Aetna Open Access Managed Choice",
        memberId: "W284619730",
        groupNumber: "0882214-010",
        policyHolderName: "Miguel A Ramirez",
        policyHolderDob: date("1985-01-10"),
        relationshipToPatient: "SPOUSE",
        effectiveDate: date("2024-07-01"),
      },
    ],
  },
  {
    firstName: "Ethan",
    middleName: "Michael",
    lastName: "Brooks",
    dateOfBirth: date("2012-06-05"),
    administrativeSex: "MALE",
    preferredLanguage: "en",
    phoneMobile: "(214) 555-0163",
    preferredContactMethod: "PHONE",
    addressLine1: "2205 Wilmeth Rd",
    city: "McKinney",
    state: "TX",
    postalCode: "75071-2234",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "Kroger Pharmacy - Hardin Blvd",
    preferredPharmacyNcpdpId: "4571094",
    preferredPharmacyPhone: "(214) 555-0188",
    preferredPharmacyAddress: "6151 Hardin Blvd, McKinney, TX 75071",
    emergencyContactName: "Karen Brooks",
    emergencyContactRelationship: "Mother",
    emergencyContactPhone: "(214) 555-0164",
    // Covered by both parents. Birthday rule: the parent whose birthday comes
    // first in the year (father, April) is primary; the mother (November) is
    // secondary.
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "COMMERCIAL",
        payerName: "Cigna Healthcare",
        payerId: "62308",
        planName: "Cigna Open Access Plus",
        memberId: "U73390518",
        groupNumber: "3340127",
        policyHolderName: "Mark D Brooks",
        policyHolderDob: date("1979-04-18"),
        relationshipToPatient: "CHILD",
        effectiveDate: date("2022-01-01"),
      },
      {
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "UnitedHealthcare",
        payerId: "87726",
        planName: "UnitedHealthcare Choice Plus",
        memberId: "918273645",
        groupNumber: "705512",
        policyHolderName: "Karen L Brooks",
        policyHolderDob: date("1980-11-30"),
        relationshipToPatient: "CHILD",
        effectiveDate: date("2023-01-01"),
      },
    ],
  },
];

// Clinical history for the test patients, keyed by "First Last". RxNorm codes
// were checked against RxNav (NLM) on 2026-12-20; class allergies such as
// "Penicillin" and non-drug allergens have no RxNorm code. Every entry is
// recorded by the Provider. BMI is left out: the database computes it.
type SeedClinical = {
  /// Confirms No Known Drug Allergies (only valid with no active medication allergy).
  nkda?: boolean;
  allergies: Omit<Prisma.PatientAllergyUncheckedCreateInput, "organizationId" | "patientId" | "recordedByUserId">[];
  problems: Omit<Prisma.PatientProblemUncheckedCreateInput, "organizationId" | "patientId" | "recordedByUserId">[];
  medications: Omit<Prisma.PatientMedicationUncheckedCreateInput, "organizationId" | "patientId" | "recordedByUserId">[];
  vitals: Omit<Prisma.PatientVitalUncheckedCreateInput, "organizationId" | "patientId" | "recordedByUserId" | "bmi">[];
};

const at = (iso: string) => new Date(iso);

const CLINICAL: Record<string, SeedClinical> = {
  "Robert Thompson": {
    allergies: [
      {
        allergenType: "MEDICATION",
        substanceName: "Penicillin",
        reaction: "Hives and facial swelling",
        severity: "MODERATE",
        onsetDate: date("1974-05-01"),
      },
      {
        allergenType: "MEDICATION",
        substanceName: "Sulfamethoxazole",
        rxNormCode: "10180",
        reaction: "Diffuse maculopapular rash",
        severity: "MILD",
        onsetDate: date("2009-08-15"),
      },
    ],
    problems: [
      {
        icd10Code: "I10",
        description: "Essential (primary) hypertension",
        status: "CHRONIC",
        onsetDate: date("2011-04-12"),
      },
      {
        icd10Code: "E11.9",
        description: "Type 2 diabetes mellitus without complications",
        status: "CHRONIC",
        onsetDate: date("2016-09-20"),
        notes: "Last A1c 7.1% (Nov 2026). Annual diabetic eye exam due.",
      },
      {
        icd10Code: "E78.5",
        description: "Hyperlipidemia, unspecified",
        status: "CHRONIC",
        onsetDate: date("2014-02-03"),
      },
      {
        icd10Code: "M17.11",
        description: "Unilateral primary osteoarthritis, right knee",
        status: "ACTIVE",
        onsetDate: date("2024-10-07"),
      },
      {
        icd10Code: "J18.9",
        description: "Pneumonia, unspecified organism",
        status: "RESOLVED",
        onsetDate: date("2024-01-08"),
        resolvedDate: date("2024-02-02"),
        notes: "Community-acquired; treated as outpatient with doxycycline.",
      },
    ],
    medications: [
      {
        medicationName: "Metformin HCl 500 mg oral tablet",
        rxNormCode: "861007",
        dosage: "500 mg",
        route: "ORAL",
        frequency: "Twice daily",
        sig: "Take 1 tablet by mouth twice daily with breakfast and dinner.",
        status: "ACTIVE",
        startDate: date("2016-09-20"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Lisinopril 10 mg oral tablet",
        rxNormCode: "314076",
        dosage: "10 mg",
        route: "ORAL",
        frequency: "Once daily",
        sig: "Take 1 tablet by mouth once daily in the morning.",
        status: "ACTIVE",
        startDate: date("2019-06-11"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Atorvastatin 20 mg oral tablet",
        rxNormCode: "617310",
        dosage: "20 mg",
        route: "ORAL",
        frequency: "Once daily at bedtime",
        sig: "Take 1 tablet by mouth every night at bedtime.",
        status: "ACTIVE",
        startDate: date("2014-02-03"),
        prescribedByName: "Dr. Alan Reyes (Cardiology, outside practice)",
      },
      {
        medicationName: "Aspirin 81 mg oral tablet",
        rxNormCode: "243670",
        dosage: "81 mg",
        route: "ORAL",
        frequency: "Once daily",
        sig: "Take 1 tablet by mouth once daily.",
        status: "ACTIVE",
        startDate: date("2016-10-01"),
        prescribedByName: "Over the counter",
      },
      {
        medicationName: "Hydrochlorothiazide 25 mg oral tablet",
        rxNormCode: "310798",
        dosage: "25 mg",
        route: "ORAL",
        frequency: "Once daily",
        sig: "Take 1 tablet by mouth once daily.",
        status: "DISCONTINUED",
        startDate: date("2011-04-12"),
        endDate: date("2019-06-11"),
        prescribedByName: "Dr. James Patel",
      },
    ],
    vitals: [
      {
        recordedAt: at("2026-06-15T15:20:00Z"),
        heightInches: 70,
        weightLbs: 216.4,
        bpSystolic: 142,
        bpDiastolic: 88,
        heartRate: 78,
        respiratoryRate: 16,
        tempFahrenheit: 98.1,
        spo2Percent: 97,
        painScore: 4,
        notes: "Right knee pain with stairs.",
      },
      {
        recordedAt: at("2026-12-01T16:05:00Z"),
        heightInches: 70,
        weightLbs: 211.8,
        bpSystolic: 134,
        bpDiastolic: 84,
        heartRate: 74,
        respiratoryRate: 16,
        tempFahrenheit: 98.3,
        spo2Percent: 97,
        painScore: 3,
      },
    ],
  },
  "Sofia Ramirez": {
    // Latex and pollen are not drugs, so NKDA still applies.
    nkda: true,
    allergies: [
      {
        allergenType: "ENVIRONMENTAL",
        substanceName: "Latex",
        reaction: "Contact dermatitis",
        severity: "MODERATE",
        onsetDate: date("2015-03-01"),
      },
      {
        allergenType: "ENVIRONMENTAL",
        substanceName: "Seasonal pollen (cedar, ragweed)",
        reaction: "Sneezing, itchy watery eyes",
        severity: "MILD",
      },
    ],
    problems: [
      {
        icd10Code: "E03.9",
        description: "Hypothyroidism, unspecified",
        status: "CHRONIC",
        onsetDate: date("2020-11-17"),
        notes: "TSH 2.1 on current dose (Sep 2026).",
      },
      {
        icd10Code: "J45.20",
        description: "Mild intermittent asthma, uncomplicated",
        status: "ACTIVE",
        onsetDate: date("2001-05-01"),
      },
      {
        icd10Code: "F41.1",
        description: "Generalized anxiety disorder",
        status: "ACTIVE",
        onsetDate: date("2025-02-10"),
      },
      {
        icd10Code: "G43.909",
        description: "Migraine, unspecified, not intractable, without status migrainosus",
        status: "RULE_OUT",
        onsetDate: date("2026-11-20"),
        notes: "Recurrent headaches; headache diary started.",
      },
      {
        icd10Code: "O24.410",
        description: "Gestational diabetes mellitus in pregnancy, diet controlled",
        status: "RESOLVED",
        onsetDate: date("2019-01-14"),
        resolvedDate: date("2019-05-30"),
      },
    ],
    medications: [
      {
        medicationName: "Levothyroxine sodium 50 mcg oral tablet",
        rxNormCode: "966221",
        dosage: "50 mcg",
        route: "ORAL",
        frequency: "Once daily before breakfast",
        sig: "Take 1 tablet by mouth every morning on an empty stomach, 30 minutes before breakfast.",
        status: "ACTIVE",
        startDate: date("2020-11-17"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Albuterol HFA 90 mcg/actuation inhaler (ProAir HFA)",
        rxNormCode: "2123076",
        dosage: "90 mcg per puff",
        route: "INHALATION",
        frequency: "Every 4-6 hours as needed",
        sig: "Inhale 2 puffs by mouth every 4 to 6 hours as needed for wheezing or shortness of breath.",
        status: "ACTIVE",
        startDate: date("2022-04-05"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Sertraline 50 mg oral tablet",
        rxNormCode: "312941",
        dosage: "50 mg",
        route: "ORAL",
        frequency: "Once daily",
        sig: "Take 1 tablet by mouth once daily.",
        status: "ACTIVE",
        startDate: date("2025-03-03"),
        prescribedByName: "Dr. Priya Shah (Psychiatry, outside practice)",
      },
    ],
    vitals: [
      {
        recordedAt: at("2026-11-20T14:40:00Z"),
        heightInches: 64,
        weightLbs: 148.2,
        bpSystolic: 118,
        bpDiastolic: 76,
        heartRate: 72,
        respiratoryRate: 14,
        tempFahrenheit: 98.6,
        spo2Percent: 99,
        painScore: 2,
        notes: "Mild headache at visit.",
      },
    ],
  },
  "Ethan Brooks": {
    allergies: [
      {
        allergenType: "FOOD",
        substanceName: "Peanut",
        reaction: "Anaphylaxis (throat tightness, wheezing, hives)",
        severity: "LIFE_THREATENING",
        onsetDate: date("2014-08-09"),
      },
      {
        allergenType: "MEDICATION",
        substanceName: "Amoxicillin",
        rxNormCode: "723",
        reaction: "Rash",
        severity: "MILD",
        onsetDate: date("2016-02-22"),
      },
    ],
    problems: [
      {
        icd10Code: "Z91.010",
        description: "Allergy to peanuts",
        status: "CHRONIC",
        onsetDate: date("2014-08-09"),
        notes: "Carries epinephrine auto-injector; school action plan on file.",
      },
      {
        icd10Code: "J30.2",
        description: "Other seasonal allergic rhinitis",
        status: "ACTIVE",
        onsetDate: date("2019-03-15"),
      },
      {
        icd10Code: "F90.0",
        description: "Attention-deficit hyperactivity disorder, predominantly inattentive type",
        status: "ACTIVE",
        onsetDate: date("2021-10-04"),
      },
      {
        icd10Code: "S52.521A",
        description: "Torus fracture of lower end of right radius, initial encounter for closed fracture",
        status: "RESOLVED",
        onsetDate: date("2021-07-03"),
        resolvedDate: date("2021-08-20"),
      },
    ],
    medications: [
      {
        medicationName: "Epinephrine 0.3 mg auto-injector (EpiPen)",
        rxNormCode: "1870230",
        dosage: "0.3 mg",
        route: "INJECTION",
        frequency: "Once as needed for anaphylaxis",
        sig: "Inject 0.3 mg into the outer thigh at the first sign of a severe allergic reaction, then call 911. May repeat once after 5-15 minutes.",
        status: "ACTIVE",
        startDate: date("2024-06-10"),
        prescribedByName: "Dr. Susan Kim (Pediatric Allergy, outside practice)",
      },
      {
        medicationName: "Cetirizine HCl 10 mg oral tablet",
        rxNormCode: "1014678",
        dosage: "10 mg",
        route: "ORAL",
        frequency: "Once daily",
        sig: "Take 1 tablet by mouth once daily during allergy season.",
        status: "ACTIVE",
        startDate: date("2019-03-15"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Methylphenidate ER 18 mg oral tablet (24 hr)",
        rxNormCode: "1091155",
        dosage: "18 mg",
        route: "ORAL",
        frequency: "Once daily in the morning",
        sig: "Take 1 tablet by mouth every morning. Swallow whole; do not crush or chew.",
        status: "ACTIVE",
        startDate: date("2021-10-18"),
        prescribedByName: "Dr. James Patel",
      },
      {
        medicationName: "Ibuprofen 400 mg oral tablet",
        rxNormCode: "197805",
        dosage: "400 mg",
        route: "ORAL",
        frequency: "Every 6-8 hours as needed",
        sig: "Take 1 tablet by mouth every 6 to 8 hours as needed for wrist pain, with food.",
        status: "COMPLETED",
        startDate: date("2021-07-03"),
        endDate: date("2021-07-17"),
        prescribedByName: "Urgent care (outside)",
      },
    ],
    vitals: [
      {
        recordedAt: at("2026-08-12T15:10:00Z"),
        heightInches: 64.5,
        weightLbs: 112.6,
        bpSystolic: 112,
        bpDiastolic: 70,
        heartRate: 82,
        respiratoryRate: 18,
        tempFahrenheit: 98.4,
        spo2Percent: 99,
        painScore: 0,
        notes: "Back-to-school physical.",
      },
    ],
  },
};

// Sample visits, keyed by "First Last". Each starts as a DRAFT with its codes;
// one with `signedAt` is then signed by the Provider, as the app will do
// (the database rejects an encounter created already signed). Procedure
// descriptions are plain wording, not the official CPT descriptors.
type SeedEncounter = Omit<
  Prisma.EncounterUncheckedCreateInput,
  "organizationId" | "patientId" | "locationId" | "providerId" | "status" | "signedAt" | "signedByUserId" | "diagnoses" | "procedures"
> & {
  signedAt?: Date;
  diagnoses: Prisma.EncounterDiagnosisUncheckedCreateWithoutEncounterInput[];
  procedures: Prisma.EncounterProcedureUncheckedCreateWithoutEncounterInput[];
};

const ENCOUNTERS: Record<string, SeedEncounter[]> = {
  // Matches the vitals recorded on 2026-12-01.
  "Robert Thompson": [
    {
      encounterDate: at("2026-12-01T16:00:00Z"),
      visitType: "FOLLOW_UP",
      chiefComplaint: "Follow-up of blood pressure and diabetes; right knee pain",
      subjective: [
        "68-year-old man here for follow-up of hypertension, type 2 diabetes and hyperlipidemia, with ongoing right knee pain.",
        "Taking lisinopril, metformin, atorvastatin and aspirin daily with no missed doses. Denies chest pain, shortness of breath, dizziness, polyuria or low blood sugar symptoms. Walking less because of the knee.",
        "Right knee pain is 3/10 at rest and worse on stairs, with morning stiffness under 30 minutes. No recent injury, locking, giving way, fever or redness. Acetaminophen and home exercises give partial relief.",
        "Allergies reviewed: penicillin, sulfamethoxazole.",
      ].join("\n\n"),
      objective: [
        "Vitals: BP 134/84, HR 74, RR 16, Temp 98.3 F, SpO2 97%, Wt 211.8 lb (down 4.6 lb since June), Ht 70 in, BMI 30.4, pain 3/10.",
        "General: well appearing, no distress.\nHeart: regular rate and rhythm, no murmur.\nLungs: clear bilaterally.\nExtremities: no edema.\nFeet: skin intact, pulses 2+, monofilament sensation normal.\nRight knee: medial joint line tenderness, crepitus, trace effusion, no warmth or redness, range of motion 0-115 degrees, ligaments stable.",
        "Labs (Nov 2026): A1c 7.1%.",
      ].join("\n\n"),
      assessment: [
        "1. Hypertension: improved from 142/88 in June, still slightly above goal of under 130/80.",
        "2. Type 2 diabetes without complications: near goal, A1c 7.1%.",
        "3. Primary osteoarthritis of the right knee: symptoms persist despite acetaminophen and exercises. No signs of infection.",
        "4. Hyperlipidemia: tolerating atorvastatin.",
      ].join("\n"),
      plan: [
        "1. Continue lisinopril 10 mg daily. Low-sodium diet and home BP log; adjust the dose next visit if the average stays above 130/80.",
        "2. Continue metformin 500 mg twice daily. Repeat A1c in 3 months. Annual eye exam due; patient will schedule.",
        "3. Right knee steroid injection today. Risks, benefits and alternatives discussed and verbal consent obtained. Time-out done, skin prepped, 40 mg triamcinolone with 4 mL 1% lidocaine injected by lateral approach. Tolerated well, no complications. Told to expect higher blood sugars for several days and to call for fever, redness or worsening pain. Avoid regular NSAID use.",
        "4. Continue atorvastatin 20 mg nightly. Fasting lipid panel with next labs.",
        "Return in 3 months, sooner if needed.",
      ].join("\n"),
      signedAt: at("2026-12-01T17:10:00Z"),
      // All four are already on the problem list.
      diagnoses: [
        { sequence: 1, icd10Code: "I10", description: "Essential (primary) hypertension" },
        { sequence: 2, icd10Code: "E11.9", description: "Type 2 diabetes mellitus without complications" },
        { sequence: 3, icd10Code: "M17.11", description: "Unilateral primary osteoarthritis, right knee" },
        { sequence: 4, icd10Code: "E78.5", description: "Hyperlipidemia, unspecified" },
      ],
      procedures: [
        { cptCode: "99214", modifier: "25", description: "Established patient office visit, moderate complexity", linkedDiagnosisSequence: "1,2,3,4" },
        { cptCode: "20610", modifier: "RT", description: "Large joint injection, right knee", linkedDiagnosisSequence: "3" },
        // Billed per 10 mg: 4 units = 40 mg.
        { cptCode: "J3301", description: "Triamcinolone acetonide injection, per 10 mg", units: 4, linkedDiagnosisSequence: "3" },
      ],
    },
  ],
  // Unfinished on purpose: no assessment, plan or billing codes yet.
  "Sofia Ramirez": [
    {
      encounterDate: at("2026-12-18T15:30:00Z"),
      visitType: "FOLLOW_UP",
      chiefComplaint: "Follow-up of recurrent headaches",
      subjective:
        "Returns with a headache diary after the 11/20 visit. Reports 5 headaches in 4 weeks, one-sided and throbbing, lasting 4 to 8 hours, with light sensitivity and mild nausea. No aura, weakness, vision loss, fever or head injury. Ibuprofen helps if taken early. Triggers: poor sleep and skipped meals. Taking levothyroxine and sertraline daily.",
      objective: "Alert, no distress. Neck supple. Cranial nerves II-XII intact, strength and gait normal. Vitals to be entered.",
      diagnoses: [
        { sequence: 1, icd10Code: "G43.909", description: "Migraine, unspecified, not intractable, without status migrainosus" },
      ],
      procedures: [],
    },
  ],
};

// Weekly provider hours. No provider's times overlap on a day, even across
// locations (database constraint "ProviderScheduleRule_no_overlap").
type SeedHours = { location: string; days: number[]; startTimeLocal: string; endTimeLocal: string };
const SLOT_MINUTES = 20;

const PATEL_HOURS: SeedHours[] = [
  { location: LOCATION.name, days: [1, 3, 5], startTimeLocal: "08:30", endTimeLocal: "12:30" },
  { location: TELEHEALTH_LOCATION.name, days: [1, 3, 5], startTimeLocal: "13:30", endTimeLocal: "17:00" },
];
const CHEN_HOURS: SeedHours[] = [
  { location: LOCATION.name, days: [2, 4], startTimeLocal: "08:30", endTimeLocal: "17:00" },
  { location: TELEHEALTH_LOCATION.name, days: [1, 3, 5], startTimeLocal: "08:30", endTimeLocal: "12:30" },
];
// What this file gave Dr. Patel before there was a second location.
const PATEL_ORIGINAL_HOURS: SeedHours[] = [
  { location: LOCATION.name, days: [1, 2, 3, 4, 5], startTimeLocal: "08:30", endTimeLocal: "17:00" },
];

// Sample appointments with Dr. Patel, keyed by "First Last". Days and times are
// in the clinic's time zone, counted from the day the seed first runs. Linda
// Nguyen was registered in the app, not by this file, so she is skipped in a
// database that does not have her.
type SeedAppointment = Pick<
  Prisma.AppointmentUncheckedCreateInput,
  "durationMinutes" | "visitType" | "reasonForVisit" | "roomNumber" | "status"
> & {
  /** 0 = today, 1 = tomorrow. */
  dayOffset: number;
  time: string;
  checkedInTime?: string;
  /** Links the patient's signed sample encounter. */
  linkSignedEncounter?: boolean;
};

const APPOINTMENTS: Record<string, SeedAppointment> = {
  "Robert Thompson": {
    dayOffset: 0,
    time: "09:30",
    checkedInTime: "09:18",
    durationMinutes: 40,
    visitType: "FOLLOW_UP",
    reasonForVisit: "Follow-up of blood pressure and diabetes; right knee pain",
    roomNumber: "Exam 1",
    status: "COMPLETED",
    linkSignedEncounter: true,
  },
  "Sofia Ramirez": {
    dayOffset: 0,
    time: "10:30",
    checkedInTime: "10:21",
    durationMinutes: 20,
    visitType: "FOLLOW_UP",
    reasonForVisit: "Follow-up of recurrent headaches",
    roomNumber: "Exam 2",
    status: "CHECKED_IN",
  },
  "Ethan Brooks": {
    dayOffset: 1,
    time: "09:10",
    durationMinutes: 20,
    visitType: "FOLLOW_UP",
    reasonForVisit: "ADHD medication follow-up",
    status: "CONFIRMED",
  },
  "Linda Nguyen": {
    dayOffset: 1,
    time: "13:30",
    durationMinutes: 20,
    visitType: "ESTABLISHED_PATIENT",
    reasonForVisit: "Blood pressure check and medication review",
    status: "SCHEDULED",
  },
};

// Sample front-desk work for Sofia Ramirez. The task is open on her draft note
// from December 18, so that note cannot be signed until the task is closed.
const SAMPLE_TASK = {
  patient: { firstName: "Sofia", lastName: "Ramirez" },
  encounterDate: at("2026-12-18T15:30:00Z"),
  data: {
    taskType: "VITALS_RECHECK",
    title: "Repeat blood pressure",
    instructions: "Seat the patient quietly for 5 minutes, then take the blood pressure in both arms.",
    priority: "ROUTINE",
  },
} as const;
const SAMPLE_COPAY = {
  paymentType: "COPAY",
  paymentMethod: "CARD",
  amountCents: 30_00,
  status: "PAID",
  externalReference: "TERMINAL-DEMO-0001",
} as const;
// A telehealth follow-up with Dr. Chen on the first Monday, Wednesday or Friday
// at least a week after the seed first runs, waiting for its payment link.
const SAMPLE_TELEHEALTH = {
  days: [1, 3, 5],
  time: "09:00",
  appointment: {
    durationMinutes: 20,
    visitType: "TELEHEALTH",
    reasonForVisit: "Video follow-up of recurrent headaches",
    status: "AWAITING_PAYMENT",
  },
  payment: {
    paymentType: "TELEHEALTH_ADVANCE",
    paymentMethod: "ONLINE_PAYMENT_LINK",
    amountCents: 30_00,
    status: "PENDING_LINK",
  },
} as const;

// Claim for Robert Thompson's signed December 1 encounter. Charges are $405.00
// (165 + 140 + 4 x 25). With a made-up Medicare allowed amount of $198.00,
// Medicare writes off $207.00 and pays 80% ($158.40), leaving $39.60 for the
// Medigap policy or the patient. Codes come from the encounter, prices from the
// fee schedule.
const SAMPLE_CLAIM = {
  patient: "Robert Thompson",
  encounterDate: at("2026-12-01T16:00:00Z"),
  placeOfServiceCode: "11",
  submittedAt: at("2026-12-02T15:00:00Z"),
  notes: "Medicare primary has paid. Waiting for the Medigap plan to pay the 20% coinsurance.",
  transactions: [
    {
      transactionDate: date("2026-12-17"),
      source: "INSURANCE_PRIMARY",
      type: "CONTRACTUAL_ADJUSTMENT",
      amountCents: 207_00,
      referenceNumber: "ERA-DEMO-20261217",
      notes: "Charge above the Medicare allowed amount",
    },
    {
      transactionDate: date("2026-12-17"),
      source: "INSURANCE_PRIMARY",
      type: "PAYMENT",
      amountCents: 158_40,
      referenceNumber: "ERA-DEMO-20261217",
      notes: "Medicare Part B payment, 80% of the allowed amount",
    },
  ],
} as const;

// Sample lab orders, keyed by "First Last" and linked to the sample visit on
// `encounterDate`. Each starts as a DRAFT with its tests, is ordered and
// collected, and gets its results, as the app will do. One with `review` is
// then signed off by the Provider; one without waits at FINAL_RESULTS. Values
// are made up. LOINC codes were checked against the NLM LOINC lookup.
type SeedLabOrder = {
  encounterDate: Date;
  performingLabName: string;
  priority: "ROUTINE" | "STAT" | "FASTING";
  clinicalNotes: string;
  orderedAt: Date;
  collectedAt: Date;
  resultedAt: Date;
  tests: (Prisma.LabOrderTestUncheckedCreateWithoutLabOrderInput & {
    analytes: Pick<
      Prisma.LabResultItemUncheckedCreateInput,
      "analyteName" | "loincCode" | "resultValue" | "unit" | "referenceRange" | "abnormalFlag" | "notes"
    >[];
  })[];
  review?: { reviewedAt: Date; reviewNotes: string };
};

const LAB_ORDERS: Record<string, SeedLabOrder> = {
  // The fasting lipid panel planned at the December 1 visit. LDL is calculated:
  // 212 - 38 - 285 / 5 = 117.
  "Robert Thompson": {
    encounterDate: at("2026-12-01T16:00:00Z"),
    performingLabName: "Quest Diagnostics",
    priority: "FASTING",
    clinicalNotes: "Fast 10 to 12 hours. On atorvastatin 20 mg nightly and metformin 500 mg twice daily.",
    orderedAt: at("2026-12-01T16:50:00Z"),
    collectedAt: at("2026-12-08T14:20:00Z"),
    resultedAt: at("2026-12-09T13:05:00Z"),
    tests: [
      {
        testCode: "24331-1",
        cptCode: "80061",
        testName: "Lipid Panel",
        icd10Codes: "E78.5, E11.9",
        specimenType: "Serum",
        analytes: [
          { analyteName: "Total Cholesterol", loincCode: "2093-3", resultValue: "212", unit: "mg/dL", referenceRange: "< 200 mg/dL", abnormalFlag: "HIGH" },
          { analyteName: "Triglycerides", loincCode: "2571-8", resultValue: "285", unit: "mg/dL", referenceRange: "< 150 mg/dL", abnormalFlag: "HIGH" },
          { analyteName: "HDL Cholesterol", loincCode: "2085-9", resultValue: "38", unit: "mg/dL", referenceRange: ">= 40 mg/dL", abnormalFlag: "LOW" },
          { analyteName: "LDL Cholesterol", loincCode: "13457-7", resultValue: "117", unit: "mg/dL", referenceRange: "< 100 mg/dL", abnormalFlag: "HIGH", notes: "Calculated." },
        ],
      },
      {
        testCode: "4548-4",
        cptCode: "83036",
        testName: "Hemoglobin A1c",
        icd10Codes: "E11.9",
        specimenType: "Whole Blood",
        analytes: [
          { analyteName: "Hemoglobin A1c", loincCode: "4548-4", resultValue: "7.2", unit: "%", referenceRange: "< 5.7 %", abnormalFlag: "HIGH" },
        ],
      },
    ],
    review: {
      reviewedAt: at("2026-12-10T15:40:00Z"),
      reviewNotes: "Discussed results with patient by phone. Triglycerides and LDL above goal; A1c stable. Continue current medications, work on diet, recheck at the 3-month visit.",
    },
  },
  // Not reviewed on purpose, to test provider sign-off.
  "Sofia Ramirez": {
    encounterDate: at("2026-12-18T15:30:00Z"),
    performingLabName: "Labcorp",
    priority: "ROUTINE",
    clinicalNotes: "Recurrent headaches. Taking levothyroxine daily; TSH was 2.1 in September.",
    orderedAt: at("2026-12-18T15:50:00Z"),
    collectedAt: at("2026-12-18T16:05:00Z"),
    resultedAt: at("2026-12-19T14:30:00Z"),
    tests: [
      {
        testCode: "3016-3",
        cptCode: "84443",
        testName: "Thyroid Stimulating Hormone (TSH)",
        icd10Codes: "E03.9",
        specimenType: "Serum",
        analytes: [
          { analyteName: "TSH", loincCode: "3016-3", resultValue: "6.84", unit: "uIU/mL", referenceRange: "0.45 - 4.50 uIU/mL", abnormalFlag: "HIGH" },
        ],
      },
      {
        testCode: "3024-7",
        cptCode: "84439",
        testName: "Free T4",
        icd10Codes: "E03.9",
        specimenType: "Serum",
        analytes: [
          { analyteName: "Free T4", loincCode: "3024-7", resultValue: "1.02", unit: "ng/dL", referenceRange: "0.82 - 1.77 ng/dL", abnormalFlag: "NORMAL" },
        ],
      },
    ],
  },
};

// Sample prescriptions, keyed by "First Last" and linked to the sample visit on
// `encounterDate`. The pharmacy is copied from the patient's preferred one.
// Each starts as a DRAFT. One with `signed` is linked to the patient's active
// medication, signed by the Provider and accepted by the pharmacy; one without
// stays a DRAFT. RxNorm and NDC codes were checked against NLM RxNav.
type SeedPrescription = {
  encounterDate: Date;
  rx: Pick<
    Prisma.PrescriptionUncheckedCreateInput,
    | "medicationName"
    | "genericName"
    | "rxNormCode"
    | "ndcCode"
    | "strength"
    | "dosageForm"
    | "route"
    | "deaSchedule"
    | "sig"
    | "quantity"
    | "quantityUnit"
    | "daysSupply"
    | "refills"
    | "pharmacyNotes"
  >;
  signed?: { signedAt: Date; pharmacyAcceptedAt: Date };
};

const PRESCRIPTIONS: Record<string, SeedPrescription> = {
  // Renews the lisinopril continued at the December 1 visit.
  "Robert Thompson": {
    encounterDate: at("2026-12-01T16:00:00Z"),
    rx: {
      medicationName: "Lisinopril 10 mg oral tablet",
      genericName: "Lisinopril",
      rxNormCode: "314076",
      ndcCode: "00143971401",
      strength: "10 mg",
      dosageForm: "Tablet",
      route: "ORAL",
      deaSchedule: "NON_CONTROLLED",
      sig: "Take 1 tablet by mouth once daily in the morning.",
      quantity: 90,
      quantityUnit: "Tablets",
      daysSupply: 90,
      refills: 1,
    },
    signed: { signedAt: at("2026-12-01T17:12:00Z"), pharmacyAcceptedAt: at("2026-12-01T17:14:00Z") },
  },
  // Not signed on purpose, to test signing. It has no linked medication yet,
  // because signing adds one.
  "Sofia Ramirez": {
    encounterDate: at("2026-12-18T15:30:00Z"),
    rx: {
      medicationName: "Sumatriptan 50 mg oral tablet",
      genericName: "Sumatriptan succinate",
      rxNormCode: "313161",
      strength: "50 mg",
      dosageForm: "Tablet",
      route: "ORAL",
      deaSchedule: "NON_CONTROLLED",
      sig: "Take 1 tablet by mouth at the start of a migraine. If it returns, may repeat once after 2 hours. No more than 2 tablets in 24 hours.",
      quantity: 9,
      quantityUnit: "Tablets",
      daysSupply: 30,
      refills: 2,
    },
  },
};

// Robert's knee MRI request is approved. Sofia's brain MRI request is still
// waiting for the payer, to test recording a decision. Auth and case numbers
// are made up.
type SeedPriorAuth = {
  request: Pick<Prisma.PriorAuthorizationUncheckedCreateInput, "serviceDescription" | "cptCodes" | "icd10Codes" | "notes">;
  submitted: { submittedAt: Date; referenceNumber: string };
  approved?: { authNumber: string; decisionDate: Date; effectiveDate: Date; expirationDate: Date; approvedUnits: number };
};

const PRIOR_AUTHORIZATIONS: Record<string, SeedPriorAuth> = {
  "Robert Thompson": {
    request: {
      serviceDescription: "MRI Right Knee w/o Contrast",
      cptCodes: "73721",
      icd10Codes: "M17.11",
      notes: "Knee pain persists despite acetaminophen, home exercises and a steroid injection on 12/01/2026.",
    },
    submitted: { submittedAt: at("2026-12-03T15:20:00Z"), referenceNumber: "REF-2026-558120" },
    approved: {
      authNumber: "PA-7734190",
      decisionDate: date("2026-12-08"),
      effectiveDate: date("2026-12-08"),
      expirationDate: date("2027-03-08"),
      approvedUnits: 1,
    },
  },
  "Sofia Ramirez": {
    request: {
      serviceDescription: "MRI Brain w/ & w/o Contrast",
      cptCodes: "70553",
      icd10Codes: "G43.909",
      notes: "Recurrent migraine, 5 headaches in 4 weeks. Neurologic exam normal.",
    },
    submitted: { submittedAt: at("2026-12-18T17:05:00Z"), referenceNumber: "REF-2026-561947" },
  },
};

// The file is a one-page placeholder made by placeholderPdf(), written under
// storage/uploads/ (ignored by Git).
const SAMPLE_DOCUMENT = {
  patient: { firstName: "Sofia", lastName: "Ramirez" },
  data: {
    title: "BCBS of Texas Insurance Card",
    category: "INSURANCE_CARD",
    documentDate: date("2026-12-18"),
    notes: "Sample placeholder file, not a real card.",
    fileName: "bcbs-insurance-card.pdf",
    mimeType: "application/pdf",
  },
  lines: [
    "SAMPLE DOCUMENT - NOT A REAL INSURANCE CARD",
    "Fictional test data for local development",
    "",
    "Title: BCBS of Texas Insurance Card",
    "Patient: Sofia Ramirez",
    "Member ID: XOJ847215936",
    "Group: TX0193847",
  ],
} as const;

/** A minimal one-page PDF. Lines must be ASCII without parentheses or backslashes. */
function placeholderPdf(lines: readonly string[]): Buffer {
  const content = `BT /F1 14 Tf 72 720 Td 22 TL ${lines.map((line) => `(${line}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

/** Writes the sample document's file if it is missing. Never overwrites. */
async function writeSampleFile(storageKey: string): Promise<void> {
  const filePath = path.join(process.cwd(), "storage", "uploads", storageKey);
  await mkdir(path.dirname(filePath), { recursive: true });
  try {
    await writeFile(filePath, placeholderPdf(SAMPLE_DOCUMENT.lines), { flag: "wx" });
    console.log("Created the sample document's file under storage/uploads/.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

/** A wall-clock time at the clinic, `dayOffset` days from today, as UTC. */
function clinicTime(dayOffset: number, time: string, timeZone: string): Date {
  const day = new Date(`${localDateTimeIn(timeZone).slice(0, 10)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + dayOffset);
  const result = zonedTimeToUtc(`${day.toISOString().slice(0, 10)}T${time}`, timeZone);
  if (!result) throw new Error(`Seed data has an invalid time "${time}".`);
  return result;
}

function getLocalDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (process.env.NODE_ENV === "production" || !LOCAL_HOSTS.includes(new URL(url).hostname)) {
    throw new Error("Refusing to seed: demo data is for a local development database only.");
  }
  return url;
}

function getOrThrow<T>(map: Map<string, T>, key: string): T {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Seed data is missing "${key}".`);
  return value;
}

/** The software owner's organization and its one user, who can manage clinics but sees no patients. */
async function seedPlatform(tx: Prisma.TransactionClient) {
  const existing = await tx.organization.findFirst({ where: { isPlatform: true }, select: { id: true } });
  const { id: organizationId } =
    existing ??
    (await tx.organization.create({
      data: { name: PLATFORM_NAME, timezone: ORGANIZATION.timezone, isPlatform: true },
      select: { id: true },
    }));

  // Every platform role's only permission: reading the platform's own audit log.
  const permission = PERMISSIONS.find(({ key }) => key === "audit.view")!;
  const { id: permissionId } = await tx.permission.upsert({
    where: { organizationId_key: { organizationId, key: permission.key } },
    create: { ...permission, organizationId },
    update: { category: permission.category, description: permission.description },
  });
  const known = new Map(
    (await tx.role.findMany({ where: { organizationId }, select: { id: true, name: true } })).map(({ id, name }) => [name, id]),
  );
  const added: { id: string; name: string }[] = [];
  for (const { name, description } of PLATFORM_ROLES) {
    if (known.has(name)) continue;
    const { id } = await tx.role.create({
      data: { organizationId, name, description, isSystem: true, permissions: { create: { permissionId } } },
      select: { id: true },
    });
    known.set(name, id);
    added.push({ id, name });
  }
  const roleId = known.get(PLATFORM_ROLE)!;
  const { id: userId } = await tx.user.upsert({
    where: { email: PLATFORM_ADMIN.email, organizationId },
    create: { ...PLATFORM_ADMIN, organizationId, roleId, isPlatformAdmin: true },
    update: {},
  });

  if (!existing) {
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: userId,
        actorRole: PLATFORM_ROLE,
        action: "CREATE",
        resourceType: "Organization",
        resourceId: organizationId,
        userAgent: "prisma-seed",
        changes: { before: null, after: { name: PLATFORM_NAME, isPlatform: true, platformAdmin: PLATFORM_ADMIN.email } },
      },
    });
  }
  await tx.auditLog.createMany({
    data: added.map(({ id, name }) => ({
      organizationId,
      actorUserId: userId,
      actorRole: PLATFORM_ROLE,
      action: "CREATE" as const,
      resourceType: "Role",
      resourceId: id,
      userAgent: "prisma-seed",
      changes: { before: null, after: { name, permissions: [permission.key] } },
    })),
  });
}

async function seed(prisma: PrismaClient) {
  return prisma.$transaction(
    async (tx) => {
      await seedPlatform(tx);

      const { id: organizationId, timezone } = await tx.organization.upsert({
        where: { npi: ORGANIZATION.npi },
        create: ORGANIZATION,
        update: {},
      });

      const { id: locationId } = await tx.clinicLocation.upsert({
        where: { organizationId_name: { organizationId, name: LOCATION.name } },
        create: { ...LOCATION, organizationId },
        update: {},
      });
      const { id: telehealthId } = await tx.clinicLocation.upsert({
        where: { organizationId_name: { organizationId, name: TELEHEALTH_LOCATION.name } },
        create: { ...TELEHEALTH_LOCATION, organizationId },
        update: {},
      });
      const locationIds = new Map<string, string>([
        [LOCATION.name, locationId],
        [TELEHEALTH_LOCATION.name, telehealthId],
      ]);

      const permissionIds = new Map<string, string>();
      for (const permission of PERMISSIONS) {
        const { id } = await tx.permission.upsert({
          where: { organizationId_key: { organizationId, key: permission.key } },
          create: { ...permission, organizationId },
          update: { category: permission.category, description: permission.description },
        });
        permissionIds.set(permission.key, id);
      }

      const userIds = new Map<string, string>();
      for (const { name, description, permissions } of ROLES) {
        const user = ROLE_USERS[name];
        const { id: roleId } = await tx.role.upsert({
          where: { organizationId_name: { organizationId, name } },
          create: { organizationId, name, description, isSystem: true },
          update: {},
        });

        await tx.rolePermission.createMany({
          data: permissions.map((key) => ({
            organizationId,
            roleId,
            permissionId: getOrThrow(permissionIds, key),
          })),
          skipDuplicates: true,
        });

        const { id: userId } = await tx.user.upsert({
          where: { email: user.email, organizationId },
          create: { ...user, organizationId, roleId },
          update: {},
        });
        userIds.set(name, userId);
      }

      const { id: secondProviderId } = await tx.user.upsert({
        where: { email: SECOND_PROVIDER.email, organizationId },
        create: {
          ...SECOND_PROVIDER,
          organizationId,
          roleId: (
            await tx.role.findUniqueOrThrow({
              where: { organizationId_name: { organizationId, name: "Provider" } },
              select: { id: true },
            })
          ).id,
        },
        update: {},
      });

      // Sample override: the Receptionist can also view billing. The audit row
      // is written only when the override is created, because AuditLog is
      // append-only and a repeat run changes nothing.
      const adminId = getOrThrow(userIds, "Clinic Admin");
      const userId = getOrThrow(userIds, "Receptionist");
      const permissionId = getOrThrow(permissionIds, "billing.view");

      const existing = await tx.userPermissionOverride.findUnique({
        where: { organizationId_userId_permissionId: { organizationId, userId, permissionId } },
      });
      if (!existing) {
        const override = await tx.userPermissionOverride.create({
          data: {
            organizationId,
            userId,
            permissionId,
            effect: "GRANT",
            reason: "Front desk collects copays and needs to see patient balances",
            changedByUserId: adminId,
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: adminId,
            actorRole: "Clinic Admin",
            action: "PERMISSION_CHANGE",
            resourceType: "UserPermissionOverride",
            resourceId: override.id,
            userAgent: "prisma-seed",
            changes: {
              before: {
                userId,
                permission: "billing.view",
                effect: null,
                inheritedFromRole: false,
              },
              after: {
                userId,
                permission: "billing.view",
                effect: override.effect,
                reason: override.reason,
              },
            },
          },
        });
      }

      // The Receptionist works at both locations by explicit assignment. Added
      // only while they have no assignments at all, so access changed later is
      // left alone. Everyone else keeps allLocationsAccess, the default.
      if ((await tx.userLocationAccess.count({ where: { organizationId, userId } })) === 0) {
        const assignments = [
          { locationId, isDefault: true },
          { locationId: telehealthId, isDefault: false },
        ];
        const before = await tx.user.findUniqueOrThrow({
          where: { organizationId_id: { organizationId, id: userId } },
          select: { allLocationsAccess: true },
        });
        await tx.user.update({
          where: { organizationId_id: { organizationId, id: userId } },
          data: { allLocationsAccess: false },
        });
        await tx.userLocationAccess.createMany({
          data: assignments.map((assignment) => ({ ...assignment, organizationId, userId })),
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: adminId,
            actorRole: "Clinic Admin",
            action: "PERMISSION_CHANGE",
            resourceType: "UserLocationAccess",
            resourceId: userId,
            userAgent: "prisma-seed",
            changes: {
              before: { userId, allLocationsAccess: before.allLocationsAccess, locations: [] },
              after: { userId, allLocationsAccess: false, locations: assignments },
            },
          },
        });
      }

      // Test patients. A patient is matched by name and date of birth, so a
      // repeat run creates nothing. MRNs come from the per-organization
      // counter in the same transaction, as the app will do.
      for (const { primaryProviderRole, insurances, ...patient } of PATIENTS) {
        const found = await tx.patient.findFirst({
          where: {
            organizationId,
            firstName: patient.firstName,
            lastName: patient.lastName,
            dateOfBirth: patient.dateOfBirth,
          },
        });
        if (found) continue;

        const { lastValue } = await tx.organizationSequence.upsert({
          where: { organizationId_key: { organizationId, key: "MRN" } },
          create: { organizationId, key: "MRN", lastValue: 101 },
          update: { lastValue: { increment: 1 } },
        });
        const created = await tx.patient.create({
          data: {
            ...patient,
            organizationId,
            mrn: `MRN-${String(lastValue).padStart(6, "0")}`,
            primaryProviderId: primaryProviderRole ? getOrThrow(userIds, primaryProviderRole) : null,
            // organizationId comes from the patient through the composite FK.
            insurances: { create: insurances },
          },
          include: { insurances: true },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: adminId,
            actorRole: "Clinic Admin",
            action: "CREATE",
            resourceType: "Patient",
            resourceId: created.id,
            userAgent: "prisma-seed",
            changes: {
              before: null,
              after: {
                mrn: created.mrn,
                firstName: created.firstName,
                lastName: created.lastName,
                insurances: created.insurances.map((policy) => ({
                  id: policy.id,
                  priority: policy.priority,
                  payerName: policy.payerName,
                })),
              },
            },
          },
        });
      }

      // Clinical history. Each section (allergies, problems, medications,
      // vitals) is added only while the patient has none of that kind, so a
      // repeat run, or entries added later in the app, are left alone. Each
      // new entry gets a CREATE audit row; NKDA gets an UPDATE on the patient.
      const providerId = getOrThrow(userIds, "Provider");
      const audit = (action: "CREATE" | "UPDATE", resourceType: string, resourceId: string, changes: Prisma.InputJsonValue) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: providerId,
            actorRole: "Provider",
            action,
            resourceType,
            resourceId,
            userAgent: "prisma-seed",
            changes,
          },
        });

      for (const [fullName, clinical] of Object.entries(CLINICAL)) {
        const seedPatient = PATIENTS.find((p) => `${p.firstName} ${p.lastName}` === fullName);
        if (!seedPatient) throw new Error(`Seed data is missing patient "${fullName}".`);
        const patient = await tx.patient.findFirst({
          where: {
            organizationId,
            firstName: seedPatient.firstName,
            lastName: seedPatient.lastName,
            dateOfBirth: seedPatient.dateOfBirth,
          },
          select: { id: true, nkdaRecordedAt: true },
        });
        if (!patient) throw new Error(`Patient "${fullName}" was not found.`);

        const owner = { organizationId, patientId: patient.id, recordedByUserId: providerId };
        const scope = { organizationId, patientId: patient.id };

        if ((await tx.patientAllergy.count({ where: scope })) === 0) {
          for (const allergy of clinical.allergies) {
            const row = await tx.patientAllergy.create({ data: { ...allergy, ...owner } });
            await audit("CREATE", "PatientAllergy", row.id, {
              before: null,
              after: { patientId: patient.id, substanceName: row.substanceName, allergenType: row.allergenType, severity: row.severity, status: row.status },
            });
          }
        }

        if (clinical.nkda && !patient.nkdaRecordedAt) {
          const updated = await tx.patient.update({
            where: { organizationId_id: { organizationId, id: patient.id } },
            data: { nkdaRecordedAt: new Date(), nkdaRecordedByUserId: providerId },
          });
          await audit("UPDATE", "Patient", patient.id, {
            before: { nkdaRecordedAt: null, nkdaRecordedByUserId: null },
            after: { nkdaRecordedAt: updated.nkdaRecordedAt, nkdaRecordedByUserId: providerId },
          });
        }

        if ((await tx.patientProblem.count({ where: scope })) === 0) {
          for (const problem of clinical.problems) {
            const row = await tx.patientProblem.create({ data: { ...problem, ...owner } });
            await audit("CREATE", "PatientProblem", row.id, {
              before: null,
              after: { patientId: patient.id, icd10Code: row.icd10Code, description: row.description, status: row.status },
            });
          }
        }

        if ((await tx.patientMedication.count({ where: scope })) === 0) {
          for (const medication of clinical.medications) {
            const row = await tx.patientMedication.create({ data: { ...medication, ...owner } });
            await audit("CREATE", "PatientMedication", row.id, {
              before: null,
              after: { patientId: patient.id, medicationName: row.medicationName, rxNormCode: row.rxNormCode, status: row.status },
            });
          }
        }

        if ((await tx.patientVital.count({ where: scope })) === 0) {
          for (const vital of clinical.vitals) {
            const row = await tx.patientVital.create({ data: { ...vital, ...owner } });
            await audit("CREATE", "PatientVital", row.id, {
              before: null,
              after: {
                patientId: patient.id,
                recordedAt: row.recordedAt.toISOString(),
                bmi: row.bmi?.toString() ?? null,
                bp: row.bpSystolic ? `${row.bpSystolic}/${row.bpDiastolic}` : null,
              },
            });
          }
        }
      }

      // Sample encounters, added only while the patient has none.
      for (const [fullName, encounters] of Object.entries(ENCOUNTERS)) {
        const seedPatient = PATIENTS.find((p) => `${p.firstName} ${p.lastName}` === fullName);
        if (!seedPatient) throw new Error(`Seed data is missing patient "${fullName}".`);
        const patient = await tx.patient.findFirst({
          where: {
            organizationId,
            firstName: seedPatient.firstName,
            lastName: seedPatient.lastName,
            dateOfBirth: seedPatient.dateOfBirth,
          },
          select: { id: true },
        });
        if (!patient) throw new Error(`Patient "${fullName}" was not found.`);
        if ((await tx.encounter.count({ where: { organizationId, patientId: patient.id } })) > 0) continue;

        for (const { signedAt, diagnoses, procedures, ...encounter } of encounters) {
          const row = await tx.encounter.create({
            data: {
              ...encounter,
              organizationId,
              patientId: patient.id,
              locationId,
              providerId,
              // organizationId comes from the encounter through the composite FK.
              diagnoses: { create: diagnoses },
              procedures: { create: procedures },
            },
          });
          await audit("CREATE", "Encounter", row.id, {
            before: null,
            after: {
              patientId: patient.id,
              encounterDate: row.encounterDate.toISOString(),
              visitType: row.visitType,
              status: row.status,
              diagnoses: diagnoses.map((d) => d.icd10Code),
              procedures: procedures.map((p) => p.cptCode),
            },
          });

          if (signedAt) {
            await tx.encounter.update({
              where: { organizationId_id: { organizationId, id: row.id } },
              data: { status: "SIGNED", signedAt, signedByUserId: providerId },
            });
            await audit("UPDATE", "Encounter", row.id, {
              before: { status: "DRAFT", signedAt: null, signedByUserId: null },
              after: { status: "SIGNED", signedAt: signedAt.toISOString(), signedByUserId: providerId },
            });
          }
        }
      }

      const auditScheduling = (
        resourceType: string,
        resourceId: string,
        role: string,
        after: Prisma.InputJsonObject,
        before: Prisma.InputJsonObject | null = null,
      ) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: getOrThrow(userIds, role),
            actorRole: role,
            action: before ? "UPDATE" : "CREATE",
            resourceType,
            resourceId,
            userAgent: "prisma-seed",
            changes: { before, after },
          },
        });

      // Operating hours, added only while a location has none at all, so hours
      // changed later are left alone.
      for (const hoursLocationId of locationIds.values()) {
        if ((await tx.clinicLocationHours.count({ where: { organizationId, locationId: hoursLocationId } })) > 0) continue;
        for (const day of LOCATION_HOURS) {
          const row = await tx.clinicLocationHours.create({
            data: { ...day, organizationId, locationId: hoursLocationId },
          });
          await auditScheduling("ClinicLocationHours", row.id, "Clinic Admin", { locationId: hoursLocationId, ...day });
        }
      }

      // Starter rooms for every physical location that has never had any.
      // Clinics that existed before rooms got theirs from the migration.
      const roomless = await tx.clinicLocation.findMany({
        where: { organizationId, type: "PHYSICAL", deletedAt: null, rooms: { none: {} } },
        orderBy: { id: "asc" },
        select: { id: true },
      });
      for (const { id: roomLocationId } of roomless) {
        for (const room of STARTER_ROOMS) {
          const row = await tx.clinicRoom.create({ data: { ...room, organizationId, locationId: roomLocationId } });
          await auditScheduling("ClinicRoom", row.id, "Clinic Admin", { locationId: roomLocationId, ...room, isActive: true });
        }
      }

      // Weekly provider hours, added only while the provider has no rules at
      // all, so hours changed later in the app are left alone.
      const expandHours = (hours: SeedHours[]) =>
        hours.flatMap(({ location, days, startTimeLocal, endTimeLocal }) =>
          days.map((dayOfWeek) => ({
            locationId: getOrThrow(locationIds, location),
            dayOfWeek,
            startTimeLocal,
            endTimeLocal,
            slotDurationMinutes: SLOT_MINUTES,
          })),
        );

      // A database seeded before the second location: if Dr. Patel's rules are
      // still exactly the original ones, retire them so the new ones apply.
      const patelRules = await tx.providerScheduleRule.findMany({ where: { organizationId, providerId } });
      const ruleKey = (rule: ReturnType<typeof expandHours>[number]) =>
        [rule.locationId, rule.dayOfWeek, rule.startTimeLocal, rule.endTimeLocal, rule.slotDurationMinutes].join("|");
      const originalKeys = new Set(expandHours(PATEL_ORIGINAL_HOURS).map(ruleKey));
      const replaceOriginal =
        patelRules.length === originalKeys.size &&
        patelRules.every((rule) => rule.isActive && !rule.deletedAt && originalKeys.has(ruleKey(rule)));
      if (replaceOriginal) {
        const deletedAt = new Date();
        for (const { id } of patelRules) {
          await tx.providerScheduleRule.update({
            where: { organizationId_id: { organizationId, id } },
            data: { deletedAt },
          });
          await auditScheduling(
            "ProviderScheduleRule",
            id,
            "Clinic Admin",
            { deletedAt: deletedAt.toISOString() },
            { deletedAt: null },
          );
        }
      }

      for (const { id: ruleProviderId, hours, replace } of [
        { id: providerId, hours: PATEL_HOURS, replace: replaceOriginal },
        { id: secondProviderId, hours: CHEN_HOURS, replace: false },
      ]) {
        const count = await tx.providerScheduleRule.count({ where: { organizationId, providerId: ruleProviderId } });
        if (count > 0 && !replace) continue;
        for (const rule of expandHours(hours)) {
          const row = await tx.providerScheduleRule.create({
            data: { ...rule, organizationId, providerId: ruleProviderId },
          });
          await auditScheduling("ProviderScheduleRule", row.id, "Clinic Admin", { providerId: ruleProviderId, ...rule });
        }
      }

      // Sample appointments, booked by the Receptionist and added only while
      // the patient has none, so a run on a later day adds nothing.
      const receptionistId = getOrThrow(userIds, "Receptionist");
      for (const [fullName, sample] of Object.entries(APPOINTMENTS)) {
        const { dayOffset, time, checkedInTime, linkSignedEncounter, ...details } = sample;
        const [firstName, lastName] = fullName.split(" ");
        const patient = await tx.patient.findFirst({
          where: { organizationId, firstName, lastName, deletedAt: null },
          orderBy: { mrn: "asc" },
          select: { id: true },
        });
        if (!patient) {
          console.log(`Skipped the sample appointment for ${fullName}: no such patient.`);
          continue;
        }
        const scope = { organizationId, patientId: patient.id };
        if ((await tx.appointment.count({ where: scope })) > 0) continue;

        const encounter = linkSignedEncounter
          ? await tx.encounter.findFirstOrThrow({
              where: { ...scope, status: { in: ["SIGNED", "AMENDED"] } },
              orderBy: { encounterDate: "asc" },
              select: { id: true },
            })
          : null;
        const startTime = clinicTime(dayOffset, time, timezone);
        const room = details.roomNumber
          ? await tx.clinicRoom.findFirst({
              where: { organizationId, locationId, name: details.roomNumber, isActive: true, deletedAt: null },
              select: { id: true },
            })
          : null;
        const row = await tx.appointment.create({
          data: {
            ...details,
            roomId: room?.id ?? null,
            ...scope,
            locationId,
            providerId,
            startTime,
            endTime: new Date(startTime.getTime() + details.durationMinutes * 60_000),
            checkedInAt: checkedInTime ? clinicTime(dayOffset, checkedInTime, timezone) : null,
            // The front desk clears a patient at check-in.
            ...(checkedInTime
              ? {
                  eligibilityStatus: "VERIFIED" as const,
                  eligibilityCheckedAt: clinicTime(dayOffset, checkedInTime, timezone),
                  eligibilityCheckedByUserId: receptionistId,
                }
              : {}),
            encounterId: encounter?.id ?? null,
            createdByUserId: receptionistId,
          },
        });
        await auditScheduling("Appointment", row.id, "Receptionist", {
          patientId: patient.id,
          providerId,
          locationId,
          startTime: row.startTime.toISOString(),
          endTime: row.endTime.toISOString(),
          visitType: row.visitType,
          status: row.status,
          checkedInAt: row.checkedInAt?.toISOString() ?? null,
          eligibilityStatus: row.eligibilityStatus,
          encounterId: row.encounterId,
        });
      }

      // Sample nurse task, added only while the clinic has no tasks and the
      // note is still a draft.
      const taskNote = await tx.encounter.findFirst({
        where: { organizationId, encounterDate: SAMPLE_TASK.encounterDate, status: "DRAFT", deletedAt: null, patient: SAMPLE_TASK.patient },
        select: { id: true, patientId: true },
      });
      if (taskNote && (await tx.encounterTask.count({ where: { organizationId } })) === 0) {
        const nurseId = getOrThrow(userIds, "Nurse");
        const task = {
          ...SAMPLE_TASK.data,
          encounterId: taskNote.id,
          patientId: taskNote.patientId,
          orderedByUserId: providerId,
          assignedNurseId: nurseId,
        };
        const row = await tx.encounterTask.create({ data: { ...task, organizationId } });
        await auditScheduling("EncounterTask", row.id, "Provider", { ...task, status: row.status });
      }

      // Sample payments, added only while the clinic has none. The link's token
      // is random and is never written to the audit log.
      const payer = await tx.patient.findFirst({
        where: { organizationId, ...SAMPLE_TASK.patient, deletedAt: null },
        orderBy: { mrn: "asc" },
        select: { id: true },
      });
      if (payer && (await tx.frontDeskPayment.count({ where: { organizationId } })) === 0) {
        const patientId = payer.id;
        const visit = await tx.appointment.findFirst({
          where: { organizationId, patientId, checkedInAt: { not: null }, deletedAt: null },
          orderBy: { startTime: "asc" },
          select: { id: true, checkedInAt: true },
        });
        if (visit) {
          const copay = { ...SAMPLE_COPAY, patientId, appointmentId: visit.id };
          const row = await tx.frontDeskPayment.create({
            data: { ...copay, organizationId, paidAt: visit.checkedInAt, recordedByUserId: receptionistId },
          });
          await auditScheduling("FrontDeskPayment", row.id, "Receptionist", {
            ...copay,
            paidAt: row.paidAt?.toISOString() ?? null,
          });
        }

        const { days, time, appointment, payment } = SAMPLE_TELEHEALTH;
        const offset = [7, 8, 9].find((ahead) => {
          const localDate = localDateTimeIn(timezone, clinicTime(ahead, time, timezone)).slice(0, 10);
          const weekday = new Date(`${localDate}T00:00:00Z`).getUTCDay();
          return days.some((day) => day === weekday);
        })!;
        const startTime = clinicTime(offset, time, timezone);
        const endTime = new Date(startTime.getTime() + appointment.durationMinutes * 60_000);
        const taken = await tx.appointment.count({
          where: {
            organizationId,
            deletedAt: null,
            status: { notIn: ["CANCELLED", "NO_SHOW"] },
            OR: [{ providerId: secondProviderId }, { patientId }],
            startTime: { lt: endTime },
            endTime: { gt: startTime },
          },
        });
        if (taken > 0) {
          console.log("Skipped the sample telehealth visit: its time is already booked.");
        } else {
          const booking = { ...appointment, patientId, providerId: secondProviderId, locationId: telehealthId };
          const row = await tx.appointment.create({
            data: {
              ...booking,
              organizationId,
              startTime,
              endTime,
              eligibilityStatus: "VERIFIED",
              eligibilityCheckedAt: new Date(),
              eligibilityCheckedByUserId: receptionistId,
              createdByUserId: receptionistId,
            },
          });
          await auditScheduling("Appointment", row.id, "Receptionist", {
            ...booking,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
          });
          const link = { ...payment, patientId, appointmentId: row.id };
          const { id } = await tx.frontDeskPayment.create({
            data: {
              ...link,
              organizationId,
              paymentLinkToken: randomBytes(32).toString("base64url"),
              paymentLinkExpiresAt: startTime,
              recordedByUserId: receptionistId,
            },
          });
          await auditScheduling("FrontDeskPayment", id, "Receptionist", {
            ...link,
            paymentLinkExpiresAt: startTime.toISOString(),
          });
        }
      }

      // Fee schedule. A code already present in any form, even inactive or
      // deleted, is skipped, so fees changed later in the app are left alone.
      const billerId = getOrThrow(userIds, "Biller");
      const auditBilling = (action: "CREATE" | "UPDATE", resourceType: string, resourceId: string, changes: Prisma.InputJsonObject) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: billerId,
            actorRole: "Biller",
            action,
            resourceType,
            resourceId,
            userAgent: "prisma-seed",
            changes,
          },
        });

      for (const fee of FEE_SCHEDULE) {
        const found = await tx.feeScheduleItem.count({ where: { organizationId, cptCode: fee.cptCode, modifier: null } });
        if (found > 0) continue;
        const row = await tx.feeScheduleItem.create({ data: { ...fee, organizationId } });
        await auditBilling("CREATE", "FeeScheduleItem", row.id, { before: null, after: { ...fee, modifier: null } });
      }

      // Sample claim, added only while the encounter has no claim of any kind.
      const [claimFirstName, claimLastName] = SAMPLE_CLAIM.patient.split(" ");
      const billed = await tx.encounter.findFirst({
        where: {
          organizationId,
          encounterDate: SAMPLE_CLAIM.encounterDate,
          status: { in: ["SIGNED", "AMENDED"] },
          patient: { firstName: claimFirstName, lastName: claimLastName },
        },
        include: {
          diagnoses: { where: { deletedAt: null }, orderBy: { sequence: "asc" } },
          procedures: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } },
          patient: { include: { insurances: { where: { deletedAt: null, isActive: true } } } },
          superbills: { select: { id: true } },
        },
      });
      if (!billed) {
        console.log("Skipped the sample claim: its signed encounter was not found.");
      } else if (billed.superbills.length === 0) {
        const primary = billed.patient.insurances.find((policy) => policy.priority === "PRIMARY");
        const secondary = billed.patient.insurances.find((policy) => policy.priority === "SECONDARY");
        if (!primary) throw new Error("The sample claim needs a primary policy.");

        const { lastValue } = await tx.organizationSequence.upsert({
          where: { organizationId_key: { organizationId, key: "CLM" } },
          create: { organizationId, key: "CLM", lastValue: 1001 },
          update: { lastValue: { increment: 1 } },
        });

        // Highest-priced service first, as listed in the encounter seed.
        const codeOrder = ["99214", "20610", "J3301"];
        const procedures = [...billed.procedures].sort((a, b) => codeOrder.indexOf(a.cptCode) - codeOrder.indexOf(b.cptCode));
        const lines = [];
        for (const [index, procedure] of procedures.entries()) {
          const fee = await tx.feeScheduleItem.findFirstOrThrow({
            where: { organizationId, cptCode: procedure.cptCode, modifier: null, isActive: true, deletedAt: null },
          });
          lines.push({
            sequence: index + 1,
            cptCode: procedure.cptCode,
            modifier: procedure.modifier,
            description: procedure.description,
            diagnosisPointers: procedure.linkedDiagnosisSequence,
            units: procedure.units,
            unitChargeCents: fee.standardFeeCents,
            lineTotalCents: procedure.units * fee.standardFeeCents,
          });
        }
        const diagnoses = billed.diagnoses.map(({ sequence, icd10Code, description }) => ({ sequence, icd10Code, description }));

        const claim = await tx.superbill.create({
          data: {
            organizationId,
            claimNumber: `CLM-${String(lastValue).padStart(6, "0")}`,
            encounterId: billed.id,
            patientId: billed.patientId,
            providerId: billed.providerId,
            locationId: billed.locationId,
            primaryInsuranceId: primary.id,
            secondaryInsuranceId: secondary?.id ?? null,
            payerNameSnapshot: primary.payerName,
            memberIdSnapshot: primary.memberId,
            placeOfServiceCode: SAMPLE_CLAIM.placeOfServiceCode,
            notes: SAMPLE_CLAIM.notes,
            createdByUserId: billerId,
            // organizationId comes from the claim through the composite FK.
            diagnoses: { create: diagnoses },
            lineItems: { create: lines },
          },
        });
        await auditBilling("CREATE", "Superbill", claim.id, {
          before: null,
          after: {
            claimNumber: claim.claimNumber,
            encounterId: billed.id,
            patientId: billed.patientId,
            status: "DRAFT",
            diagnoses: diagnoses.map((d) => d.icd10Code),
            lineItems: lines.map((l) => ({ cptCode: l.cptCode, modifier: l.modifier, units: l.units, lineTotalCents: l.lineTotalCents })),
          },
        });

        // The database sets the totals, so only status fields are written here.
        const setStatus = async (
          before: Prisma.InputJsonObject & { status: string },
          data: { status: "READY_TO_SUBMIT" | "SUBMITTED" | "ACCEPTED" | "PARTIALLY_PAID"; submittedAt?: Date },
        ) => {
          await tx.superbill.update({ where: { organizationId_id: { organizationId, id: claim.id } }, data });
          await auditBilling("UPDATE", "Superbill", claim.id, {
            before,
            after: { status: data.status, ...(data.submittedAt && { submittedAt: data.submittedAt.toISOString() }) },
          });
        };
        await setStatus({ status: "DRAFT" }, { status: "READY_TO_SUBMIT" });
        await setStatus({ status: "READY_TO_SUBMIT", submittedAt: null }, { status: "SUBMITTED", submittedAt: SAMPLE_CLAIM.submittedAt });
        await setStatus({ status: "SUBMITTED" }, { status: "ACCEPTED" });
        for (const entry of SAMPLE_CLAIM.transactions) {
          const row = await tx.billingTransaction.create({
            data: { ...entry, organizationId, superbillId: claim.id, recordedByUserId: billerId },
          });
          await auditBilling("CREATE", "BillingTransaction", row.id, {
            before: null,
            after: {
              superbillId: claim.id,
              source: entry.source,
              type: entry.type,
              amountCents: entry.amountCents,
              referenceNumber: entry.referenceNumber,
            },
          });
        }
        await setStatus({ status: "ACCEPTED" }, { status: "PARTIALLY_PAID" });
      }

      // Sample lab orders, added only while the patient has no lab orders.
      const auditLab = (action: "CREATE" | "UPDATE", resourceType: string, resourceId: string, changes: Prisma.InputJsonObject) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: providerId,
            actorRole: "Provider",
            action,
            resourceType,
            resourceId,
            userAgent: "prisma-seed",
            changes,
          },
        });

      for (const [fullName, sample] of Object.entries(LAB_ORDERS)) {
        const [firstName, lastName] = fullName.split(" ");
        const encounter = await tx.encounter.findFirst({
          where: { organizationId, encounterDate: sample.encounterDate, deletedAt: null, patient: { firstName, lastName } },
          select: { id: true, patientId: true },
        });
        if (!encounter) {
          console.log(`Skipped the sample lab order for ${fullName}: the sample visit was not found.`);
          continue;
        }
        const { patientId } = encounter;
        if ((await tx.labOrder.count({ where: { organizationId, patientId } })) > 0) continue;

        const { lastValue } = await tx.organizationSequence.upsert({
          where: { organizationId_key: { organizationId, key: "LAB" } },
          create: { organizationId, key: "LAB", lastValue: 1001 },
          update: { lastValue: { increment: 1 } },
        });
        const { performingLabName, priority, clinicalNotes, orderedAt, collectedAt, resultedAt, review } = sample;
        const order = await tx.labOrder.create({
          data: {
            organizationId,
            orderNumber: `LAB-${String(lastValue).padStart(6, "0")}`,
            patientId,
            encounterId: encounter.id,
            orderingProviderId: providerId,
            locationId,
            performingLabName,
            priority,
            clinicalNotes,
            createdByUserId: providerId,
          },
        });
        const testIds: string[] = [];
        for (const { testCode, cptCode, testName, icd10Codes, specimenType } of sample.tests) {
          const { id } = await tx.labOrderTest.create({
            data: { testCode, cptCode, testName, icd10Codes, specimenType, organizationId, labOrderId: order.id },
          });
          testIds.push(id);
        }
        await auditLab("CREATE", "LabOrder", order.id, {
          before: null,
          after: {
            orderNumber: order.orderNumber,
            patientId,
            encounterId: encounter.id,
            performingLabName,
            priority,
            status: "DRAFT",
            tests: sample.tests.map((test) => test.testName),
          },
        });

        const updateOrder = async (
          before: Prisma.InputJsonObject & { status: string },
          data: Pick<
            Prisma.LabOrderUncheckedUpdateInput,
            "status" | "orderedAt" | "collectedAt" | "reviewedAt" | "reviewedByUserId" | "reviewNotes"
          >,
        ) => {
          await tx.labOrder.update({ where: { organizationId_id: { organizationId, id: order.id } }, data });
          // JSON round trip turns dates into ISO strings.
          await auditLab("UPDATE", "LabOrder", order.id, { before, after: JSON.parse(JSON.stringify(data)) });
        };
        await updateOrder({ status: "DRAFT", orderedAt: null }, { status: "ORDERED", orderedAt });
        await updateOrder({ status: "ORDERED", collectedAt: null }, { status: "SPECIMEN_COLLECTED", collectedAt });
        for (const [index, { analytes }] of sample.tests.entries()) {
          for (const analyte of analytes) {
            const row = await tx.labResultItem.create({
              data: {
                ...analyte,
                organizationId,
                labOrderId: order.id,
                labOrderTestId: testIds[index],
                resultedAt,
                recordedByUserId: providerId,
              },
            });
            await auditLab("CREATE", "LabResultItem", row.id, {
              before: null,
              after: {
                labOrderId: order.id,
                analyteName: row.analyteName,
                resultValue: row.resultValue,
                unit: row.unit,
                abnormalFlag: row.abnormalFlag,
              },
            });
          }
        }
        await updateOrder({ status: "SPECIMEN_COLLECTED" }, { status: "FINAL_RESULTS" });
        if (review) {
          await updateOrder(
            { status: "FINAL_RESULTS", reviewedAt: null, reviewedByUserId: null, reviewNotes: null },
            { status: "REVIEWED", ...review, reviewedByUserId: providerId },
          );
        }
      }

      // Sample prescriptions, added only while the patient has none.
      const auditRx = (action: "CREATE" | "UPDATE", resourceId: string, changes: Prisma.InputJsonObject) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: providerId,
            actorRole: "Provider",
            action,
            resourceType: "Prescription",
            resourceId,
            userAgent: "prisma-seed",
            changes,
          },
        });

      for (const [fullName, sample] of Object.entries(PRESCRIPTIONS)) {
        const [firstName, lastName] = fullName.split(" ");
        const encounter = await tx.encounter.findFirst({
          where: { organizationId, encounterDate: sample.encounterDate, deletedAt: null, patient: { firstName, lastName } },
          select: {
            id: true,
            patientId: true,
            patient: {
              select: {
                preferredPharmacyName: true,
                preferredPharmacyNcpdpId: true,
                preferredPharmacyPhone: true,
                preferredPharmacyAddress: true,
              },
            },
          },
        });
        if (!encounter) {
          console.log(`Skipped the sample prescription for ${fullName}: the sample visit was not found.`);
          continue;
        }
        const { patientId, patient } = encounter;
        if ((await tx.prescription.count({ where: { organizationId, patientId } })) > 0) continue;

        const { rx, signed } = sample;
        const medication = signed
          ? await tx.patientMedication.findFirst({
              where: { organizationId, patientId, rxNormCode: rx.rxNormCode, status: "ACTIVE", deletedAt: null },
              select: { id: true },
            })
          : null;
        if (signed && !medication) {
          console.log(`Skipped the sample prescription for ${fullName}: the medication is no longer active.`);
          continue;
        }

        const { lastValue } = await tx.organizationSequence.upsert({
          where: { organizationId_key: { organizationId, key: "RX" } },
          create: { organizationId, key: "RX", lastValue: 1001 },
          update: { lastValue: { increment: 1 } },
        });
        const prescription = await tx.prescription.create({
          data: {
            ...rx,
            organizationId,
            rxNumber: `RX-${String(lastValue).padStart(6, "0")}`,
            patientId,
            encounterId: encounter.id,
            prescriberId: providerId,
            locationId,
            pharmacyName: patient.preferredPharmacyName,
            pharmacyNcpdpId: patient.preferredPharmacyNcpdpId,
            pharmacyPhone: patient.preferredPharmacyPhone,
            pharmacyAddress: patient.preferredPharmacyAddress,
            createdByUserId: providerId,
          },
        });
        await auditRx("CREATE", prescription.id, {
          before: null,
          after: {
            rxNumber: prescription.rxNumber,
            patientId,
            encounterId: encounter.id,
            medicationName: prescription.medicationName,
            sig: prescription.sig,
            quantity: Number(prescription.quantity),
            refills: prescription.refills,
            pharmacyName: prescription.pharmacyName,
            status: "DRAFT",
          },
        });
        if (!signed || !medication) continue;

        const updateRx = async (
          before: Prisma.InputJsonObject & { status: string },
          data: Pick<
            Prisma.PrescriptionUncheckedUpdateInput,
            "status" | "signedAt" | "signedByUserId" | "patientMedicationId" | "pharmacyAcceptedAt"
          >,
        ) => {
          await tx.prescription.update({ where: { organizationId_id: { organizationId, id: prescription.id } }, data });
          // JSON round trip turns dates into ISO strings.
          await auditRx("UPDATE", prescription.id, { before, after: JSON.parse(JSON.stringify(data)) });
        };
        await updateRx(
          { status: "DRAFT", signedAt: null, signedByUserId: null, patientMedicationId: null },
          { status: "SIGNED_SENT", signedAt: signed.signedAt, signedByUserId: providerId, patientMedicationId: medication.id },
        );
        await updateRx(
          { status: "SIGNED_SENT", pharmacyAcceptedAt: null },
          { status: "PHARMACY_ACCEPTED", pharmacyAcceptedAt: signed.pharmacyAcceptedAt },
        );
      }

      // Sample prior authorizations, added only while the patient has none.
      const auditPriorAuth = (action: "CREATE" | "UPDATE", resourceId: string, changes: Prisma.InputJsonObject) =>
        tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: providerId,
            actorRole: "Provider",
            action,
            resourceType: "PriorAuthorization",
            resourceId,
            userAgent: "prisma-seed",
            changes,
          },
        });

      for (const [fullName, { request, submitted, approved }] of Object.entries(PRIOR_AUTHORIZATIONS)) {
        const [firstName, lastName] = fullName.split(" ");
        const patient = await tx.patient.findFirst({
          where: { organizationId, firstName, lastName, deletedAt: null },
          select: {
            id: true,
            insurances: {
              where: { priority: "PRIMARY", isActive: true, deletedAt: null },
              select: { id: true, payerName: true },
            },
          },
        });
        const policy = patient?.insurances[0];
        if (!patient || !policy) {
          console.log(`Skipped the sample prior authorization for ${fullName}: no patient with active primary insurance.`);
          continue;
        }
        if ((await tx.priorAuthorization.count({ where: { organizationId, patientId: patient.id } })) > 0) continue;

        const priorAuth = await tx.priorAuthorization.create({
          data: {
            ...request,
            organizationId,
            patientId: patient.id,
            patientInsuranceId: policy.id,
            payerNameSnapshot: policy.payerName,
            orderingProviderId: providerId,
            createdByUserId: providerId,
          },
        });
        await auditPriorAuth("CREATE", priorAuth.id, {
          before: null,
          after: {
            ...request,
            patientId: patient.id,
            patientInsuranceId: policy.id,
            payerNameSnapshot: policy.payerName,
            orderingProviderId: providerId,
            status: "DRAFT",
          },
        });

        const updatePriorAuth = async (
          before: Prisma.InputJsonObject & { status: string },
          data: Prisma.PriorAuthorizationUncheckedUpdateInput,
        ) => {
          await tx.priorAuthorization.update({ where: { organizationId_id: { organizationId, id: priorAuth.id } }, data });
          // JSON round trip turns dates into ISO strings.
          await auditPriorAuth("UPDATE", priorAuth.id, { before, after: JSON.parse(JSON.stringify(data)) });
        };
        await updatePriorAuth(
          { status: "DRAFT", submittedAt: null, referenceNumber: null },
          { status: "SUBMITTED", ...submitted },
        );
        if (approved) {
          await updatePriorAuth(
            {
              status: "SUBMITTED",
              authNumber: null,
              decisionDate: null,
              effectiveDate: null,
              expirationDate: null,
              approvedUnits: null,
            },
            { status: "APPROVED", ...approved },
          );
        }
      }

      // Sample document, added only while the patient has none.
      const documentPatient = await tx.patient.findFirst({
        where: { organizationId, ...SAMPLE_DOCUMENT.patient, deletedAt: null },
        select: { id: true },
      });
      if (!documentPatient) {
        console.log("Skipped the sample document: the patient was not found.");
      } else if ((await tx.patientDocument.count({ where: { organizationId, patientId: documentPatient.id } })) === 0) {
        const uploadedByUserId = getOrThrow(userIds, "Receptionist");
        const document = await tx.patientDocument.create({
          data: {
            ...SAMPLE_DOCUMENT.data,
            organizationId,
            patientId: documentPatient.id,
            fileSizeBytes: placeholderPdf(SAMPLE_DOCUMENT.lines).length,
            storageKey: `${organizationId}/${documentPatient.id}/${randomUUID()}.pdf`,
            uploadedByUserId,
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: uploadedByUserId,
            actorRole: "Receptionist",
            action: "CREATE",
            resourceType: "PatientDocument",
            resourceId: document.id,
            userAgent: "prisma-seed",
            changes: {
              before: null,
              after: {
                patientId: document.patientId,
                title: document.title,
                category: document.category,
                documentDate: document.documentDate.toISOString(),
                fileName: document.fileName,
                mimeType: document.mimeType,
                fileSizeBytes: document.fileSizeBytes,
              },
            },
          },
        });
      }
      const sampleDocument = await tx.patientDocument.findFirst({
        where: {
          organizationId,
          fileName: SAMPLE_DOCUMENT.data.fileName,
          title: SAMPLE_DOCUMENT.data.title,
          fileSizeBytes: placeholderPdf(SAMPLE_DOCUMENT.lines).length,
        },
        orderBy: { createdAt: "asc" },
        select: { storageKey: true },
      });

      const where = { organizationId };
      const counts = {
        platformAdmins: await tx.user.count({ where: { isPlatformAdmin: true } }),
        organizations: await tx.organization.count({ where: { id: organizationId } }),
        locations: await tx.clinicLocation.count({ where }),
        permissions: await tx.permission.count({ where }),
        roles: await tx.role.count({ where }),
        rolePermissions: await tx.rolePermission.count({ where }),
        users: await tx.user.count({ where }),
        overrides: await tx.userPermissionOverride.count({ where }),
        patients: await tx.patient.count({ where }),
        patientInsurances: await tx.patientInsurance.count({ where }),
        patientAllergies: await tx.patientAllergy.count({ where }),
        patientsNkda: await tx.patient.count({ where: { organizationId, nkdaRecordedAt: { not: null } } }),
        patientProblems: await tx.patientProblem.count({ where }),
        patientMedications: await tx.patientMedication.count({ where }),
        patientVitals: await tx.patientVital.count({ where }),
        encounters: await tx.encounter.count({ where }),
        encounterDiagnoses: await tx.encounterDiagnosis.count({ where }),
        encounterProcedures: await tx.encounterProcedure.count({ where }),
        clinicLocationHours: await tx.clinicLocationHours.count({ where }),
        userLocationAccess: await tx.userLocationAccess.count({ where }),
        providerScheduleRules: await tx.providerScheduleRule.count({ where }),
        clinicRooms: await tx.clinicRoom.count({ where }),
        appointments: await tx.appointment.count({ where }),
        encounterTasks: await tx.encounterTask.count({ where }),
        frontDeskPayments: await tx.frontDeskPayment.count({ where }),
        feeScheduleItems: await tx.feeScheduleItem.count({ where }),
        superbills: await tx.superbill.count({ where }),
        superbillDiagnoses: await tx.superbillDiagnosis.count({ where }),
        superbillLineItems: await tx.superbillLineItem.count({ where }),
        billingTransactions: await tx.billingTransaction.count({ where }),
        labOrders: await tx.labOrder.count({ where }),
        labOrderTests: await tx.labOrderTest.count({ where }),
        labResultItems: await tx.labResultItem.count({ where }),
        prescriptions: await tx.prescription.count({ where }),
        priorAuthorizations: await tx.priorAuthorization.count({ where }),
        patientDocuments: await tx.patientDocument.count({ where }),
        auditLogs: await tx.auditLog.count({ where }),
      };
      return { counts, sampleStorageKey: sampleDocument?.storageKey };
    },
    { timeout: 30_000 },
  );
}

async function main() {
  // UTC session, as in src/lib/prisma.ts, so that times are stored correctly.
  const adapter = new PrismaPg({ connectionString: getLocalDatabaseUrl(), options: "-c timezone=UTC" });
  const prisma = new PrismaClient({ adapter });
  try {
    const { counts, sampleStorageKey } = await seed(prisma);
    // After the commit, so a failed seed leaves no stray file.
    if (sampleStorageKey) await writeSampleFile(sampleStorageKey);
    console.log(`Seeded ${ORGANIZATION.name}. Row counts:`);
    console.table(counts);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

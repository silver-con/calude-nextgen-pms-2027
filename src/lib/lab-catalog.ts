// Quick-add panels for common US primary care labs, with the analytes and
// units labs usually report. LOINC codes were checked against the NLM LOINC
// lookup. Reference ranges are left out: they differ by lab, age and sex.
export type CatalogAnalyte = { analyteName: string; loincCode: string; unit: string };

export type CatalogPanel = {
  /** Short text for the quick-add chip. */
  chip: string;
  /** LOINC. Also how a saved test is matched to its analytes. */
  testCode: string;
  cptCode: string;
  testName: string;
  specimenType: string;
  analytes: CatalogAnalyte[];
};

const analyte = (analyteName: string, loincCode: string, unit = ""): CatalogAnalyte => ({ analyteName, loincCode, unit });

export const LAB_CATALOG: CatalogPanel[] = [
  {
    chip: "CBC with Diff",
    testCode: "57021-8",
    cptCode: "85025",
    testName: "CBC with Differential",
    specimenType: "Whole Blood",
    analytes: [
      analyte("WBC", "6690-2", "10*3/uL"),
      analyte("RBC", "789-8", "10*6/uL"),
      analyte("Hemoglobin", "718-7", "g/dL"),
      analyte("Hematocrit", "4544-3", "%"),
      analyte("MCV", "787-2", "fL"),
      analyte("MCH", "785-6", "pg"),
      analyte("MCHC", "786-4", "g/dL"),
      analyte("RDW", "788-0", "%"),
      analyte("Platelets", "777-3", "10*3/uL"),
      analyte("Neutrophils", "770-8", "%"),
      analyte("Lymphocytes", "736-9", "%"),
      analyte("Monocytes", "5905-5", "%"),
      analyte("Eosinophils", "713-8", "%"),
      analyte("Basophils", "706-2", "%"),
    ],
  },
  {
    chip: "CMP",
    testCode: "24323-8",
    cptCode: "80053",
    testName: "Comprehensive Metabolic Panel",
    specimenType: "Serum",
    analytes: [
      analyte("Glucose", "2345-7", "mg/dL"),
      analyte("BUN", "3094-0", "mg/dL"),
      analyte("Creatinine", "2160-0", "mg/dL"),
      analyte("eGFR", "98979-8", "mL/min/1.73 m2"),
      analyte("Sodium", "2951-2", "mmol/L"),
      analyte("Potassium", "2823-3", "mmol/L"),
      analyte("Chloride", "2075-0", "mmol/L"),
      analyte("Carbon Dioxide", "2028-9", "mmol/L"),
      analyte("Calcium", "17861-6", "mg/dL"),
      analyte("Total Protein", "2885-2", "g/dL"),
      analyte("Albumin", "1751-7", "g/dL"),
      analyte("Total Bilirubin", "1975-2", "mg/dL"),
      analyte("Alkaline Phosphatase", "6768-6", "U/L"),
      analyte("AST", "1920-8", "U/L"),
      analyte("ALT", "1742-6", "U/L"),
    ],
  },
  {
    chip: "Lipid Panel",
    testCode: "24331-1",
    cptCode: "80061",
    testName: "Lipid Panel",
    specimenType: "Serum",
    analytes: [
      analyte("Total Cholesterol", "2093-3", "mg/dL"),
      analyte("Triglycerides", "2571-8", "mg/dL"),
      analyte("HDL Cholesterol", "2085-9", "mg/dL"),
      analyte("LDL Cholesterol", "13457-7", "mg/dL"),
    ],
  },
  {
    chip: "Hemoglobin A1c",
    testCode: "4548-4",
    cptCode: "83036",
    testName: "Hemoglobin A1c",
    specimenType: "Whole Blood",
    analytes: [analyte("Hemoglobin A1c", "4548-4", "%")],
  },
  {
    chip: "TSH",
    testCode: "3016-3",
    cptCode: "84443",
    testName: "Thyroid Stimulating Hormone (TSH)",
    specimenType: "Serum",
    analytes: [analyte("TSH", "3016-3", "uIU/mL")],
  },
  {
    chip: "Urinalysis",
    testCode: "24356-8",
    cptCode: "81001",
    testName: "Urinalysis with Microscopy",
    specimenType: "Urine",
    analytes: [
      analyte("Color", "5778-6"),
      analyte("Appearance", "5767-9"),
      analyte("Specific Gravity", "5811-5"),
      analyte("pH", "5803-2"),
      analyte("Protein", "20454-5"),
      analyte("Glucose", "25428-4"),
      analyte("Ketones", "2514-8"),
      analyte("Blood", "5794-3"),
      analyte("Bilirubin", "5770-3"),
      analyte("Nitrite", "5802-4"),
      analyte("Leukocyte Esterase", "5799-2"),
      analyte("WBC", "5821-4", "/HPF"),
      analyte("RBC", "13945-1", "/HPF"),
      analyte("Bacteria", "25145-4"),
    ],
  },
];

/** The analytes to list when results are entered. A custom test starts with one row named after it. */
export function expectedAnalytes(test: { testCode: string; testName: string }): CatalogAnalyte[] {
  return (
    LAB_CATALOG.find(({ testCode }) => testCode === test.testCode)?.analytes ?? [
      { analyteName: test.testName, loincCode: "", unit: "" },
    ]
  );
}

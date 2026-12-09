// Auto-generated from the owner PDF templates (pdfjs geometry capture).
// Do not edit by hand - regenerate with the pdf-extract-tool intake-gen/build-layout scripts.

export interface LayoutLine { x: number; y: number; w: number; h?: number }
export interface LayoutField { key: string; page: number; type?: string; lines: LayoutLine[] }
export interface ChoiceSlot { x: number; w: number }

export interface FormsLayout {
  intake: {
    pageCount: number;
    fields: LayoutField[];
    maritalStatusImmediate: { page: number; y: number; slots: ChoiceSlot[]; options: string[] };
  };
  consent: { pageCount: number; fields: LayoutField[] };
  soap: { pageCount: number; fields: LayoutField[] };
  plan: {
    pageCount: number;
    header: Record<string, LayoutLine>;
    cols: Record<string, { x: number; w: number }>;
    rowBottoms: number[];
    rowH: number;
    tickCenters: Record<string, number>;
    dateText: { x: number; w: number; size: number; dy: number };
    notes: { x: number; w: number; ys: number[]; size: number };
    sigCell: { x: number; w: number; h: number; dy: number };
  };
  /**
   * Measured by hand from AFTERCARE AGREEMENT.pdf rather than captured: the
   * form is one page of printed terms with blanks and four signature blocks,
   * so the positions below are where its printed labels end. Regenerating the
   * other four with the capture tool will not touch this section.
   */
  aftercare: { pageCount: number; fields: LayoutField[] };
}

export const FORMS_LAYOUT: FormsLayout = {
  "intake": {
    "pageCount": 5,
    "fields": [
      {
        "key": "clientName",
        "page": 1,
        "lines": [
          {
            "x": 65.1,
            "y": 648.8,
            "w": 299
          }
        ]
      },
      {
        "key": "intakeDate",
        "page": 1,
        "lines": [
          {
            "x": 390.7,
            "y": 648.8,
            "w": 167.9
          }
        ]
      },
      {
        "key": "dateOfBirth",
        "page": 1,
        "lines": [
          {
            "x": 71.1,
            "y": 629.8,
            "w": 157.7
          }
        ]
      },
      {
        "key": "age",
        "page": 1,
        "lines": [
          {
            "x": 257.8,
            "y": 629.8,
            "w": 54.2
          }
        ]
      },
      {
        "key": "gender",
        "page": 1,
        "lines": [
          {
            "x": 360.8,
            "y": 629.8,
            "w": 66.8
          }
        ]
      },
      {
        "key": "maritalStatus",
        "page": 1,
        "lines": [
          {
            "x": 494,
            "y": 629.8,
            "w": 65
          }
        ]
      },
      {
        "key": "placeOfResidence",
        "page": 1,
        "lines": [
          {
            "x": 122.2,
            "y": 616.8,
            "w": 162.3
          }
        ]
      },
      {
        "key": "postalAddress",
        "page": 1,
        "lines": [
          {
            "x": 355.5,
            "y": 616.8,
            "w": 201.4
          }
        ]
      },
      {
        "key": "phone",
        "page": 1,
        "lines": [
          {
            "x": 106.1,
            "y": 597.8,
            "w": 179.8
          }
        ]
      },
      {
        "key": "email",
        "page": 1,
        "lines": [
          {
            "x": 356,
            "y": 597.8,
            "w": 202.2
          }
        ]
      },
      {
        "key": "significantOther",
        "page": 1,
        "lines": [
          {
            "x": 113.1,
            "y": 585,
            "w": 238.1
          }
        ]
      },
      {
        "key": "relationship",
        "page": 1,
        "lines": [
          {
            "x": 429.9,
            "y": 585,
            "w": 128.8
          }
        ]
      },
      {
        "key": "soPostal",
        "page": 1,
        "lines": [
          {
            "x": 105.8,
            "y": 572,
            "w": 227
          }
        ]
      },
      {
        "key": "soPhone",
        "page": 1,
        "lines": [
          {
            "x": 399.9,
            "y": 572,
            "w": 158.9
          }
        ]
      },
      {
        "key": "referralSource",
        "page": 1,
        "lines": [
          {
            "x": 105.6,
            "y": 558.9,
            "w": 100.8
          }
        ]
      },
      {
        "key": "referralPhone",
        "page": 1,
        "lines": [
          {
            "x": 276.1,
            "y": 558.9,
            "w": 55.3
          }
        ]
      },
      {
        "key": "referralEmail",
        "page": 1,
        "lines": [
          {
            "x": 398.4,
            "y": 558.9,
            "w": 158.1
          }
        ]
      },
      {
        "key": "additionalContacts",
        "page": 1,
        "lines": [
          {
            "x": 190.1,
            "y": 540.1,
            "w": 367.1
          }
        ]
      },
      {
        "key": "longestSobriety",
        "page": 1,
        "lines": [
          {
            "x": 261.4,
            "y": 326.7,
            "w": 295.7
          }
        ]
      },
      {
        "key": "blackouts",
        "page": 1,
        "lines": [
          {
            "x": 83.3,
            "y": 288.9,
            "w": 39.1
          }
        ]
      },
      {
        "key": "dt",
        "page": 1,
        "lines": [
          {
            "x": 232,
            "y": 288.9,
            "w": 40.1
          }
        ]
      },
      {
        "key": "convulsions",
        "page": 1,
        "lines": [
          {
            "x": 331.5,
            "y": 288.9,
            "w": 27.2
          }
        ]
      },
      {
        "key": "hallucinations",
        "page": 1,
        "lines": [
          {
            "x": 425.1,
            "y": 288.9,
            "w": 22.5
          }
        ]
      },
      {
        "key": "memoryLoss",
        "page": 1,
        "lines": [
          {
            "x": 509.3,
            "y": 288.9,
            "w": 41.3
          }
        ]
      },
      {
        "key": "aaNa",
        "page": 1,
        "lines": [
          {
            "x": 73.7,
            "y": 251.1,
            "w": 481.9
          }
        ]
      },
      {
        "key": "psychotherapy",
        "page": 1,
        "lines": [
          {
            "x": 101.2,
            "y": 232.1,
            "w": 450.6
          }
        ]
      },
      {
        "key": "treatmentCentre",
        "page": 1,
        "lines": [
          {
            "x": 173,
            "y": 219.1,
            "w": 380.2
          }
        ]
      },
      {
        "key": "otherCounselling",
        "page": 1,
        "lines": [
          {
            "x": 353.9,
            "y": 200.3,
            "w": 204.7
          },
          {
            "x": 36,
            "y": 181.3,
            "w": 522.4
          }
        ]
      },
      {
        "key": "mentalHealthTreated",
        "page": 1,
        "lines": [
          {
            "x": 280.3,
            "y": 124.4,
            "w": 276.5
          }
        ]
      },
      {
        "key": "mentalHealthExpound",
        "page": 1,
        "lines": [
          {
            "x": 177.8,
            "y": 105.4,
            "w": 377.1
          },
          {
            "x": 36,
            "y": 86.6,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 73.6,
            "w": 522.4
          },
          {
            "x": 36,
            "y": 54.6,
            "w": 522.2
          }
        ]
      },
      {
        "key": "onMedications",
        "page": 2,
        "lines": [
          {
            "x": 298.7,
            "y": 692.6,
            "w": 143.9
          }
        ]
      },
      {
        "key": "medicationNames",
        "page": 2,
        "lines": [
          {
            "x": 36,
            "y": 660.8,
            "w": 521.1
          },
          {
            "x": 36,
            "y": 641.8,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 628.8,
            "w": 521.1
          }
        ]
      },
      {
        "key": "violenceHistory",
        "page": 2,
        "lines": [
          {
            "x": 209.4,
            "y": 609.8,
            "w": 346.6
          },
          {
            "x": 36,
            "y": 591,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 578,
            "w": 522.3
          }
        ]
      },
      {
        "key": "presentation",
        "page": 2,
        "lines": [
          {
            "x": 389.9,
            "y": 558.9,
            "w": 167.1
          },
          {
            "x": 36,
            "y": 540.1,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 527.1,
            "w": 522.2
          }
        ]
      },
      {
        "key": "clientPerception",
        "page": 2,
        "lines": [
          {
            "x": 362.2,
            "y": 508.1,
            "w": 193.8
          },
          {
            "x": 36,
            "y": 489.3,
            "w": 510
          },
          {
            "x": 36,
            "y": 470.3,
            "w": 522.4
          },
          {
            "x": 36,
            "y": 457.3,
            "w": 522.2
          }
        ]
      },
      {
        "key": "medicalIllness",
        "page": 2,
        "lines": [
          {
            "x": 328.4,
            "y": 400.5,
            "w": 228.4
          },
          {
            "x": 36,
            "y": 381.7,
            "w": 522.4
          },
          {
            "x": 36,
            "y": 368.7,
            "w": 522.2
          }
        ]
      },
      {
        "key": "hospRequired",
        "page": 2,
        "lines": [
          {
            "x": 161.3,
            "y": 349.7,
            "w": 56.1
          }
        ]
      },
      {
        "key": "hospWhen",
        "page": 2,
        "lines": [
          {
            "x": 252.3,
            "y": 349.7,
            "w": 117.5
          }
        ]
      },
      {
        "key": "hospWhere",
        "page": 2,
        "lines": [
          {
            "x": 407.8,
            "y": 349.7,
            "w": 147.4
          },
          {
            "x": 36,
            "y": 336.7,
            "w": 522.2
          }
        ]
      },
      {
        "key": "tbIllness",
        "page": 2,
        "lines": [
          {
            "x": 205.3,
            "y": 317.9,
            "w": 23.1
          }
        ]
      },
      {
        "key": "tbTreatment",
        "page": 2,
        "lines": [
          {
            "x": 402.3,
            "y": 317.9,
            "w": 120.3
          }
        ]
      },
      {
        "key": "allergies",
        "page": 2,
        "lines": [
          {
            "x": 353,
            "y": 304.9,
            "w": 204.6
          },
          {
            "x": 36,
            "y": 291.9,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 273.1,
            "w": 522.2
          }
        ]
      },
      {
        "key": "eduPrimary",
        "page": 2,
        "lines": [
          {
            "x": 149.9,
            "y": 216.3,
            "w": 41.9
          }
        ]
      },
      {
        "key": "eduSecondary",
        "page": 2,
        "lines": [
          {
            "x": 240.8,
            "y": 216.3,
            "w": 51
          }
        ]
      },
      {
        "key": "eduCollege",
        "page": 2,
        "lines": [
          {
            "x": 370,
            "y": 216.3,
            "w": 51
          }
        ]
      },
      {
        "key": "eduDiploma",
        "page": 2,
        "lines": [
          {
            "x": 459.8,
            "y": 216.3,
            "w": 98.6
          }
        ]
      },
      {
        "key": "eduDegree",
        "page": 2,
        "lines": [
          {
            "x": 68.5,
            "y": 203.3,
            "w": 48.2
          }
        ]
      },
      {
        "key": "eduPostGrad",
        "page": 2,
        "lines": [
          {
            "x": 244.1,
            "y": 203.3,
            "w": 48.2
          }
        ]
      },
      {
        "key": "eduOther",
        "page": 2,
        "lines": [
          {
            "x": 346.4,
            "y": 203.3,
            "w": 212.8
          }
        ]
      },
      {
        "key": "schoolExperience",
        "page": 2,
        "lines": [
          {
            "x": 226.4,
            "y": 184.3,
            "w": 97.5
          }
        ]
      },
      {
        "key": "schoolExplain",
        "page": 2,
        "lines": [
          {
            "x": 359.3,
            "y": 184.3,
            "w": 192.7
          },
          {
            "x": 36,
            "y": 165.4,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 152.4,
            "w": 522.3
          }
        ]
      },
      {
        "key": "presentEmployment",
        "page": 2,
        "lines": [
          {
            "x": 187.6,
            "y": 95.6,
            "w": 364.9
          },
          {
            "x": 36,
            "y": 76.6,
            "w": 516.7
          }
        ]
      },
      {
        "key": "carerSatisfaction",
        "page": 3,
        "lines": [
          {
            "x": 220.3,
            "y": 692.6,
            "w": 66.7
          }
        ]
      },
      {
        "key": "carerExplain",
        "page": 3,
        "lines": [
          {
            "x": 319.9,
            "y": 692.6,
            "w": 234.2
          },
          {
            "x": 36,
            "y": 673.5,
            "w": 522.2
          }
        ]
      },
      {
        "key": "jobsLastFiveYears",
        "page": 3,
        "lines": [
          {
            "x": 248.6,
            "y": 660.8,
            "w": 308.7
          }
        ]
      },
      {
        "key": "fired",
        "page": 3,
        "lines": [
          {
            "x": 142.9,
            "y": 641.8,
            "w": 54.7
          }
        ]
      },
      {
        "key": "firedCircumstances",
        "page": 3,
        "lines": [
          {
            "x": 327.2,
            "y": 641.8,
            "w": 228.7
          },
          {
            "x": 36,
            "y": 622.8,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 609.8,
            "w": 521.2
          }
        ]
      },
      {
        "key": "alcoholJobLoss",
        "page": 3,
        "lines": [
          {
            "x": 269.6,
            "y": 591,
            "w": 47.4
          }
        ]
      },
      {
        "key": "alcoholExplain",
        "page": 3,
        "lines": [
          {
            "x": 374.9,
            "y": 591,
            "w": 180
          },
          {
            "x": 36,
            "y": 572,
            "w": 522.2
          },
          {
            "x": 36,
            "y": 558.9,
            "w": 520.2
          }
        ]
      },
      {
        "key": "arrested",
        "page": 3,
        "lines": [
          {
            "x": 158.3,
            "y": 502.1,
            "w": 29.2
          }
        ]
      },
      {
        "key": "arrestCount",
        "page": 3,
        "lines": [
          {
            "x": 310.7,
            "y": 502.1,
            "w": 29.2
          }
        ]
      },
      {
        "key": "arrestReason",
        "page": 3,
        "lines": [
          {
            "x": 416,
            "y": 502.1,
            "w": 140.5
          },
          {
            "x": 36,
            "y": 483.3,
            "w": 521.2
          }
        ]
      },
      {
        "key": "drugArrestYes",
        "page": 3,
        "lines": [
          {
            "x": 240.8,
            "y": 464.3,
            "w": 54.6
          }
        ]
      },
      {
        "key": "drugArrestExplain",
        "page": 3,
        "lines": [
          {
            "x": 353.5,
            "y": 464.3,
            "w": 198.8
          },
          {
            "x": 36,
            "y": 445.3,
            "w": 514.6
          }
        ]
      },
      {
        "key": "convicted",
        "page": 3,
        "lines": [
          {
            "x": 231,
            "y": 426.5,
            "w": 44.6
          }
        ]
      },
      {
        "key": "convictedWhy",
        "page": 3,
        "lines": [
          {
            "x": 36,
            "y": 407.5,
            "w": 514.6
          },
          {
            "x": 36,
            "y": 394.5,
            "w": 514.4
          }
        ]
      },
      {
        "key": "sexuallyActive",
        "page": 3,
        "lines": [
          {
            "x": 134.7,
            "y": 337.7,
            "w": 56
          }
        ]
      },
      {
        "key": "firstSexAge",
        "page": 3,
        "lines": [
          {
            "x": 387.7,
            "y": 337.7,
            "w": 169.2
          }
        ]
      },
      {
        "key": "sexualOrientation",
        "page": 3,
        "lines": [
          {
            "x": 112.3,
            "y": 318.7,
            "w": 444.8
          }
        ]
      },
      {
        "key": "riskySex",
        "page": 3,
        "lines": [
          {
            "x": 323.7,
            "y": 299.9,
            "w": 234.3
          }
        ]
      },
      {
        "key": "unprotectedSex",
        "page": 3,
        "lines": [
          {
            "x": 222.5,
            "y": 280.9,
            "w": 335.2
          }
        ]
      },
      {
        "key": "transactionalSex",
        "page": 3,
        "lines": [
          {
            "x": 359.4,
            "y": 267.9,
            "w": 154.8
          }
        ]
      },
      {
        "key": "stiYes",
        "page": 3,
        "lines": [
          {
            "x": 140.1,
            "y": 255.1,
            "w": 57.6
          }
        ]
      },
      {
        "key": "stiWhen",
        "page": 3,
        "lines": [
          {
            "x": 251.7,
            "y": 255.1,
            "w": 73.4
          }
        ]
      },
      {
        "key": "stiTreatment",
        "page": 3,
        "lines": [
          {
            "x": 464.1,
            "y": 255.1,
            "w": 95.4
          },
          {
            "x": 36,
            "y": 236.1,
            "w": 520.2
          }
        ]
      },
      {
        "key": "hivTested",
        "page": 3,
        "lines": [
          {
            "x": 212.1,
            "y": 217.1,
            "w": 58.8
          }
        ]
      },
      {
        "key": "hivTestedWhen",
        "page": 3,
        "lines": [
          {
            "x": 331.3,
            "y": 217.1,
            "w": 228
          }
        ]
      },
      {
        "key": "hivStatus",
        "page": 3,
        "lines": [
          {
            "x": 221.9,
            "y": 198.3,
            "w": 336.5
          }
        ]
      },
      {
        "key": "reproductiveHealth",
        "page": 3,
        "lines": [
          {
            "x": 278.5,
            "y": 185.3,
            "w": 280.6
          }
        ]
      },
      {
        "key": "rapeVictim",
        "page": 3,
        "lines": [
          {
            "x": 247.8,
            "y": 166.3,
            "w": 45.7
          }
        ]
      },
      {
        "key": "rapeWhen",
        "page": 3,
        "lines": [
          {
            "x": 349.9,
            "y": 166.3,
            "w": 208.8
          }
        ]
      },
      {
        "key": "rapeCircumstances",
        "page": 3,
        "lines": [
          {
            "x": 284.8,
            "y": 147.4,
            "w": 274.2
          },
          {
            "x": 36,
            "y": 128.4,
            "w": 523.2
          }
        ]
      },
      {
        "key": "sexualAttitudes",
        "page": 3,
        "lines": [
          {
            "x": 190,
            "y": 109.4,
            "w": 366.9
          },
          {
            "x": 36,
            "y": 90.6,
            "w": 522.4
          }
        ]
      },
      {
        "key": "birthOrder",
        "page": 4,
        "lines": [
          {
            "x": 112,
            "y": 407.1,
            "w": 446.5
          }
        ]
      },
      {
        "key": "siblingsInfo",
        "page": 4,
        "lines": [
          {
            "x": 295.5,
            "y": 388.1,
            "w": 259.6
          }
        ]
      },
      {
        "key": "mentalHealthFamily",
        "page": 4,
        "lines": [
          {
            "x": 347.5,
            "y": 375.3,
            "w": 206.5
          },
          {
            "x": 36,
            "y": 362.3,
            "w": 522.4
          }
        ]
      },
      {
        "key": "domesticViolenceFamily",
        "page": 4,
        "lines": [
          {
            "x": 309.1,
            "y": 343.3,
            "w": 247.8
          },
          {
            "x": 36,
            "y": 324.5,
            "w": 523.4
          }
        ]
      },
      {
        "key": "separationDetails",
        "page": 4,
        "lines": [
          {
            "x": 283.9,
            "y": 267.7,
            "w": 274.5
          },
          {
            "x": 36,
            "y": 248.7,
            "w": 519
          }
        ]
      },
      {
        "key": "boysCount",
        "page": 4,
        "lines": [
          {
            "x": 146.3,
            "y": 229.7,
            "w": 139.5
          }
        ]
      },
      {
        "key": "girlsCount",
        "page": 4,
        "lines": [
          {
            "x": 310.8,
            "y": 229.7,
            "w": 244.6
          }
        ]
      },
      {
        "key": "domesticViolenceHistory",
        "page": 4,
        "lines": [
          {
            "x": 305.1,
            "y": 210.7,
            "w": 250.5
          },
          {
            "x": 36,
            "y": 191.8,
            "w": 522.4
          }
        ]
      },
      {
        "key": "pastStressors",
        "page": 4,
        "lines": [
          {
            "x": 214.9,
            "y": 172.8,
            "w": 339.5
          },
          {
            "x": 36,
            "y": 153.8,
            "w": 522.2
          }
        ]
      },
      {
        "key": "counsellorName",
        "page": 5,
        "lines": [
          {
            "x": 112.7,
            "y": 275.9,
            "w": 230.7
          }
        ]
      },
      {
        "key": "counsellorDate",
        "page": 5,
        "lines": [
          {
            "x": 372.5,
            "y": 275.9,
            "w": 177.4
          }
        ]
      },
      {
        "key": "drug1Drug",
        "page": 1,
        "lines": [
          {
            "x": 39.6,
            "y": 443.9,
            "w": 77.6
          }
        ]
      },
      {
        "key": "drug1Mode",
        "page": 1,
        "lines": [
          {
            "x": 123.7,
            "y": 443.9,
            "w": 76.2
          }
        ]
      },
      {
        "key": "drug1FirstUsed",
        "page": 1,
        "lines": [
          {
            "x": 206.5,
            "y": 443.9,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug1Freq",
        "page": 1,
        "lines": [
          {
            "x": 287.5,
            "y": 443.9,
            "w": 95.6
          }
        ]
      },
      {
        "key": "drug1Qty",
        "page": 1,
        "lines": [
          {
            "x": 389.7,
            "y": 443.9,
            "w": 85.4
          }
        ]
      },
      {
        "key": "drug1LastUsed",
        "page": 1,
        "lines": [
          {
            "x": 481.6,
            "y": 443.9,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug2Drug",
        "page": 1,
        "lines": [
          {
            "x": 39.6,
            "y": 414,
            "w": 77.6
          }
        ]
      },
      {
        "key": "drug2Mode",
        "page": 1,
        "lines": [
          {
            "x": 123.7,
            "y": 414,
            "w": 76.2
          }
        ]
      },
      {
        "key": "drug2FirstUsed",
        "page": 1,
        "lines": [
          {
            "x": 206.5,
            "y": 414,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug2Freq",
        "page": 1,
        "lines": [
          {
            "x": 287.5,
            "y": 414,
            "w": 95.6
          }
        ]
      },
      {
        "key": "drug2Qty",
        "page": 1,
        "lines": [
          {
            "x": 389.7,
            "y": 414,
            "w": 85.4
          }
        ]
      },
      {
        "key": "drug2LastUsed",
        "page": 1,
        "lines": [
          {
            "x": 481.6,
            "y": 414,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug3Drug",
        "page": 1,
        "lines": [
          {
            "x": 39.6,
            "y": 384,
            "w": 77.6
          }
        ]
      },
      {
        "key": "drug3Mode",
        "page": 1,
        "lines": [
          {
            "x": 123.7,
            "y": 384,
            "w": 76.2
          }
        ]
      },
      {
        "key": "drug3FirstUsed",
        "page": 1,
        "lines": [
          {
            "x": 206.5,
            "y": 384,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug3Freq",
        "page": 1,
        "lines": [
          {
            "x": 287.5,
            "y": 384,
            "w": 95.6
          }
        ]
      },
      {
        "key": "drug3Qty",
        "page": 1,
        "lines": [
          {
            "x": 389.7,
            "y": 384,
            "w": 85.4
          }
        ]
      },
      {
        "key": "drug3LastUsed",
        "page": 1,
        "lines": [
          {
            "x": 481.6,
            "y": 384,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug4Drug",
        "page": 1,
        "lines": [
          {
            "x": 39.6,
            "y": 354,
            "w": 77.6
          }
        ]
      },
      {
        "key": "drug4Mode",
        "page": 1,
        "lines": [
          {
            "x": 123.7,
            "y": 354,
            "w": 76.2
          }
        ]
      },
      {
        "key": "drug4FirstUsed",
        "page": 1,
        "lines": [
          {
            "x": 206.5,
            "y": 354,
            "w": 74.6
          }
        ]
      },
      {
        "key": "drug4Freq",
        "page": 1,
        "lines": [
          {
            "x": 287.5,
            "y": 354,
            "w": 95.6
          }
        ]
      },
      {
        "key": "drug4Qty",
        "page": 1,
        "lines": [
          {
            "x": 389.7,
            "y": 354,
            "w": 85.4
          }
        ]
      },
      {
        "key": "drug4LastUsed",
        "page": 1,
        "lines": [
          {
            "x": 481.6,
            "y": 354,
            "w": 74.6
          }
        ]
      },
      {
        "key": "fatherAlive",
        "page": 4,
        "lines": [
          {
            "x": 171.3,
            "y": 608.1,
            "w": 122.3
          }
        ]
      },
      {
        "key": "fatherAod",
        "page": 4,
        "lines": [
          {
            "x": 302.1,
            "y": 608.1,
            "w": 122.3
          }
        ]
      },
      {
        "key": "fatherComments",
        "page": 4,
        "lines": [
          {
            "x": 432.8,
            "y": 608.1,
            "w": 122.4
          }
        ]
      },
      {
        "key": "motherAlive",
        "page": 4,
        "lines": [
          {
            "x": 171.3,
            "y": 573.6,
            "w": 122.3
          }
        ]
      },
      {
        "key": "motherAod",
        "page": 4,
        "lines": [
          {
            "x": 302.1,
            "y": 573.6,
            "w": 122.3
          }
        ]
      },
      {
        "key": "motherComments",
        "page": 4,
        "lines": [
          {
            "x": 432.8,
            "y": 573.6,
            "w": 122.4
          }
        ]
      },
      {
        "key": "brothersAlive",
        "page": 4,
        "lines": [
          {
            "x": 171.3,
            "y": 539.1,
            "w": 122.3
          }
        ]
      },
      {
        "key": "brothersAod",
        "page": 4,
        "lines": [
          {
            "x": 302.1,
            "y": 539.1,
            "w": 122.3
          }
        ]
      },
      {
        "key": "brothersComments",
        "page": 4,
        "lines": [
          {
            "x": 432.8,
            "y": 539.1,
            "w": 122.4
          }
        ]
      },
      {
        "key": "sistersAlive",
        "page": 4,
        "lines": [
          {
            "x": 171.3,
            "y": 504.6,
            "w": 122.3
          }
        ]
      },
      {
        "key": "sistersAod",
        "page": 4,
        "lines": [
          {
            "x": 302.1,
            "y": 504.6,
            "w": 122.3
          }
        ]
      },
      {
        "key": "sistersComments",
        "page": 4,
        "lines": [
          {
            "x": 432.8,
            "y": 504.6,
            "w": 122.4
          }
        ]
      },
      {
        "key": "needsAssessment",
        "page": 5,
        "lines": [
          {
            "x": 38,
            "y": 675.2,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 656.3,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 618.4,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 599.4,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 580.5,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 561.6,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 542.6,
            "w": 507.8
          }
        ]
      },
      {
        "key": "treatmentRecommendations",
        "page": 5,
        "lines": [
          {
            "x": 38,
            "y": 504.8,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 485.8,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 466.9,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 447.9,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 429,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 410.1,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 391.1,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 372.2,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 353.3,
            "w": 514.5
          },
          {
            "x": 38,
            "y": 334.3,
            "w": 507.8
          },
          {
            "x": 38,
            "y": 315.4,
            "w": 514.5
          }
        ]
      },
      {
        "key": "counsellorSignature",
        "page": 5,
        "type": "signature",
        "lines": [
          {
            "x": 78.8,
            "y": 256.9,
            "w": 477.7,
            "h": 16
          }
        ]
      }
    ],
    "maritalStatusImmediate": {
      "page": 4,
      "y": 286.5,
      "slots": [
        {
          "x": 123.8,
          "w": 30.5
        },
        {
          "x": 188.3,
          "w": 37.2
        },
        {
          "x": 275.1,
          "w": 55.7
        },
        {
          "x": 378.8,
          "w": 58.3
        },
        {
          "x": 479,
          "w": 77.6
        }
      ],
      "options": [
        "Single",
        "Married",
        "Cohabiting",
        "Separated",
        "Divorced"
      ]
    }
  },
  "consent": {
    "pageCount": 2,
    "fields": [
      {
        "key": "counsellorName",
        "page": 1,
        "lines": [
          {
            "x": 173.1,
            "y": 676,
            "w": 239.8
          }
        ]
      },
      {
        "key": "institution",
        "page": 1,
        "lines": [
          {
            "x": 123.5,
            "y": 659,
            "w": 239.8
          }
        ]
      },
      {
        "key": "clientName",
        "page": 1,
        "lines": [
          {
            "x": 95.6,
            "y": 642.1,
            "w": 239.8
          }
        ]
      },
      {
        "key": "consentDate",
        "page": 1,
        "lines": [
          {
            "x": 61.6,
            "y": 625.1,
            "w": 240
          }
        ]
      },
      {
        "key": "clientSignature",
        "page": 2,
        "type": "signature",
        "lines": [
          {
            "x": 109.8,
            "y": 556.3,
            "w": 239.8,
            "h": 16
          }
        ]
      },
      {
        "key": "clientSignDate",
        "page": 2,
        "lines": [
          {
            "x": 61.6,
            "y": 539.3,
            "w": 240
          }
        ]
      },
      {
        "key": "counsellorSignature",
        "page": 2,
        "type": "signature",
        "lines": [
          {
            "x": 130.1,
            "y": 522.5,
            "w": 239.8,
            "h": 13
          }
        ]
      },
      {
        "key": "counsellorSignDate",
        "page": 2,
        "lines": [
          {
            "x": 61.6,
            "y": 505.7,
            "w": 240
          }
        ]
      }
    ]
  },
  "soap": {
    "pageCount": 1,
    "fields": [
      {
        "key": "serviceUserCode",
        "page": 1,
        "lines": [
          {
            "x": 105.5,
            "y": 669.3,
            "w": 160.1
          }
        ]
      },
      {
        "key": "date",
        "page": 1,
        "lines": [
          {
            "x": 294.1,
            "y": 669.3,
            "w": 209.8
          }
        ]
      },
      {
        "key": "time",
        "page": 1,
        "lines": [
          {
            "x": 103.4,
            "y": 646.6,
            "w": 158.8
          }
        ]
      },
      {
        "key": "duration",
        "page": 1,
        "lines": [
          {
            "x": 309.6,
            "y": 646.6,
            "w": 190.9
          }
        ]
      },
      {
        "key": "sessionNo",
        "page": 1,
        "lines": [
          {
            "x": 97.5,
            "y": 623.5,
            "w": 169.4
          }
        ]
      },
      {
        "key": "subjective",
        "page": 1,
        "lines": [
          {
            "x": 36,
            "y": 577.6,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 554.9,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 531.7,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 509,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 485.8,
            "w": 519.5
          }
        ]
      },
      {
        "key": "objective",
        "page": 1,
        "lines": [
          {
            "x": 36,
            "y": 439.9,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 417.2,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 394.1,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 371.3,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 348.2,
            "w": 519.5
          }
        ]
      },
      {
        "key": "assessment",
        "page": 1,
        "lines": [
          {
            "x": 36,
            "y": 302.3,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 279.1,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 256.4,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 233.3,
            "w": 519.5
          }
        ]
      },
      {
        "key": "plan",
        "page": 1,
        "lines": [
          {
            "x": 36,
            "y": 187.4,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 164.7,
            "w": 519.5
          },
          {
            "x": 36,
            "y": 141.5,
            "w": 519.5
          }
        ]
      },
      {
        "key": "counsellorName",
        "page": 1,
        "lines": [
          {
            "x": 114.6,
            "y": 95.6,
            "w": 207.6
          }
        ]
      },
      {
        "key": "counsellorSignature",
        "page": 1,
        "type": "signature",
        "lines": [
          {
            "x": 404.4,
            "y": 95.6,
            "w": 113.6,
            "h": 16
          }
        ]
      },
      {
        "key": "nextSession",
        "page": 1,
        "lines": [
          {
            "x": 92,
            "y": 72.9,
            "w": 233.1
          }
        ]
      },
      {
        "key": "nextSessionTime",
        "page": 1,
        "lines": [
          {
            "x": 406.7,
            "y": 72.9,
            "w": 115.2
          }
        ]
      }
    ]
  },
  "plan": {
    "pageCount": 1,
    "header": {
      "clientName": {
        "x": 171.5,
        "y": 428.9,
        "w": 556.1
      },
      "admissionDate": {
        "x": 171.5,
        "y": 411.7,
        "w": 556.1
      },
      "counsellorName": {
        "x": 171.5,
        "y": 394.1,
        "w": 556.1
      }
    },
    "cols": {
      "week": {
        "x": 36.5,
        "w": 53.6
      },
      "date": {
        "x": 90.5,
        "w": 82.3
      },
      "personal": {
        "x": 173.2,
        "w": 104.2
      },
      "psychiatric": {
        "x": 277.9,
        "w": 103.8
      },
      "spiritual": {
        "x": 382.5,
        "w": 96.5
      },
      "family": {
        "x": 479.4,
        "w": 89.6
      },
      "others": {
        "x": 569.4,
        "w": 96.9
      },
      "sig": {
        "x": 666.8,
        "w": 111
      }
    },
    "rowBottoms": [
      333.7,
      316.5,
      298.9,
      281.8,
      264.2,
      246.6,
      229.4,
      211.9,
      194.7,
      177.1,
      160,
      142.4
    ],
    "rowH": 17.3,
    "tickCenters": {
      "personal": 225.3,
      "psychiatric": 329.8,
      "spiritual": 430.8,
      "family": 524.2,
      "others": 617.9
    },
    "dateText": {
      "x": 93,
      "w": 77,
      "size": 7.5,
      "dy": 7.2
    },
    "notes": {
      "x": 95.5,
      "w": 677,
      "ys": [
        131.5,
        114.3,
        97.1,
        79.9
      ],
      "size": 8
    },
    "sigCell": {
      "x": 668,
      "w": 108,
      "h": 14,
      "dy": 1.5
    }
  },
  "aftercare": {
    "pageCount": 1,
    "fields": [
      { "key": "clientName", "page": 1, "lines": [{ "x": 50, "y": 669.6, "w": 300 }] },
      { "key": "dischargeDate", "page": 1, "lines": [{ "x": 52, "y": 656.6, "w": 60 }] },
      {
        "key": "clientSignature",
        "page": 1,
        "type": "signature",
        "lines": [{ "x": 112, "y": 244.6, "w": 165, "h": 14 }]
      },
      { "key": "clientSignDate", "page": 1, "lines": [{ "x": 326, "y": 244.6, "w": 220 }] },
      { "key": "sponsorName", "page": 1, "lines": [{ "x": 202, "y": 199.6, "w": 350 }] },
      {
        "key": "sponsorSignature",
        "page": 1,
        "type": "signature",
        "lines": [{ "x": 97, "y": 177.6, "w": 195, "h": 14 }]
      },
      { "key": "sponsorSignDate", "page": 1, "lines": [{ "x": 343, "y": 177.6, "w": 205 }] },
      { "key": "coordinatorName", "page": 1, "lines": [{ "x": 217, "y": 132.6, "w": 335 }] },
      {
        "key": "coordinatorSignature",
        "page": 1,
        "type": "signature",
        "lines": [{ "x": 97, "y": 110.6, "w": 195, "h": 14 }]
      },
      { "key": "coordinatorSignDate", "page": 1, "lines": [{ "x": 341, "y": 110.6, "w": 205 }] },
      { "key": "counsellorName", "page": 1, "lines": [{ "x": 157, "y": 65.6, "w": 390 }] },
      {
        "key": "counsellorSignature",
        "page": 1,
        "type": "signature",
        "lines": [{ "x": 97, "y": 43.6, "w": 130, "h": 14 }]
      },
      { "key": "counsellorSignDate", "page": 1, "lines": [{ "x": 310, "y": 43.6, "w": 110 }] }
    ]
  }
};

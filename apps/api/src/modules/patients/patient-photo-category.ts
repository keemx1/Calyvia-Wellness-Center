/**
 * Patient documents in the private `patient-documents` bucket carry their
 * category in the stored file name: `<CATEGORY>__<timestamp>-<file>`. Files
 * uploaded before categories existed are passport photos.
 */
export const PATIENT_PHOTO_CATEGORIES = ['PASSPORT_PHOTO', 'ID_FRONT', 'ID_BACK'] as const;
export type PatientPhotoCategory = (typeof PATIENT_PHOTO_CATEGORIES)[number];

/** Front and back of the patient's ID are mandatory before admission. */
export const REQUIRED_ID_CATEGORIES: PatientPhotoCategory[] = ['ID_FRONT', 'ID_BACK'];

const SEPARATOR = '__';

export function categoryFromStoredName(storedName: string): PatientPhotoCategory {
  const index = storedName.indexOf(SEPARATOR);
  if (index > 0) {
    const prefix = storedName.slice(0, index) as PatientPhotoCategory;
    if ((PATIENT_PHOTO_CATEGORIES as readonly string[]).includes(prefix)) return prefix;
  }
  return 'PASSPORT_PHOTO';
}

/** The original file name without the category and upload timestamp prefix. */
export function displayNameFromStoredName(storedName: string): string {
  const index = storedName.indexOf(SEPARATOR);
  const rest = index > 0 ? storedName.slice(index + SEPARATOR.length) : storedName;
  return rest.replace(/^\d+-/, '');
}

export function storedNameFor(category: PatientPhotoCategory, timestamp: number, safeName: string): string {
  return `${category}${SEPARATOR}${timestamp}-${safeName}`;
}

export function missingIdCategories(storedNames: string[]): PatientPhotoCategory[] {
  const present = new Set(storedNames.map(categoryFromStoredName));
  return REQUIRED_ID_CATEGORIES.filter((category) => !present.has(category));
}

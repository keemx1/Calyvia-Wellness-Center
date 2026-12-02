import {
  categoryFromStoredName,
  displayNameFromStoredName,
  missingIdCategories,
  storedNameFor,
} from './patient-photo-category';

describe('patient photo categories', () => {
  it('reads the category from the stored name and defaults legacy files to passport photos', () => {
    expect(categoryFromStoredName(storedNameFor('ID_FRONT', 1700000000000, 'id-front.jpg'))).toBe('ID_FRONT');
    expect(categoryFromStoredName(storedNameFor('ID_BACK', 1700000000000, 'id-back.jpg'))).toBe('ID_BACK');
    expect(categoryFromStoredName('1700000000000-passport.jpg')).toBe('PASSPORT_PHOTO');
  });

  it('shows the original file name without the category or timestamp', () => {
    expect(displayNameFromStoredName(storedNameFor('ID_BACK', 1700000000000, 'id-back.jpg'))).toBe('id-back.jpg');
    expect(displayNameFromStoredName('1700000000000-passport.jpg')).toBe('passport.jpg');
  });

  it('reports which ID sides are still missing before admission', () => {
    expect(missingIdCategories([])).toEqual(['ID_FRONT', 'ID_BACK']);
    expect(
      missingIdCategories([storedNameFor('ID_FRONT', 1, 'front.jpg'), storedNameFor('PASSPORT_PHOTO', 2, 'p.jpg')]),
    ).toEqual(['ID_BACK']);
    expect(
      missingIdCategories([storedNameFor('ID_FRONT', 1, 'front.jpg'), storedNameFor('ID_BACK', 2, 'back.jpg')]),
    ).toEqual([]);
  });
});

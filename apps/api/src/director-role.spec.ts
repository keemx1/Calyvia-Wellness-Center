import { ROLE_DISPLAY_NAMES, ROLE_MODULE_ACCESS, UserRole, getDefaultModuleForRole } from '@calyvia/shared';

/**
 * The Director's access is defined by section 12 of the Director's Roles,
 * Responsibilities & Authority Framework, bounded by the limitations in section
 * 14. These tests hold that mapping in place: a module added or removed by
 * accident should fail here rather than change what the Director can reach.
 */
describe('Director role (framework §12, limited by §14)', () => {
  const modules = ROLE_MODULE_ACCESS[UserRole.DIRECTOR] ?? [];

  it('is an executive oversight role with its own identity', () => {
    expect(ROLE_DISPLAY_NAMES[UserRole.DIRECTOR]).toBe('Director');
    expect(getDefaultModuleForRole(UserRole.DIRECTOR)).toBe('dashboard');
  });

  it.each([
    ['Executive Dashboard', 'dashboard'],
    ['Patient Management', 'patients'],
    ['Finance', 'billing'],
    ['Human Resources', 'staff'],
    ['Clinical Services', 'clinical'],
    ['Procurement', 'inventory'],
    ['Marketing enquiries', 'crm'],
    ['Compliance and risk', 'security'],
    ['Reporting', 'reports'],
    ['Management actions', 'tasks'],
  ])('reaches %s (%s)', (_label, moduleId) => {
    expect(modules).toContain(moduleId);
  });

  it('sees the facility overview: rooms, occupancy, incidents and staff reports', () => {
    // §4 requires reviewing utilisation of the rooms and beds; §6 requires
    // incident oversight; §10 requires consolidated departmental reports.
    for (const moduleId of ['rooms', 'incidents', 'workforce_reports', 'discharge', 'messages']) {
      expect(modules).toContain(moduleId);
    }
  });

  it.each([
    ['system settings', 'system_admin'],
    ['integrations and webhooks', 'integrations'],
    ['workflow automation', 'automation'],
    ['public website content', 'cms'],
    ['website gallery', 'gallery'],
    ['pharmacy dispensing', 'pharmacy'],
  ])('cannot reach %s (%s) — outside the framework and a §14 limitation', (_label, moduleId) => {
    expect(modules).not.toContain(moduleId);
  });

  it('does not do the day-to-day operational workspaces', () => {
    // Janitorial, kitchen and security are pure operational task boards; the
    // Director reads their consolidated reports instead of doing the work.
    for (const moduleId of ['janitor', 'chef_operations', 'security_operations']) {
      expect(modules).not.toContain(moduleId);
    }
  });

  it('keeps marketing oversight, because the framework gives approval authority there', () => {
    // §8 "Business Development and Partnerships": approve major marketing
    // campaigns and institutional communication. This is oversight of the
    // marketing workspace, not the marketing officer's task board.
    expect(modules).toContain('digital_marketing');
  });

  it('is not the system administrator', () => {
    expect(modules).not.toContain('system_admin');
    expect(modules).not.toEqual(ROLE_MODULE_ACCESS[UserRole.SUPER_ADMIN]);
  });
});

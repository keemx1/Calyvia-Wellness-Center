import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UserRole } from '@calyvia/shared';
import { CreateWorkRecordDto, SubmitStaffReportDto } from './dto/workforce.dto';
import {
  assertRecordStatus,
  assertRecordType,
  canAccessDomain,
  canMutateRecord,
  isRecordOwner,
  normalizeDomain,
  roomInspectionResult,
  WorkforceActor,
} from './rules';

describe('workforce DTO and domain validation', () => {
  it('accepts a fully declared prototype record and rejects an undeclared domain', () => {
    const valid = plainToInstance(CreateWorkRecordDto, {
      domain: 'MARKETING',
      recordType: 'TASK',
      status: 'Assigned',
      data: { title: 'Prepare campaign' },
    });
    expect(validateSync(valid)).toHaveLength(0);

    const invalid = plainToInstance(CreateWorkRecordDto, {
      domain: 'HR',
      recordType: 'TASK',
      status: 'Assigned',
      data: {},
    });
    expect(validateSync(invalid).some((error) => error.property === 'domain')).toBe(true);
  });

  it('requires every declared report field to be of the expected shape', () => {
    const invalid = plainToInstance(SubmitStaffReportDto, {
      domain: 'JANITOR',
      reportType: 'Weekly Report',
      summary: '',
      unexpectedField: true,
    });
    const properties = validateSync(invalid).map((error) => error.property);
    expect(properties).toContain('summary');
  });

  it('enforces the exact prototype record types and statuses per domain', () => {
    expect(normalizeDomain('chef')).toBe('CHEF');
    expect(() => normalizeDomain('CLINICAL')).toThrow();
    expect(() => assertRecordType('JANITOR', 'TASK')).toThrow();
    expect(() => assertRecordStatus('MARKETING', 'TASK', 'Served as scheduled')).toThrow();
    expect(() => assertRecordStatus('MARKETING', 'CONTENT', 'Awaiting Approval')).not.toThrow();
    expect(() => assertRecordStatus('CHEF', 'REQUISITION', 'Awaiting Manager Review')).not.toThrow();
    expect(() => assertRecordStatus('JANITOR', 'VISIT', 'Submitted for Review')).not.toThrow();
  });
});

describe('workforce RBAC and ownership helpers', () => {
  const janitor: WorkforceActor = { id: 'janitor-1', role: UserRole.JANITOR };
  const record = {
    id: 'card-1',
    domain: 'JANITOR',
    recordType: 'JOB_CARD',
    performedBy: 'manager-1',
    assignedTo: 'janitor-1',
    data: {},
  };

  it('matches the domain to its owning staff role', () => {
    expect(canAccessDomain(UserRole.JANITOR, 'JANITOR', 'write')).toBe(true);
    expect(canAccessDomain(UserRole.JANITOR, 'MARKETING', 'write')).toBe(false);
    expect(canAccessDomain(UserRole.SUPER_ADMIN, 'CHEF', 'write')).toBe(true);
    expect(canAccessDomain(UserRole.FACILITY_ADMIN, 'SECURITY', 'write')).toBe(true);
    expect(canAccessDomain(UserRole.MANAGEMENT_EXECUTIVE, 'SECURITY', 'read')).toBe(true);
    expect(canAccessDomain(UserRole.MANAGEMENT_EXECUTIVE, 'SECURITY', 'write')).toBe(false);
  });

  it('permits staff to mutate only records they performed or were assigned to', () => {
    expect(isRecordOwner(janitor, record)).toBe(true);
    expect(canMutateRecord(janitor, record)).toBe(true);
    expect(canMutateRecord({ id: 'janitor-2', role: UserRole.JANITOR }, record)).toBe(false);
    expect(canMutateRecord({ id: 'manager-1', role: UserRole.FACILITY_ADMIN }, record)).toBe(true);
    expect(isRecordOwner(janitor, { ...record, assignedTo: 'other', performedBy: 'other' })).toBe(false);
  });

  it('forces unsatisfactory room inspections on failed checklist items or Yes flags', () => {
    expect(
      roomInspectionResult({ checklist: [{ item: 'Floor', passed: false }] }, 'Satisfactory'),
    ).toBe('Unsatisfactory');
    expect(roomInspectionResult({ odour: 'Yes', maintenance: 'No' }, 'Satisfactory')).toBe(
      'Unsatisfactory',
    );
    expect(
      roomInspectionResult({ checklist: [{ item: 'Floor', passed: true }] }, 'Satisfactory'),
    ).toBe('Satisfactory');
  });
});

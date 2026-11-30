import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { KenyaUtils, UserRole } from '@calyvia/shared';
import {
  DOMAIN_ROLES,
  JANITOR,
  MANAGER_ONLY_STATUSES,
  READ_MANAGER_ROLES,
  RECORD_TYPES_BY_DOMAIN,
  SECURITY,
  STATUSES_BY_TYPE,
  WORKFORCE_DOMAINS,
  WRITE_MANAGER_ROLES,
  WorkforceDomainEnum,
} from './constants';

export interface WorkforceActor {
  id: string;
  role: UserRole;
  /** Normalised or raw staff mobile, used to resolve phone-based job-card assignments. */
  phone?: string | null;
}

export interface WorkforceRecordLike {
  id?: string | null;
  title?: string | null;
  domain?: string | null;
  recordType?: string | null;
  status?: string | null;
  performedBy?: string | null;
  assignedTo?: string | null;
  data?: Record<string, any> | null;
}

export interface DutyLike {
  title: string;
  status: string;
}

export function normalizeDomain(value: unknown): WorkforceDomainEnum {
  const domain = String(value ?? '').trim().toUpperCase();
  if (!WORKFORCE_DOMAINS.includes(domain as WorkforceDomainEnum)) {
    throw new BadRequestException(
      `Invalid workforce domain "${String(value ?? '')}". Allowed: ${WORKFORCE_DOMAINS.join(', ')}.`,
    );
  }
  return domain as WorkforceDomainEnum;
}

export function domainRole(domain: WorkforceDomainEnum): UserRole {
  return DOMAIN_ROLES[normalizeDomain(domain)];
}

/** Managers may edit/approve across domains; executives have read-only access. */
export function isManagerRole(role: UserRole | undefined, mode: 'read' | 'write' = 'write'): boolean {
  if (!role) return false;
  const allowed = mode === 'read' ? READ_MANAGER_ROLES : WRITE_MANAGER_ROLES;
  return allowed.includes(role);
}

export function canAccessDomain(
  role: UserRole | undefined,
  domain: WorkforceDomainEnum | string,
  mode: 'read' | 'write' = 'read',
): boolean {
  if (isManagerRole(role, mode)) return true;
  return Boolean(role) && role === domainRole(normalizeDomain(domain));
}

export function assertDomainAccess(
  actor: WorkforceActor,
  domain: WorkforceDomainEnum | string,
  mode: 'read' | 'write' = 'read',
): void {
  if (!canAccessDomain(roleOf(actor), domain, mode)) {
    throw new ForbiddenException(
      `Role ${roleOf(actor) ?? 'UNKNOWN'} cannot ${mode === 'read' ? 'view' : 'manage'} ${String(domain)} workforce records.`,
    );
  }
}

function roleOf(actor: WorkforceActor): UserRole | undefined {
  return actor?.role;
}

/** Normalise a staff phone to E.164, returning '' for unusable values. */
export function normalizeStaffPhone(value: unknown): string {
  const normalized = KenyaUtils.normalizePhoneNumber(String(value ?? ''));
  return /^\+\d{9,15}$/.test(normalized) ? normalized : '';
}

/**
 * Job cards created by management may be assigned by mobile number rather than
 * by an internal user id. Match both so the assigned janitor sees the card.
 */
export function isJobCardAssignee(actor: WorkforceActor, record: WorkforceRecordLike): boolean {
  if (!actor?.id) return false;
  const data = record?.data ?? {};
  const byId = [record?.assignedTo, data.assignedTo, data.janitorId].some(
    (candidate) => Boolean(candidate) && String(candidate) === String(actor.id),
  );
  if (byId) return true;

  const actorPhone = normalizeStaffPhone(actor.phone);
  if (!actorPhone) return false;
  return [data.janitorMobileNumber, data.janitorMobile, data.phone].some(
    (candidate) => normalizeStaffPhone(candidate) === actorPhone,
  );
}

/** Staff see records they performed or were assigned; assignment may live in `data`. */
export function isRecordOwner(actor: WorkforceActor, record: WorkforceRecordLike): boolean {
  if (!actor?.id) return false;
  const data = record?.data ?? {};
  const byId = [record?.performedBy, record?.assignedTo, data.assignedTo, data.janitorId, data.ownerId].some(
    (candidate) => Boolean(candidate) && String(candidate) === String(actor.id),
  );
  if (byId) return true;
  return (
    record?.domain === 'JANITOR' &&
    record?.recordType === 'JOB_CARD' &&
    isJobCardAssignee(actor, record)
  );
}

export function canMutateRecord(actor: WorkforceActor, record: WorkforceRecordLike): boolean {
  return isManagerRole(actor?.role, 'write') || isRecordOwner(actor, record);
}

export function assertRecordAccess(
  actor: WorkforceActor,
  record: WorkforceRecordLike,
  mode: 'read' | 'write' = 'read',
): void {
  assertDomainAccess(actor, normalizeDomain(record?.domain ?? ''), mode);
  const allowed =
    mode === 'read' ? isManagerRole(actor?.role, 'read') || isRecordOwner(actor, record) : canMutateRecord(actor, record);
  if (!allowed) {
    throw new ForbiddenException('You do not have access to this work record.');
  }
}

export function assertRecordType(domain: WorkforceDomainEnum | string, recordType: string): void {
  const normalized = normalizeDomain(domain);
  const allowed = RECORD_TYPES_BY_DOMAIN[normalized];
  if (!allowed.includes(recordType)) {
    throw new BadRequestException(
      `Invalid record type "${recordType}" for ${normalized}. Allowed: ${allowed.join(', ')}.`,
    );
  }
}

export function assertRecordStatus(
  domain: WorkforceDomainEnum | string,
  recordType: string,
  status: string,
): void {
  const normalized = normalizeDomain(domain);
  assertRecordType(normalized, recordType);
  const allowed = STATUSES_BY_TYPE[`${normalized}:${recordType}`];
  // Types without a prototype-specific status list (none today) accept any declared status.
  if (!allowed || allowed.includes(status)) return;
  throw new BadRequestException(
    `Invalid status "${status}" for ${normalized}:${recordType}. Allowed: ${allowed.join(', ')}.`,
  );
}

/** Managers approve/publish; staff can only submit work for review. */
export function assertStaffMaySetStatus(
  actor: WorkforceActor,
  domain: WorkforceDomainEnum | string,
  recordType: string,
  status: string,
): void {
  if (isManagerRole(actor?.role, 'write')) return;
  const key = `${normalizeDomain(domain)}:${recordType}:${status}`;
  if (MANAGER_ONLY_STATUSES.has(key)) {
    throw new ForbiddenException(
      `Only the Director or Facility Manager may set status "${status}" for ${recordType}.`,
    );
  }
}

/** Normalise the front-end's "To be completed" alias to the prototype duty status. */
export function normalizeDutyStatus(value: unknown): string {
  if (typeof value !== 'string') return JANITOR.dutyStatuses[0];
  if (value.trim() === 'To be completed') return 'Not yet marked';
  return value.trim();
}

export function listDuties(data: Record<string, any> | null | undefined): DutyLike[] {
  const source =
    data?.dutyStatuses ?? data?.duties ?? data?.assignedDuties ?? data?.workDuties ?? [];
  const raw: unknown[] = Array.isArray(source) ? source : [];
  return raw.map((item) => {
    if (typeof item === 'string') {
      return { title: item, status: normalizeDutyStatus('Not yet marked') };
    }
    if (item && typeof item === 'object') {
      const entry = item as Record<string, any>;
      return {
        title: String(entry.title ?? entry.duty ?? entry.name ?? entry.item ?? ''),
        status: normalizeDutyStatus(entry.status ?? entry.value ?? 'Not yet marked'),
      };
    }
    return { title: '', status: 'Not yet marked' };
  });
}

export function assertDutyStatuses(duties: DutyLike[]): DutyLike[] {
  for (const duty of duties) {
    if (!JANITOR.dutyStatuses.includes(duty.status as (typeof JANITOR.dutyStatuses)[number])) {
      throw new BadRequestException(
        `Invalid duty status "${duty.status}". Allowed: ${JANITOR.dutyStatuses.join(', ')}.`,
      );
    }
  }
  return duties;
}

function isYes(value: unknown): boolean {
  if (value === true || value === 1) return true;
  return typeof value === 'string' && value.trim().toLowerCase() === 'yes';
}

function isFailedChecklistItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const entry = item as Record<string, any>;
  if (
    entry.passed === false ||
    entry.ok === false ||
    entry.completed === false ||
    entry.satisfactory === false ||
    entry.value === false
  ) {
    return true;
  }
  const state = String(entry.status ?? entry.result ?? '').trim().toLowerCase();
  return ['failed', 'unsatisfactory', 'not completed', 'not done', 'no'].includes(state);
}

/** Room inspection result is forced Unsatisfactory by any failed item or Yes flag. */
export function roomInspectionHasDeficiency(data: Record<string, any> | null | undefined): boolean {
  const source = data ?? {};
  const checklist = source.checklist ?? source.inspectionItems ?? source.items;
  if (Array.isArray(checklist) && checklist.some(isFailedChecklistItem)) return true;
  if (Array.isArray(source.failedItems) && source.failedItems.length > 0) return true;
  return [
    'odour',
    'odourIssue',
    'odourPresent',
    'maintenance',
    'maintenanceIssue',
    'maintenanceRequired',
  ].some((key) => isYes(source[key]));
}

export function roomInspectionResult(
  data: Record<string, any> | null | undefined,
  requestedStatus?: string | null,
): string {
  if (roomInspectionHasDeficiency(data)) return SECURITY.inspectionResults[1];
  const candidates = [requestedStatus, data?.result, data?.inspectionResult];
  for (const candidate of candidates) {
    if (candidate && (SECURITY.inspectionResults as readonly string[]).includes(String(candidate))) {
      return String(candidate);
    }
  }
  return SECURITY.inspectionResults[0];
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isLowStock(data: Record<string, any> | null | undefined): boolean {
  const source = data ?? {};
  const quantity = asNumber(
    source.quantity ?? source.qty ?? source.currentStock ?? source.stock ?? source.stockLevel,
  );
  const minimum = asNumber(
    source.minimum ?? source.min ?? source.minimumQty ?? source.minimumStock ?? source.reorderLevel,
  );
  return quantity !== null && minimum !== null && quantity <= minimum;
}

export function stockItemName(data: Record<string, any> | null | undefined): string {
  const source = data ?? {};
  return String(source.itemName ?? source.name ?? source.item ?? source.stockItem ?? 'Stock item');
}

export function isSupplyIssue(record: WorkforceRecordLike): boolean {
  const data = record?.data ?? {};
  const supply = data.supplyIssue ?? data.supplies ?? data.supplyIssueDetails?.type;
  if (supply !== undefined && supply !== null && String(supply).trim() !== '' && String(supply) !== 'No') {
    return true;
  }
  const issueType = String(data.issueType ?? data.type ?? '');
  return /suppl|equipment|maintenance/i.test(issueType);
}

export function isCriticalIncident(
  data: Record<string, any> | null | undefined,
  status?: string | null,
): boolean {
  const source = data ?? {};
  const values = [source.severity, source.severityLevel, source.incidentSeverity, status];
  return values.some((value) => typeof value === 'string' && value.trim() === 'Critical');
}

export function isChefAlert(recordType: string | null | undefined, status: string | null | undefined): boolean {
  if (recordType === 'MEAL') return status === 'Delay' || status === 'Not served';
  if (recordType === 'KITCHEN_CHECK') return status === 'Urgent issue reported';
  return false;
}

export function chefAlertBody(recordType: string, status: string, id?: string | null): string {
  return `Chef alert: ${recordType} recorded as ${status}${id ? ` (${id})` : ''}.`;
}

export function dayOf(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value as string);
  if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function isToday(value: unknown, now: Date = new Date()): boolean {
  const day = dayOf(value);
  return Boolean(day) && day === dayOf(now);
}

export function completionRate(completed: number, incomplete: number): string {
  const total = completed + incomplete;
  return `${total > 0 ? Math.round((completed / total) * 100) : 0}%`;
}

export function isStalledSecurityAction(record: WorkforceRecordLike): boolean {
  const data = record?.data ?? {};
  if (data.acknowledgement === 'Pending' || data.action === 'Pending' || data.actionStatus === 'Pending') {
    return true;
  }
  return ['Attention required', 'Serious concern', 'Security concern'].includes(String(record?.status ?? ''));
}

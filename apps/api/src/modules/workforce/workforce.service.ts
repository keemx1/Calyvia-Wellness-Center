import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { KenyaUtils, UserRole } from '@calyvia/shared';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { DEFAULT_SMS_TEMPLATES, renderSmsTemplate } from '../communication/sms-templates';

const CALYVIA_FACILITY = 'Calyvia Wellness Center';
const CALYVIA_PHONE = '+254700534306';

/** Where the job card is to be worked, in words a reader can use. */
function jobCardLocation(data: Record<string, any>): string {
  const location = String(data?.location ?? data?.site ?? '').trim();
  return location || 'the facility';
}

/**
 * The duties as one readable line. `dutiesSummary` is the pre-written summary;
 * `duties` is the tick list of `{ title, status }` objects, so it has to be
 * reduced to its titles rather than stringified.
 */
function jobCardDutiesText(data: Record<string, any>): string {
  const summary = String(data?.dutiesSummary ?? '').trim();
  if (summary) return summary;
  const duties = listDuties(data);
  const titles = duties.map((duty) => String(duty?.title ?? '').trim()).filter(Boolean);
  return titles.length ? titles.join('; ') : 'your assigned duties';
}
import {
  CHEF,
  DIRECTOR_ROLES,
  MAX_RECORDS_FETCH,
  MEAL_PLAN_NOTES,
  RECENT_RECORDS_LIMIT,
  WRITE_MANAGER_ROLES,
  WorkforceDomainEnum,
} from './constants';
import {
  CreateMarketingLeadDto,
  CreateWorkRecordDto,
  SubmitStaffReportDto,
  UpdateLeadFollowUpDto,
  UpdateWorkRecordDto,
  WorkRecordActionDto,
  WorkRecordQueryDto,
} from './dto/workforce.dto';
import {
  assertDutyStatuses,
  assertDomainAccess,
  assertRecordStatus,
  assertStaffMaySetStatus,
  chefAlertBody,
  completionRate,
  dayOf,
  isChefAlert,
  isCriticalIncident,
  isJobCardAssignee,
  isManagerRole,
  isLowStock,
  isRecordOwner,
  normalizeStaffPhone,
  isStalledSecurityAction,
  isSupplyIssue,
  isToday,
  listDuties,
  normalizeDomain,
  roomInspectionResult,
  stockItemName,
  WorkforceActor,
  WorkforceRecordLike,
} from './rules';
import { WorkforceNotificationService } from './workforce-notification.service';

export interface WorkforceOverview {
  domain: WorkforceDomainEnum;
  metrics: Record<string, number | string>;
  recent: any[];
  alerts: string[];
}

@Injectable()
export class WorkforceService {
  private readonly logger = new Logger(WorkforceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: WorkforceNotificationService,
    @Optional() private readonly communication?: CommunicationService,
  ) {}

  // ---------------------------------------------------------------------------
  // Shared helpers
  // ---------------------------------------------------------------------------

  private actorId(actor: WorkforceActor): string {
    if (!actor?.id) throw new ForbiddenException('Authenticated user id could not be resolved.');
    return actor.id;
  }

  private async findRecord(id: string): Promise<any> {
    const record = await this.prisma.staffOperation.findUnique({ where: { id } });
    if (!record) throw new NotFoundException(`Work record ${id} was not found.`);
    return record;
  }

  private async safeNotify(roles: UserRole[], body: string): Promise<void> {
    try {
      const result = await this.notifications.notifyRoles(roles, body);
      if (result.failed > 0) {
        this.logger.warn(`Workforce alert delivery failures: ${result.failed} of ${result.attempts}.`);
      }
    } catch {
      // Alerts are best-effort and must never fail the primary mutation.
      this.logger.warn('Workforce alert could not be prepared.');
    }
  }

  private notifyManagers(body: string): Promise<void> {
    return this.safeNotify(WRITE_MANAGER_ROLES, body);
  }

  private notifyDirector(body: string): Promise<void> {
    return this.safeNotify(DIRECTOR_ROLES, body);
  }

  private async safeNotifyUsers(
    selectors: Array<{ id?: string | null; phone?: string | null }>,
    body: string,
  ): Promise<void> {
    try {
      const result = await this.notifications.notifyUsers(selectors, body);
      if (result?.failed > 0) {
        this.logger.warn(`Workforce alert delivery failures: ${result.failed} of ${result.attempts}.`);
      }
    } catch {
      this.logger.warn('Workforce alert could not be prepared.');
    }
  }

  /**
   * The message a janitor gets when work is assigned to them. It is the
   * JANITOR_JOB_CARD template — their name, the date, the place and the duties
   * — sent through the ordinary template path so wording edited in Messaging
   * settings is honoured. Nothing renders the record key.
   *
   * The template is rendered here as a fallback so the words are the same when
   * no messaging service is wired, and so a worker who has no phone on file but
   * does have an account can still be reached through their user record.
   */
  private async sendJobCardAssignedSms(
    selectors: Array<{ id?: string | null; phone?: string | null }>,
    variables: Record<string, string>,
  ): Promise<void> {
    const target = selectors.map((selector) => selector?.phone).find(Boolean);

    if (this.communication?.notifyQuietly && target) {
      await this.communication.notifyQuietly({
        recipient: target,
        templateKey: 'JANITOR_JOB_CARD',
        recipientType: 'STAFF',
        variables,
      });
      return;
    }

    const template = DEFAULT_SMS_TEMPLATES.find((entry) => entry.key === 'JANITOR_JOB_CARD');
    if (!template) return;
    await this.safeNotifyUsers(selectors, renderSmsTemplate(template, variables));
  }

  private assertManagerCreatedRecord(
    actor: WorkforceActor,
    domain: WorkforceDomainEnum,
    recordType: string,
  ): void {
    if (
      domain === WorkforceDomainEnum.JANITOR &&
      recordType === 'JOB_CARD' &&
      !isManagerRole(actor?.role, 'write')
    ) {
      throw new ForbiddenException('Only the Director or Facility Manager may create janitor job cards.');
    }
  }

  /**
   * Older access tokens do not contain a phone claim. Resolve it from the active
   * staff account so existing sessions can see phone-assigned job cards.
   */
  private async withActorPhone(actor: WorkforceActor): Promise<WorkforceActor> {
    if (!actor?.id || normalizeStaffPhone(actor.phone)) return actor;
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { phone: true },
      });
      const phone = user?.phone ?? null;
      return phone ? { ...actor, phone } : actor;
    } catch {
      return actor;
    }
  }

  /** Resolve a mobile-number assignment to the active janitor account for that number. */
  private async resolveJanitorIdByPhone(phone: unknown): Promise<string | null> {
    const normalized = normalizeStaffPhone(phone);
    if (!normalized) return null;
    try {
      const users =
        (await this.prisma.user.findMany({
          where: { role: UserRole.JANITOR, isActive: true },
          select: { id: true, phone: true },
        })) ?? [];
      return (
        users.find((user: any) => normalizeStaffPhone(user?.phone) === normalized)?.id ?? null
      );
    } catch {
      return null;
    }
  }

  private async domainRecords(
    actor: WorkforceActor,
    domain: WorkforceDomainEnum,
    filters?: { type?: string; status?: string; from?: string; to?: string },
  ): Promise<any[]> {
    const where: Record<string, any> = { domain };
    if (filters?.type) where.recordType = filters.type;
    if (filters?.status) where.status = filters.status;
    const rows =
      (await this.prisma.staffOperation.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        take: MAX_RECORDS_FETCH,
      })) ?? [];
    const fromDay = filters?.from ? dayOf(filters.from) : '';
    const toDay = filters?.to ? dayOf(filters.to) : '';
    const visibleActor = await this.withActorPhone(actor);
    return rows.filter((row: any) => {
      if (!isManagerRole(visibleActor?.role, 'read') && !isRecordOwner(visibleActor, row)) return false;
      if (!fromDay && !toDay) return true;
      const day = dayOf(row.occurredAt);
      return Boolean(day) && (!fromDay || day >= fromDay) && (!toDay || day <= toDay);
    });
  }

  private async domainReports(actor: WorkforceActor, domain: WorkforceDomainEnum): Promise<any[]> {
    const rows =
      (await this.prisma.staffReport.findMany({
        where: { domain },
        orderBy: { createdAt: 'desc' },
        take: MAX_RECORDS_FETCH,
      })) ?? [];
    return rows.filter(
      (row: any) => isManagerRole(actor?.role, 'read') || String(row.submittedBy ?? '') === String(actor?.id ?? ''),
    );
  }

  /** Kenyan numbers in E.164 for outbound messages; empty when unusable. */
  private normalizePhone(value: unknown): string {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    try {
      return KenyaUtils.normalizePhoneNumber(raw);
    } catch {
      return '';
    }
  }

  /**
   * Welcomes a visitor registered at the gate. Fire-and-forget: the visitor
   * record is already saved, so a gateway problem is logged rather than raised.
   */
  private async welcomeVisitor(data: Record<string, any>): Promise<void> {
    const recipient = this.normalizePhone(data.phone ?? data.mobile ?? data.visitorPhone);
    if (!recipient || !this.communication?.notifyQuietly) return;

    const name = String(data.fullName ?? data.visitorName ?? '').trim() || 'Visitor';
    const host = String(data.visiting ?? data.hostName ?? '').trim() || 'the team';
    const arrival = String(data.arrival ?? data.occurredAt ?? '').trim();
    await this.communication.notifyQuietly({
      recipient,
      templateKey: 'VISITOR_WELCOME',
      recipientType: 'VISITOR',
      variables: {
        visitor_name: name,
        host_name: host,
        time: arrival || 'today',
        facility: CALYVIA_FACILITY,
        phone: CALYVIA_PHONE,
      },
    });
  }

  private assertManager(actor: WorkforceActor): void {
    if (!isManagerRole(actor?.role, 'write')) {
      throw new ForbiddenException('Only the Director or Facility Manager may perform this action.');
    }
  }

  private async assertAssignedJanitor(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    allowDirector = false,
  ): Promise<void> {
    const visibleActor = await this.withActorPhone(actor);
    if (visibleActor?.role === UserRole.JANITOR && isJobCardAssignee(visibleActor, record)) return;
    if (allowDirector && visibleActor?.role === UserRole.SUPER_ADMIN) return;
    throw new ForbiddenException('Only the assigned janitor may perform this action.');
  }

  private assertJanitorCard(record: WorkforceRecordLike): void {
    if (record?.domain !== WorkforceDomainEnum.JANITOR || record?.recordType !== 'JOB_CARD') {
      throw new BadRequestException('This action is only available on janitor job cards.');
    }
  }

  // ---------------------------------------------------------------------------
  // Overview & records
  // ---------------------------------------------------------------------------

  async getOverview(actor: WorkforceActor, domainInput: WorkforceDomainEnum | string): Promise<WorkforceOverview> {
    const domain = normalizeDomain(domainInput);
    assertDomainAccess(actor, domain, 'read');
    const records = await this.domainRecords(actor, domain);
    const reports = await this.domainReports(actor, domain);
    const metrics: Record<string, number | string> = {};
    const alerts: string[] = [];

    if (domain === WorkforceDomainEnum.MARKETING) {
      const tasks = records.filter((row) => row.recordType === 'TASK');
      const outstanding = tasks.filter((row) => row.status !== 'Completed').length;
      const awaitingApproval = records.filter(
        (row) => row.recordType === 'CONTENT' && row.status === 'Awaiting Approval',
      ).length;
      let enquiries = 0;
      try {
        enquiries = (await this.prisma.lead.findMany({ take: MAX_RECORDS_FETCH }))?.length ?? 0;
      } catch {
        this.logger.warn('Enquiry metrics were unavailable.');
      }
      metrics.tasksAssigned = tasks.length;
      metrics.tasksOutstanding = outstanding;
      metrics.contentAwaitingApproval = awaitingApproval;
      metrics.enquiriesRecorded = enquiries;
      if (outstanding > 0) alerts.push(`${outstanding} marketing task(s) still outstanding.`);
      if (awaitingApproval > 0) alerts.push(`${awaitingApproval} content item(s) awaiting approval.`);
    } else if (domain === WorkforceDomainEnum.JANITOR) {
      const visits = records.filter((row) => row.recordType === 'VISIT');
      const issues = records.filter((row) => row.recordType === 'ISSUE');
      const cards = records.filter((row) => row.recordType === 'JOB_CARD');
      const monthPrefix = dayOf(new Date()).slice(0, 7);
      const visitDuties = visits.flatMap((row) => listDuties(row.data));
      const completed = visitDuties.filter((duty) => duty.status === 'Completed').length;
      const incomplete = visitDuties.filter((duty) => duty.status === 'Not completed').length;
      const openIssues = issues.filter(
        (row) => row.status !== 'Resolved' && row.status !== 'Closed',
      );
      const followUpVisits = visits.filter(
        (row) =>
          listDuties(row.data).some((duty) => duty.status === 'Not completed') ||
          String(row.data?.observations ?? '').trim().length > 0 ||
          isSupplyIssue(row),
      );
      metrics.visitsThisMonth = visits.filter((row) => dayOf(row.occurredAt).slice(0, 7) === monthPrefix).length;
      metrics.assignedDuties = cards.flatMap((row) => listDuties(row.data)).length;
      metrics.dutiesCompleted = completed;
      metrics.incompleteDuties = incomplete;
      metrics.completionRate = completionRate(completed, incomplete);
      metrics.openFollowUps = followUpVisits.length + openIssues.length;
      metrics.supplyIssues = issues.filter((row) => isSupplyIssue(row)).length;
      metrics.reportsSubmitted = reports.length;
      if (incomplete > 0) alerts.push(`${incomplete} duty / duties not completed and requiring follow-up.`);
      if (openIssues.length > 0) alerts.push(`${openIssues.length} supply / maintenance issue(s) still open.`);
      const declined = cards.filter((row) => row.status === 'Declined').length;
      if (declined > 0) alerts.push(`${declined} job card(s) declined by the janitor.`);
      if (followUpVisits.length > 0) alerts.push(`${followUpVisits.length} visit report(s) require management review.`);
    } else if (domain === WorkforceDomainEnum.SECURITY) {
      const byType = (type: string) => records.filter((row) => row.recordType === type);
      const todayRecords = (type: string) => byType(type).filter((row) => isToday(row.occurredAt));
      const criticalOpen = byType('INCIDENT').filter(
        (row) => isCriticalIncident(row.data, row.status) && row.status !== 'Resolved',
      );
      const deficiencies = byType('ROOM_INSPECTION').filter(
        (row) => row.status === 'Unsatisfactory' || row.data?.result === 'Unsatisfactory',
      );
      const openActions = records.filter((row) => isStalledSecurityAction(row));
      const openVisitors = byType('VISITOR').filter(
        (row) =>
          row.status === 'Approved' &&
          !row.data?.departure &&
          !row.data?.departureTime &&
          !row.data?.timeOut,
      );
      metrics.roomsInspectedToday = todayRecords('ROOM_INSPECTION').length;
      metrics.openRoomDeficiencies = deficiencies.length;
      metrics.visitorsToday = todayRecords('VISITOR').length;
      metrics.patrolsToday = todayRecords('PATROL').length;
      metrics.incidentsToday = todayRecords('INCIDENT').length;
      metrics.criticalIncidentsOpen = criticalOpen.length;
      metrics.openActions = openActions.length;
      metrics.shiftReportsToday = todayRecords('SHIFT').length;
      if (criticalOpen.length > 0) alerts.push(`${criticalOpen.length} critical incident(s) still open.`);
      if (deficiencies.length > 0) alerts.push(`${deficiencies.length} room inspection(s) require follow-up.`);
      if (openActions.length > 0) alerts.push(`${openActions.length} security action(s) still open.`);
      if (openVisitors.length > 0) alerts.push(`${openVisitors.length} approved visitor(s) still need check-out.`);
    } else {
      const byType = (type: string) => records.filter((row) => row.recordType === type);
      const stockFlagged = byType('STOCK').filter((row) => isLowStock(row.data));
      const openRequisitions = byType('REQUISITION').filter(
        (row) => row.status === 'Awaiting Manager Review',
      );
      metrics.mealsRecordedToday = byType('MEAL').filter((row) => isToday(row.occurredAt)).length;
      metrics.kitchenChecksToday = byType('KITCHEN_CHECK').filter((row) => isToday(row.occurredAt)).length;
      metrics.openRequisitions = openRequisitions.length;
      metrics.stockItemsFlagged = stockFlagged.length;
      for (const row of stockFlagged) {
        alerts.push(`Low stock flagged for ${stockItemName(row.data)}.`);
      }
      if (openRequisitions.length > 0) {
        alerts.push(`${openRequisitions.length} requisition(s) await manager review.`);
      }
    }

    return { domain, metrics, recent: records.slice(0, RECENT_RECORDS_LIMIT), alerts };
  }

  async getRecords(actor: WorkforceActor, query: WorkRecordQueryDto): Promise<any[]> {
    const domain = normalizeDomain(query?.domain);
    assertDomainAccess(actor, domain, 'read');
    return this.domainRecords(actor, domain, {
      type: query?.type,
      status: query?.status,
      from: query?.from,
      to: query?.to,
    });
  }

  async createRecord(actor: WorkforceActor, dto: CreateWorkRecordDto): Promise<any> {
    const domain = normalizeDomain(dto?.domain);
    assertDomainAccess(actor, domain, 'write');
    assertRecordStatus(domain, dto.recordType, dto.status);
    this.assertManagerCreatedRecord(actor, domain, dto.recordType);
    const actorId = this.actorId(actor);
    const data: Record<string, any> = { ...(dto.data ?? {}) };
    let status = dto.status;

    if (domain === WorkforceDomainEnum.SECURITY && dto.recordType === 'ROOM_INSPECTION') {
      status = roomInspectionResult(data, status);
      data.result = status;
    }
    assertStaffMaySetStatus(actor, domain, dto.recordType, status);

    let assignedTo = dto.assignedTo ?? null;
    if (domain === WorkforceDomainEnum.JANITOR && dto.recordType === 'JOB_CARD' && !assignedTo) {
      const janitorPhone = data.janitorMobileNumber ?? data.janitorMobile ?? data.phone ?? null;
      assignedTo = await this.resolveJanitorIdByPhone(janitorPhone);
      if (assignedTo) data.assignedTo = assignedTo;
    }

    const created = await this.prisma.staffOperation.create({
      data: {
        domain,
        recordType: dto.recordType,
        title: dto.title ?? null,
        status,
        performedBy: actorId,
        assignedTo,
        occurredAt: dto.occurredAt ?? new Date().toISOString(),
        dueAt: dto.dueAt ?? null,
        data,
      },
    });

    const id = created?.id ?? '';
    if (domain === WorkforceDomainEnum.SECURITY && dto.recordType === 'VISITOR') {
      await this.welcomeVisitor(data);
    }
    if (
      domain === WorkforceDomainEnum.SECURITY &&
      dto.recordType === 'INCIDENT' &&
      isCriticalIncident(data, status)
    ) {
      await this.notifyDirector(`Critical security incident recorded${id ? ` (${id})` : ''}.`);
    }
    if (isChefAlert(dto.recordType, status)) {
      await this.notifyDirector(chefAlertBody(dto.recordType, status, id));
    }
    if (domain === WorkforceDomainEnum.JANITOR && dto.recordType === 'JOB_CARD') {
      const janitorPhone = data.janitorMobileNumber ?? data.janitorMobile ?? data.phone ?? null;
      const janitorName = String(data.janitorName ?? '').trim();
      const variables = {
        janitor_name: janitorName || 'there',
        date: dayOf(dto.occurredAt) || 'an upcoming date',
        location: jobCardLocation(data),
        duties: jobCardDutiesText(data),
        phone: CALYVIA_PHONE,
        facility: CALYVIA_FACILITY,
      };
      await this.sendJobCardAssignedSms([{ id: assignedTo, phone: janitorPhone }], variables);
      // The record key stays out of both messages. It is an internal identifier,
      // nothing a reader can act on, and the date, place and duties already
      // identify the card unambiguously.
      await this.notifyManagers(
        `A janitor job card has been created${janitorName ? ` and assigned to ${janitorName}` : ''} for ${variables.date} at ${variables.location}. Duties: ${variables.duties}`,
      );
    }
    if (domain === WorkforceDomainEnum.CHEF && dto.recordType === 'REQUISITION') {
      await this.notifyManagers(
        `Chef requisition${id ? ` (${id})` : ''} submitted for manager review.`,
      );
    }
    if (
      domain === WorkforceDomainEnum.MARKETING &&
      dto.recordType === 'CONTENT' &&
      status === 'Awaiting Approval'
    ) {
      await this.notifyManagers(
        `Marketing content${id ? ` (${id})` : ''} submitted for approval.`,
      );
    }
    return created;
  }

  async updateRecord(actor: WorkforceActor, id: string, dto: UpdateWorkRecordDto): Promise<any> {
    const record = await this.findRecord(id);
    assertDomainAccess(actor, normalizeDomain(record.domain ?? ''), 'write');
    if (!isManagerRole(actor?.role, 'write') && !isRecordOwner(actor, record)) {
      throw new ForbiddenException('You may only update work records you performed or were assigned to.');
    }

    const data: Record<string, any> = dto.data ? { ...(record.data ?? {}), ...dto.data } : record.data ?? {};
    const update: Record<string, any> = {};
    let status = dto.status ?? record.status;
    if (dto.status !== undefined) {
      assertRecordStatus(normalizeDomain(record.domain), record.recordType, dto.status);
      if (dto.status !== record.status) {
        assertStaffMaySetStatus(actor, normalizeDomain(record.domain), record.recordType, dto.status);
      }
    }
    if (record.domain === WorkforceDomainEnum.SECURITY && record.recordType === 'ROOM_INSPECTION') {
      status = roomInspectionResult(data, status);
      data.result = status;
    }
    if (dto.status !== undefined || (record.domain === WorkforceDomainEnum.SECURITY && record.recordType === 'ROOM_INSPECTION')) {
      update.status = status;
    }
    if (dto.title !== undefined) update.title = dto.title;
    if (dto.data !== undefined || (record.domain === WorkforceDomainEnum.SECURITY && record.recordType === 'ROOM_INSPECTION')) {
      update.data = data;
    }
    return this.prisma.staffOperation.update({ where: { id }, data: update });
  }

  async performAction(actor: WorkforceActor, id: string, dto: WorkRecordActionDto): Promise<any> {
    const record = await this.findRecord(id);
    assertDomainAccess(actor, normalizeDomain(record.domain ?? ''), 'write');
    switch (dto.action) {
      case 'accept':
        return this.janitorDecision(actor, record, dto, 'Approved');
      case 'decline':
        return this.janitorDecision(actor, record, dto, 'Declined');
      case 'complete':
        return this.janitorComplete(actor, record, dto);
      case 'verify':
        // Security reports and janitor job cards are both "verified", but they
        // close differently: a job card is done once its work is verified.
        return record.domain === WorkforceDomainEnum.JANITOR
          ? this.janitorVerify(actor, record, dto)
          : this.securityVerify(actor, record, dto);
      case 'check-out':
        return this.securityCheckOut(actor, record, dto);
      case 'resolve':
        return this.resolveIncident(actor, record, dto);
      case 'review-approve':
      case 'review-decline':
        return this.reviewRecord(actor, record, dto);
      default:
        throw new BadRequestException(`Unsupported workforce action "${dto.action}".`);
    }
  }

  private async janitorDecision(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
    status: 'Approved' | 'Declined',
  ): Promise<any> {
    this.assertJanitorCard(record);
    await this.assertAssignedJanitor(actor, record, true);
    const data: Record<string, any> = {
      ...(record.data ?? {}),
      ...(dto.data ?? {}),
      confirmation: status === 'Approved' ? 'Confirmed' : 'Declined',
    };
    if (dto.note) data.note = dto.note;
    if (status === 'Declined') data.reason = dto.note || 'Declined by the janitor.';
    const updated = await this.prisma.staffOperation.update({
      where: { id: record.id },
      data: { status, data },
    });
    await this.notifyManagers(
      `Janitor job card ${record.id ?? ''} was ${status.toLowerCase()}.`,
    );
    return updated;
  }

  private async janitorComplete(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    this.assertJanitorCard(record);
    await this.assertAssignedJanitor(actor, record);
    const actionData = dto.data ?? {};
    const hasDutyInput = Boolean(
      actionData.dutyStatuses ?? actionData.duties ?? actionData.assignedDuties,
    );
    const duties = assertDutyStatuses(listDuties(hasDutyInput ? actionData : record.data));

    let visit: any = null;
    if (actionData.visitId) {
      visit = await this.prisma.staffOperation.findUnique({ where: { id: String(actionData.visitId) } });
    }
    if (!visit) {
      const visits = await this.prisma.staffOperation.findMany({
        where: { domain: WorkforceDomainEnum.JANITOR, recordType: 'VISIT' },
        take: MAX_RECORDS_FETCH,
      });
      visit =
        (visits ?? []).find(
          (row: any) =>
            row.data?.jobCardId === record.id || row.data?.jobCardId === actionData.jobCardId,
        ) ?? null;
    }

    const visitData: Record<string, any> = {
      ...(visit?.data ?? {}),
      ...actionData,
      duties,
      assignedDuties: duties,
      jobCardId: record.id,
    };
    if (visit) {
      visit = await this.prisma.staffOperation.update({
        where: { id: visit.id },
        data: { status: 'Submitted', data: visitData },
      });
    } else {
      visit = await this.prisma.staffOperation.create({
        data: {
          domain: WorkforceDomainEnum.JANITOR,
          recordType: 'VISIT',
          title: record.title ? `Work report — ${record.title}` : 'Janitor work report',
          status: 'Submitted',
          performedBy: this.actorId(actor),
          assignedTo: record.assignedTo ?? null,
          occurredAt: new Date().toISOString(),
          data: visitData,
        },
      });
    }

    const updated = await this.prisma.staffOperation.update({
      where: { id: record.id },
      data: {
        status: 'Submitted for Review',
        data: { ...(record.data ?? {}), ...actionData, duties, visitId: visit?.id ?? null },
      },
    });
    await this.notifyManagers(
      `Janitor work report submitted for job card ${record.id ?? ''}. Status: Submitted for Review.`,
    );
    return updated;
  }

  /**
   * Verifies submitted janitor work and closes the job card. Only the Director
   * or Facility Manager may verify, and never work they recorded themselves.
   */
  private async janitorVerify(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    this.assertManager(actor);
    if (record.recordType !== 'JOB_CARD') {
      throw new BadRequestException('Verification is only available on janitor job cards.');
    }
    const updated = await this.prisma.staffOperation.update({
      where: { id: record.id },
      data: {
        status: 'Closed',
        data: {
          ...(record.data ?? {}),
          ...(dto.data ?? {}),
          verified: true,
          verifiedBy: String(actor.id ?? ''),
          verifiedAt: new Date().toISOString(),
          ...(dto.note ? { verificationNote: dto.note } : {}),
        },
      },
    });
    await this.notifyDirector(`Janitor job card ${record.id ?? ''} was verified and closed.`);
    return updated;
  }

  private async securityVerify(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    this.assertManager(actor);
    if (record.domain !== WorkforceDomainEnum.SECURITY) {
      throw new BadRequestException('Verification is only available on security records.');
    }
    if (record.performedBy && String(record.performedBy) === String(actor.id)) {
      throw new ForbiddenException('A reporter may not verify their own security record.');
    }
    const updated = await this.prisma.staffOperation.update({
      where: { id: record.id },
      data: {
        status: 'Completed',
        data: {
          ...(record.data ?? {}),
          ...(dto.data ?? {}),
          action: 'Completed and verified',
          verified: true,
          ...(dto.note ? { verificationNote: dto.note } : {}),
        },
      },
    });
    await this.notifyDirector(`Security report ${record.id ?? ''} has been completed and verified.`);
    return updated;
  }

  private async securityCheckOut(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    if (record.domain !== WorkforceDomainEnum.SECURITY) {
      throw new BadRequestException('Check-out is only available on security records.');
    }
    const data = record.data ?? {};
    const owner = [record.performedBy, record.assignedTo, data.ownerId, data.securityOfficerId].some(
      (candidate) => Boolean(candidate) && String(candidate) === String(actor.id ?? ''),
    );
    if (actor.role !== UserRole.SECURITY_OFFICER || !owner) {
      throw new ForbiddenException('Only the security officer owning this record may check out.');
    }
    const departure = dto.data?.departure ?? dto.note ?? new Date().toISOString();
    return this.prisma.staffOperation.update({
      where: { id: record.id },
      data: { data: { ...data, ...(dto.data ?? {}), departure } },
    });
  }

  private async resolveIncident(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    if (record.domain !== WorkforceDomainEnum.SECURITY || record.recordType !== 'INCIDENT') {
      throw new BadRequestException('Resolve is only available on security incidents.');
    }
    const reporter =
      actor.role === UserRole.SECURITY_OFFICER &&
      Boolean(record.performedBy) &&
      String(record.performedBy) === String(actor.id);
    if (!isManagerRole(actor.role, 'write') && !reporter) {
      throw new ForbiddenException('Only a manager or the reporting security officer may resolve this incident.');
    }
    return this.prisma.staffOperation.update({
      where: { id: record.id },
      data: {
        status: 'Resolved',
        data: {
          ...(record.data ?? {}),
          ...(dto.data ?? {}),
          resolvedBy: actor.id,
          ...(dto.note ? { resolutionNote: dto.note } : {}),
        },
      },
    });
  }

  private async reviewRecord(
    actor: WorkforceActor,
    record: WorkforceRecordLike,
    dto: WorkRecordActionDto,
  ): Promise<any> {
    this.assertManager(actor);
    const approve = dto.action === 'review-approve';
    const data: Record<string, any> = { ...(record.data ?? {}), ...(dto.data ?? {}) };
    let status: string;

    if (record.domain === WorkforceDomainEnum.CHEF && record.recordType === 'REQUISITION') {
      status = approve ? 'Approved' : 'Declined';
    } else if (record.domain === WorkforceDomainEnum.MARKETING && record.recordType === 'CONTENT') {
      status = approve ? 'Approved' : 'Changes Required';
      const history = Array.isArray(record.data?.history) ? record.data.history : [];
      data.history = [
        ...history,
        {
          action: dto.action,
          by: actor.id,
          note: dto.note ?? null,
          at: new Date().toISOString(),
        },
      ];
    } else {
      throw new BadRequestException('Review is only available on chef requisitions or marketing content.');
    }
    if (dto.note) data.reviewNote = dto.note;
    return this.prisma.staffOperation.update({ where: { id: record.id }, data: { status, data } });
  }

  // ---------------------------------------------------------------------------
  // Work reports
  // ---------------------------------------------------------------------------

  async getReports(actor: WorkforceActor, domainInput: WorkforceDomainEnum | string): Promise<any[]> {
    const domain = normalizeDomain(domainInput);
    assertDomainAccess(actor, domain, 'read');
    return this.domainReports(actor, domain);
  }

  /**
   * Every work report across every domain, for the Director's report section.
   * Staff may only see their own submissions.
   */
  async getAllReports(actor: WorkforceActor, filters?: { domain?: string; from?: string; to?: string }): Promise<any[]> {
    if (!isManagerRole(actor?.role, 'read')) {
      throw new ForbiddenException('Only management may review all work reports.');
    }
    const where: Record<string, any> = {};
    if (filters?.domain) where.domain = normalizeDomain(filters.domain);
    const rows =
      (await this.prisma.staffReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: MAX_RECORDS_FETCH,
      })) ?? [];
    // Resolve who submitted each report so the Director sees names, not ids.
    const ids = [...new Set(rows.map((row: any) => String(row.submittedBy ?? '')).filter(Boolean))];
    const users =
      ids.length && this.prisma.user?.findMany
        ? (await this.prisma.user.findMany({ where: { id: { in: ids } } })) ?? []
        : [];
    const nameById = new Map<string, string>(
      users.map((user: any) => [String(user.id), [user.firstName, user.lastName].filter(Boolean).join(' ').trim()]),
    );
    const fromDay = filters?.from ? dayOf(filters.from) : '';
    const toDay = filters?.to ? dayOf(filters.to) : '';
    return rows
      .filter((row: any) => {
        const day = dayOf(row.createdAt);
        if (fromDay && day < fromDay) return false;
        if (toDay && day > toDay) return false;
        return true;
      })
      .map((row: any) => ({
        id: row.id,
        domain: row.domain,
        reportType: row.reportType,
        periodStart: row.periodStart ?? null,
        periodEnd: row.periodEnd ?? null,
        summary: row.summary,
        challenges: row.challenges ?? null,
        nextSteps: row.nextSteps ?? null,
        notes: row.notes ?? null,
        submittedBy: row.submittedBy ?? null,
        submittedByName: row.submittedBy ? nameById.get(String(row.submittedBy)) ?? null : null,
        createdAt: row.createdAt,
      }));
  }

  async submitReport(actor: WorkforceActor, dto: SubmitStaffReportDto): Promise<any> {
    const domain = normalizeDomain(dto?.domain);
    assertDomainAccess(actor, domain, 'write');
    const report = await this.prisma.staffReport.create({
      data: {
        domain,
        reportType: dto.reportType,
        periodStart: dto.periodStart ?? null,
        periodEnd: dto.periodEnd ?? null,
        summary: dto.summary,
        challenges: dto.challenges ?? null,
        nextSteps: dto.nextSteps ?? null,
        notes: dto.notes ?? null,
        submittedBy: this.actorId(actor),
      },
    });
    await this.notifyManagers(`New ${domain} staff report submitted (${dto.reportType}).`);
    return report;
  }

  // ---------------------------------------------------------------------------
  // Marketing enquiries (lead repository)
  // ---------------------------------------------------------------------------

  private mapLead(row: any): Record<string, any> {
    return {
      id: row?.id,
      enquiryNumber: row?.enquiryNumber ?? row?.enquiry_number ?? null,
      fullName: row?.fullName ?? row?.full_name ?? '',
      phone: row?.phone ?? '',
      email: row?.email ?? null,
      source: row?.source ?? row?.channel ?? null,
      serviceInterest: row?.serviceInterest ?? row?.service_interest ?? null,
      followUpStatus: row?.followUpStatus ?? row?.follow_up_status ?? null,
      nextFollowUpDate: row?.nextFollowUpDate ?? row?.next_follow_up_date ?? null,
      followUpOwner: row?.followUpOwner ?? row?.follow_up_owner ?? null,
      followUpNote: row?.followUpNote ?? row?.follow_up_note ?? null,
      status: row?.status ?? row?.pipelineStatus ?? null,
      createdAt: row?.createdAt ?? row?.created_at ?? null,
    };
  }

  async getLeads(): Promise<Record<string, any>[]> {
    const rows =
      (await this.prisma.lead.findMany({
        orderBy: { createdAt: 'desc' },
        take: MAX_RECORDS_FETCH,
      })) ?? [];
    return rows.map((row: any) => this.mapLead(row));
  }

  async createLead(actor: WorkforceActor, dto: CreateMarketingLeadDto): Promise<Record<string, any>> {
    const phone = KenyaUtils.normalizePhoneNumber(String(dto.phone ?? ''));
    if (!/^\+\d{9,15}$/.test(phone)) {
      throw new BadRequestException('A valid phone number is required for an enquiry.');
    }
    const enquiryNumber = `ENQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const created = await this.prisma.lead.create({
      data: {
        enquiryNumber,
        fullName: dto.fullName,
        phone,
        email: dto.email ?? null,
        source: dto.source,
        serviceInterest: dto.interest ?? null,
        primaryConcern: null,
        status: 'NEW_INQUIRY',
        followUpStatus: dto.followUpStatus ?? 'New',
        nextFollowUpDate: dto.nextFollowUpDate ?? null,
        followUpOwner: dto.owner ?? this.actorId(actor),
        followUpNote: dto.note ?? null,
        ...(dto.dateReceived ? { createdAt: dto.dateReceived } : {}),
      },
    });
    return this.mapLead(created);
  }

  async followUpLead(
    actor: WorkforceActor,
    id: string,
    dto: UpdateLeadFollowUpDto,
  ): Promise<Record<string, any>> {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException(`Enquiry ${id} was not found.`);
    const data: Record<string, any> = {};
    if (dto.followUpStatus !== undefined) data.followUpStatus = dto.followUpStatus;
    if (dto.nextFollowUpDate !== undefined) data.nextFollowUpDate = dto.nextFollowUpDate;
    if (dto.owner !== undefined) data.followUpOwner = dto.owner;
    if (dto.interest !== undefined) data.serviceInterest = dto.interest;
    if (dto.note !== undefined) {
      data.followUpNote = [lead.followUpNote, dto.note].filter(Boolean).join('\n');
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException('At least one follow-up field is required.');
    }
    const updated = await this.prisma.lead.update({ where: { id }, data });
    const phone = KenyaUtils.normalizePhoneNumber(String(lead.phone ?? ''));
    const status = data.followUpStatus ?? lead.followUpStatus ?? '';
    // Phone and status only: no interest, clinical detail or free-text note.
    await this.notifyDirector(`Phone: ${phone}; status: ${status}.`);
    return this.mapLead(updated);
  }

  // ---------------------------------------------------------------------------
  // Approved static chef menu
  // ---------------------------------------------------------------------------

  getMealPlan(): { days: readonly any[]; mealTimes: readonly string[]; notes: readonly string[] } {
    return { days: CHEF.weeklyMenu, mealTimes: CHEF.mealTimes, notes: MEAL_PLAN_NOTES };
  }
}

import { randomBytes } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@calyvia/shared';

import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { CreateJobCardLinkDto, JobCardLinkActionDto } from './dto/job-card-link.dto';

const DEFAULT_LINK_DAYS = 7;
const MAX_LINK_DAYS = 30;
const STAFF_PORTAL_URL = (process.env.STAFF_PORTAL_URL || 'https://portal.calyviawellness.co.ke').replace(/\/+$/, '');
const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

const OPEN_STATUSES = new Set(['ACTIVE', 'ACKNOWLEDGED']);

/**
 * Magic links for casual labourers' job cards.
 *
 * A casual worker is not given a system login. Management mints a link for
 * their job card and it arrives by SMS; opening it shows that one card, and
 * the worker can acknowledge it, tick the duties and mark the work done.
 *
 * The token is the credential: long, random, single-purpose, expiring,
 * revocable, and it never exposes anything but that worker's own card. Because
 * a link cannot authenticate a person, the worker's typed name travels with
 * every action and is recorded alongside it.
 */
@Injectable()
export class JobCardLinkService {
  private readonly logger = new Logger(JobCardLinkService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private communication?: CommunicationService,
  ) {}

  private linkRepo() {
    const repository = (this.prisma as any)?.jobCardLink;
    if (!repository) {
      throw new BadRequestException(
        'Job card links are unavailable. Apply supabase/sql/23_job_card_links.sql.',
      );
    }
    return repository;
  }

  private cardRepo() {
    return (this.prisma as any)?.staffOperation;
  }

  private fullName(row: any): string {
    return [row?.firstName ?? row?.first_name, row?.middleName ?? row?.middle_name, row?.surname]
      .map((part) => String(part ?? '').trim())
      .filter(Boolean)
      .join(' ');
  }

  private async findCard(jobCardId: string): Promise<any> {
    const card = this.cardRepo()?.findUnique ? await this.cardRepo().findUnique({ where: { id: jobCardId } }) : null;
    if (!card) throw new NotFoundException(`Job card ${jobCardId} not found.`);
    return card;
  }

  /**
   * Magic links are for casual labourers only. The worker is looked up in the
   * personnel files by the name on the job card, and must be registered as
   * Casual work — anyone else uses the normal login.
   */
  private async assertCasualWorker(card: any): Promise<{ name: string; phone: string }> {
    const janitorName = String(card?.data?.janitorName ?? '').trim();
    if (!janitorName) {
      throw new BadRequestException('This job card has no named worker to send a link to.');
    }

    const registrations = this.prisma?.staffRegistration?.findMany
      ? (await this.prisma.staffRegistration.findMany({ take: 500 })) ?? []
      : [];
    const match = registrations.find(
      (row: any) => this.fullName(row).toLowerCase() === janitorName.toLowerCase(),
    );

    if (!match) {
      throw new BadRequestException(
        `"${janitorName}" has no personnel file. Open Staff Registration, create their personnel file, and under Employment set Employment type to "Casual". A phone number is needed there too, as that is where the job-card link is sent.`,
      );
    }
    const employmentType = String(match.employmentType ?? match.employment_type ?? '').toLowerCase();
    if (employmentType !== 'casual') {
      throw new BadRequestException(
        `A job-card link is for casual labourers only. "${janitorName}" is registered as ${employmentType || 'an unrecorded employment type'}; give them a system login instead. If they are engaged as casual labour, change Employment > Employment type to "Casual" in their Staff Registration file.`,
      );
    }

    const phone = String(card?.data?.janitorMobileNumber ?? card?.data?.janitorMobile ?? card?.data?.phone ?? '').trim();
    return { name: janitorName, phone };
  }

  private isExpired(row: any): boolean {
    const expires = row?.expiresAt ?? row?.expires_at;
    return Boolean(expires) && new Date(expires).getTime() < Date.now();
  }

  /** A link is usable only while it is open and within its lifetime. */
  private assertUsable(row: any): void {
    if (!row) throw new NotFoundException('This job card link is not valid.');
    const status = String(row.status ?? '');
    if (status === 'COMPLETED') {
      throw new BadRequestException('This job card has already been marked done. The link is now closed.');
    }
    if (status === 'REVOKED') {
      throw new BadRequestException('This link has been withdrawn by the facility.');
    }
    if (this.isExpired(row)) {
      throw new BadRequestException('This link has expired. Ask the facility to send a new one.');
    }
    if (!OPEN_STATUSES.has(status)) {
      throw new BadRequestException('This link is no longer active.');
    }
  }

  private async findByToken(token: string): Promise<any> {
    const clean = String(token ?? '').trim();
    if (!clean) throw new NotFoundException('This job card link is not valid.');
    const rows = this.linkRepo().findMany
      ? (await this.linkRepo().findMany({ where: { token: clean }, take: 1 })) ?? []
      : [];
    return rows[0] ?? null;
  }

  /**
   * Mints a link for one job card and texts it to the casual worker. The card
   * must be assigned to a registered casual labourer.
   */
  async createLink(actor: { id?: string }, dto: CreateJobCardLinkDto) {
    // The job card is named by the route; the body field is optional. Guard it
    // here as well so a direct call cannot fall through to an empty lookup.
    const jobCardId = String(dto?.jobCardId ?? '').trim();
    if (!jobCardId) {
      throw new BadRequestException('A job card must be named in the route: POST /job-cards/:id/links.');
    }
    const card = await this.findCard(jobCardId);
    const worker = await this.assertCasualWorker(card);

    const days = Math.min(MAX_LINK_DAYS, Math.max(1, Number(dto.expiresInDays) || DEFAULT_LINK_DAYS));
    const token = randomBytes(16).toString('base64url');
    const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();

    const row = await this.linkRepo().create({
      data: {
        jobCardId: card.id,
        token,
        casualName: worker.name,
        status: 'ACTIVE',
        expiresAt,
        createdBy: actor?.id || null,
      },
    });

    const url = `${STAFF_PORTAL_URL}/job-card/${token}`;
    await this.sendLinkSms(worker, card, url);

    return {
      id: row.id,
      url,
      expiresAt,
      casualName: worker.name,
      status: 'ACTIVE',
    };
  }

  private async sendLinkSms(worker: { name: string; phone: string }, card: any, url: string) {
    if (!worker.phone || !this.communication?.notifyQuietly) {
      this.logger.warn(`No phone number on file for ${worker.name}; the job-card link was created but not sent.`);
      return;
    }
    await this.communication.notifyQuietly({
      recipient: worker.phone,
      templateKey: 'JOB_CARD_LINK',
      recipientType: 'STAFF',
      variables: {
        worker_name: worker.name,
        location: this.locationText(card),
        duties: this.dutiesText(card),
        link: url,
        facility: FACILITY_NAME,
      },
    });
  }

  /** Where the work is, in words. */
  private locationText(card: any): string {
    return String(card?.data?.location ?? '').trim() || 'the facility';
  }

  /**
   * The duties as one readable line. `dutiesSummary` is the pre-written summary;
   * `duties` is the tick list of `{ title, status }` objects, which would
   * otherwise render as "[object Object]".
   */
  private dutiesText(card: any): string {
    const summary = String(card?.data?.dutiesSummary ?? '').trim();
    if (summary) return summary;
    const duties = Array.isArray(card?.data?.duties) ? card.data.duties : [];
    const titles = duties.map((duty: any) => String(duty?.title ?? '').trim()).filter(Boolean);
    return titles.length ? titles.join('; ') : 'your assigned duties';
  }

  /** Management withdraws a link, for example when someone leaves mid-week. */
  async revoke(id: string) {
    const row = this.linkRepo().findUnique ? await this.linkRepo().findUnique({ where: { id } }) : null;
    if (!row) throw new NotFoundException(`Job card link ${id} not found.`);
    const updated = await this.linkRepo().update({
      where: { id },
      data: { status: 'REVOKED', updatedAt: new Date().toISOString() },
    });
    return { success: true, id, status: updated?.status ?? 'REVOKED' };
  }

  /** Public: what the worker sees when they open the link. */
  async view(token: string) {
    const link = await this.findByToken(token);
    this.assertUsable(link);

    const card = await this.findCard(link.jobCardId ?? link.job_card_id);
    const duties = Array.isArray(card?.data?.duties) ? card.data.duties : [];

    return {
      status: link.status ?? link.status,
      casualName: link.casualName ?? link.casual_name ?? null,
      expiresAt: link.expiresAt ?? link.expires_at ?? null,
      acknowledgedAt: link.acknowledgedAt ?? link.acknowledged_at ?? null,
      card: {
        id: card.id,
        title: card.title ?? null,
        scheduledDate: card.data?.scheduledVisitDate ?? card.occurredAt ?? card.occurred_at ?? null,
        location: card.data?.location ?? null,
        duties: duties.map((duty: any) => ({
          title: String(duty?.title ?? ''),
          status: String(duty?.status ?? 'Not yet marked'),
        })),
        dutiesSummary: card.data?.dutiesSummary ?? null,
        notes: card.data?.notes ?? card.data?.otherDuties ?? null,
      },
    };
  }

  /** Public: the worker records their name and accepts the card. */
  async acknowledge(token: string, dto: JobCardLinkActionDto) {
    const link = await this.findByToken(token);
    this.assertUsable(link);

    const name = this.normaliseName(dto.name);
    const status = String(link.status ?? '') === 'ACKNOWLEDGED' ? 'ACKNOWLEDGED' : 'ACKNOWLEDGED';
    const updated = await this.linkRepo().update({
      where: { id: link.id },
      data: {
        casualName: name,
        status,
        acknowledgedAt: link.acknowledgedAt ?? link.acknowledged_at ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    return { success: true, status: updated?.status ?? 'ACKNOWLEDGED', casualName: name };
  }

  /** Public: the worker ticks duties and adds notes before marking the work done. */
  async saveProgress(token: string, dto: JobCardLinkActionDto) {
    const link = await this.findByToken(token);
    this.assertUsable(link);

    const name = this.normaliseName(dto.name);
    const patch: Record<string, any> = {
      casualName: name,
      updatedAt: new Date().toISOString(),
    };
    if (dto.dutyStatuses) patch.dutyStatuses = JSON.parse(JSON.stringify(dto.dutyStatuses));
    if (dto.notes !== undefined) patch.notes = String(dto.notes ?? '').trim();

    const updated = await this.linkRepo().update({ where: { id: link.id }, data: patch });
    return { success: true, status: updated?.status ?? link.status };
  }

  /**
   * Public: the work is finished. This closes the link for good, records the
   * duty result on the job card for management to verify, and notifies both
   * sides.
   */
  async complete(token: string, dto: JobCardLinkActionDto) {
    const link = await this.findByToken(token);
    this.assertUsable(link);

    const card = await this.findCard(link.jobCardId ?? link.job_card_id);
    const name = this.normaliseName(dto.name);
    const notes = String(dto.notes ?? '').trim();
    const dutyStatuses = dto.dutyStatuses ?? [];

    const existingDuties: any[] = Array.isArray(card?.data?.duties) ? card.data.duties : [];
    const duties = existingDuties.map((duty, index) => {
      const ticked = dutyStatuses.find((item) => String(item?.title) === String(duty?.title));
      return {
        title: String(duty?.title ?? ''),
        status: ticked ? ticked.status : (duty?.status ?? 'Not completed'),
      };
    });

    // Record the outcome where management looks at it.
    await this.cardRepo().update({
      where: { id: card.id },
      data: {
        status: 'Submitted for Review',
        data: {
          ...(card.data ?? {}),
          duties,
          assignedDuties: duties,
          submittedBy: name,
          submittedVia: 'job-card-link',
          submittedAt: new Date().toISOString(),
          ...(notes ? { notes } : {}),
        },
      },
    });

    // Nullifying the link is what makes it a one-time close-out.
    await this.linkRepo().update({
      where: { id: link.id },
      data: {
        casualName: name,
        status: 'COMPLETED',
        completedAt: new Date().toISOString(),
        dutyStatuses: JSON.parse(JSON.stringify(dutyStatuses)),
        notes,
        updatedAt: new Date().toISOString(),
      },
    });

    const completed = duties.filter((duty) => String(duty.status) === 'Completed').length;
    await this.notifyCompletion(name, card, completed, duties.length);

    return {
      success: true,
      status: 'COMPLETED',
      message: 'The job card has been submitted for review. This link is now closed.',
    };
  }

  /** Both sides are told the work is done; the worker's link is dead. */
  private async notifyCompletion(name: string, card: any, completed: number, total: number) {
    const summary = `${completed} of ${total} duties marked done`;
    const cardRef = String(card?.data?.location ?? card?.title ?? 'a job card');

    // The worker.
    const phone = String(card?.data?.janitorMobileNumber ?? card?.data?.janitorMobile ?? card?.data?.phone ?? '').trim();
    if (phone && this.communication?.notifyQuietly) {
      await this.communication.notifyQuietly({
        recipient: phone,
        templateKey: 'JOB_CARD_DONE_WORKER',
        recipientType: 'STAFF',
        variables: {
          worker_name: name,
          summary,
          facility: FACILITY_NAME,
          phone: FACILITY_PHONE,
        },
      });
    }

    // The Director.
    if (this.communication?.notifyQuietly && this.prisma?.user?.findMany) {
      const directors =
        (await this.prisma.user.findMany({ where: { role: UserRole.SUPER_ADMIN, isActive: true } })) ?? [];
      for (const user of directors) {
        const raw = String(user?.phone ?? '').trim();
        if (!raw) continue;
        await this.communication.notifyQuietly({
          recipient: raw,
          templateKey: 'JOB_CARD_DONE_DIRECTOR',
          recipientType: 'STAFF',
          variables: {
            worker_name: name,
            location: cardRef,
            summary,
            facility: FACILITY_NAME,
          },
        });
      }
    }
  }

  private normaliseName(value: unknown): string {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
  }

  /** Management: every link minted for a job card, newest first. */
  async listForJobCard(jobCardId: string) {
    const rows = this.linkRepo().findMany
      ? (await this.linkRepo().findMany({ where: { jobCardId }, take: 50 })) ?? []
      : [];
    return rows.map((row: any) => ({
      id: row.id,
      status: row.status,
      casualName: row.casualName ?? row.casual_name ?? null,
      expiresAt: row.expiresAt ?? row.expires_at ?? null,
      acknowledgedAt: row.acknowledgedAt ?? row.acknowledged_at ?? null,
      completedAt: row.completedAt ?? row.completed_at ?? null,
      createdAt: row.createdAt ?? row.created_at,
      url: `${STAFF_PORTAL_URL}/job-card/${row.token}`,
    }));
  }
}

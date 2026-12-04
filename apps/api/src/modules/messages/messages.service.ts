import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { SendMessageDto } from './dto/messages.dto';

const CALYVIA_FACILITY = 'Calyvia Wellness Center';
const PREVIEW_LENGTH = 60;

/** The signed-in staff member sending or reading messages. */
export interface MessagesActor {
  id: string;
  fullName?: string | null;
}

export interface StaffContact {
  id: string;
  fullName: string;
  email: string | null;
  role: string | null;
}

export interface StaffMessageView {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  readAt: string | Date | null;
  createdAt: string | Date | null;
  /** True when the caller wrote this message (the UI aligns it to the right). */
  mine: boolean;
}

export interface UnreadSummary {
  total: number;
  bySender: Record<string, number>;
}

/** Row keys may come back camelCase (mapped) or snake_case (raw). */
function senderIdOf(row: any): string {
  return String(row?.senderId ?? row?.sender_id ?? '');
}

function recipientIdOf(row: any): string {
  return String(row?.recipientId ?? row?.recipient_id ?? '');
}

function timeOf(value: any): number {
  const time = new Date(value ?? 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function displayName(row: any): string {
  return String(row?.fullName ?? row?.full_name ?? '').trim() || String(row?.email ?? '').trim();
}

/** One line for the SMS: newlines collapsed, capped at about 60 characters. */
export function messagePreview(body: string): string {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > PREVIEW_LENGTH ? `${flat.slice(0, PREVIEW_LENGTH - 3)}...` : flat;
}

@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly communication?: CommunicationService,
  ) {}

  private actorId(actor: MessagesActor): string {
    if (!actor?.id) throw new ForbiddenException('Authenticated user id could not be resolved.');
    return String(actor.id);
  }

  private toView(row: any, currentUserId: string): StaffMessageView {
    const senderId = senderIdOf(row);
    return {
      id: String(row?.id ?? ''),
      senderId,
      recipientId: recipientIdOf(row),
      body: String(row?.body ?? ''),
      readAt: row?.readAt ?? row?.read_at ?? null,
      createdAt: row?.createdAt ?? row?.created_at ?? null,
      mine: senderId === String(currentUserId),
    };
  }

  // ---------------------------------------------------------------------------
  // Contacts
  // ---------------------------------------------------------------------------

  /** Active colleagues the caller may message, ordered by name (caller excluded). */
  async listContacts(currentUserId: string): Promise<StaffContact[]> {
    const rows =
      (await this.prisma.user.findMany({
        where: { isActive: true, id: { not: currentUserId } },
        orderBy: { fullName: 'asc' },
      })) ?? [];
    return rows
      .filter((row: any) => Boolean(row?.id) && String(row.id) !== String(currentUserId))
      .map((row: any) => ({
        id: String(row?.id ?? ''),
        fullName: displayName(row),
        email: (row?.email ?? null) as string | null,
        role: (row?.role ?? null) as string | null,
      }))
      .filter((contact) => Boolean(contact.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  // ---------------------------------------------------------------------------
  // Thread
  // ---------------------------------------------------------------------------

  /**
   * The conversation between the caller and one colleague, oldest first.
   * The colleague's unread messages to the caller are marked read.
   */
  async getThread(currentUserId: string, otherUserId: string): Promise<StaffMessageView[]> {
    await this.markThreadRead(currentUserId, otherUserId);
    const [sent, received] = await Promise.all([
      this.prisma.staffMessage.findMany({
        where: { senderId: currentUserId, recipientId: otherUserId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.staffMessage.findMany({
        where: { senderId: otherUserId, recipientId: currentUserId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const rows = [...(sent ?? []), ...(received ?? [])];
    rows.sort((a: any, b: any) => timeOf(a?.createdAt ?? a?.created_at) - timeOf(b?.createdAt ?? b?.created_at));
    return rows.map((row: any) => this.toView(row, currentUserId));
  }

  /** Marks the colleague's unread messages to the caller as read (best effort). */
  private async markThreadRead(currentUserId: string, otherUserId: string): Promise<void> {
    try {
      const unread =
        (await this.prisma.staffMessage.findMany({
          where: { senderId: otherUserId, recipientId: currentUserId, readAt: null },
        })) ?? [];
      if (unread.length === 0) return;
      const readAt = new Date().toISOString();
      for (const row of unread) {
        const id = row?.id;
        if (!id) continue;
        await this.prisma.staffMessage.update({ where: { id }, data: { readAt } });
      }
    } catch (err: any) {
      // Reading a conversation must never fail because a read receipt could not
      // be written; the badge simply stays until the next load.
      this.logger.warn(`Marking staff messages as read failed: ${err?.message || err}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Unread badge
  // ---------------------------------------------------------------------------

  /** Unread message counts per sender, plus the total, for the sidebar badge. */
  async getUnread(currentUserId: string): Promise<UnreadSummary> {
    const unread =
      (await this.prisma.staffMessage.findMany({
        where: { recipientId: currentUserId, readAt: null },
      })) ?? [];
    const bySender: Record<string, number> = {};
    for (const row of unread) {
      const senderId = senderIdOf(row);
      if (!senderId) continue;
      bySender[senderId] = (bySender[senderId] ?? 0) + 1;
    }
    const total = Object.values(bySender).reduce((sum, count) => sum + count, 0);
    return { total, bySender };
  }

  // ---------------------------------------------------------------------------
  // Sending
  // ---------------------------------------------------------------------------

  async sendMessage(actor: MessagesActor, dto: SendMessageDto): Promise<StaffMessageView> {
    const senderId = this.actorId(actor);
    const body = String(dto?.body ?? '').trim();
    if (!body) throw new BadRequestException('Message text is required.');
    const recipientId = String(dto?.recipientId ?? '').trim();
    if (!recipientId) throw new BadRequestException('A recipient is required.');
    if (recipientId === senderId) {
      throw new BadRequestException('You cannot send a message to yourself.');
    }

    const recipient = await this.prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipient) throw new NotFoundException('The recipient was not found.');

    const created = await this.prisma.staffMessage.create({
      data: { senderId, recipientId, body },
    });

    this.notifyRecipient(actor, recipient, body);
    return this.toView(created, senderId);
  }

  /**
   * Tells the recipient by SMS that a colleague wrote to them. Fire-and-forget:
   * the message is already stored, so a gateway problem is logged and swallowed
   * rather than failing the send.
   */
  private notifyRecipient(actor: MessagesActor, recipient: any, body: string): void {
    try {
      const phone = String(recipient?.phone ?? '').trim();
      if (!phone || !this.communication?.notifyQuietly) return;
      void Promise.resolve(
        this.communication.notifyQuietly({
          recipient: phone,
          templateKey: 'STAFF_MESSAGE',
          recipientType: 'STAFF',
          variables: {
            staff_name: displayName(recipient) || 'Colleague',
            sender_name: String(actor?.fullName ?? '').trim() || 'A colleague',
            facility: CALYVIA_FACILITY,
            preview: messagePreview(body),
          },
        }),
      ).catch(() => undefined);
    } catch {
      this.logger.warn('Staff message SMS notification could not be prepared.');
    }
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateCalendarEventDto, UpdateCalendarEventDto } from './dto/calendar.dto';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** First and last day of the month containing the anchor date. */
function monthRange(anchor: Date): { from: string; to: string } {
  const year = anchor.getFullYear();
  const month = anchor.getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(lastDay)}` };
}

/** First and last day of the month containing the given "YYYY-MM-DD" date. */
function monthRangeOf(date: string): { from: string; to: string } {
  const [year, month] = date.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(lastDay)}` };
}

/**
 * Resolves the inclusive listing range. Missing bounds fall back to the edges
 * of the relevant month so an omitted range means "the current month".
 */
function resolveRange(from?: string, to?: string): { from: string; to: string } {
  if (from && to) {
    if (from > to) {
      throw new BadRequestException('The "from" date must not be after the "to" date.');
    }
    return { from, to };
  }
  if (from) return { from, to: monthRangeOf(from).to };
  if (to) return { from: monthRangeOf(to).from, to };
  return monthRange(new Date());
}

/** Trims text and stores blank values as NULL. */
function normalizeText(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function assertTimeOrder(startTime?: string | null, endTime?: string | null): void {
  if (startTime && endTime && endTime < startTime) {
    throw new BadRequestException('The end time must not be before the start time.');
  }
}

@Injectable()
export class CalendarService {
  constructor(private prisma: PrismaService) {}

  /** Shared calendar entries in an inclusive date range, earliest first. */
  async listEvents(from?: string, to?: string) {
    const range = resolveRange(from, to);
    return this.prisma.calendarEvent.findMany({
      where: { eventDate: { gte: range.from, lte: range.to } },
      orderBy: { eventDate: 'asc', startTime: 'asc' },
    });
  }

  async createEvent(createdById: string | undefined, dto: CreateCalendarEventDto) {
    if (!dto.title?.trim()) {
      throw new BadRequestException('Event title is required.');
    }
    if (!dto.eventDate) {
      throw new BadRequestException('Event date is required.');
    }
    assertTimeOrder(dto.startTime, dto.endTime);

    return this.prisma.calendarEvent.create({
      data: {
        title: dto.title.trim(),
        notes: normalizeText(dto.notes),
        eventDate: dto.eventDate,
        startTime: normalizeText(dto.startTime),
        endTime: normalizeText(dto.endTime),
        category: normalizeText(dto.category),
        createdBy: createdById ?? null,
      },
    });
  }

  async updateEvent(id: string, dto: UpdateCalendarEventDto) {
    const existing = await this.prisma.calendarEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Calendar event not found.');
    }

    const data: Record<string, any> = {};
    if (dto.title !== undefined && dto.title !== null) data.title = dto.title.trim();
    if (dto.eventDate !== undefined && dto.eventDate !== null) data.eventDate = dto.eventDate;
    if (dto.notes !== undefined) data.notes = normalizeText(dto.notes);
    if (dto.startTime !== undefined) data.startTime = normalizeText(dto.startTime);
    if (dto.endTime !== undefined) data.endTime = normalizeText(dto.endTime);
    if (dto.category !== undefined) data.category = normalizeText(dto.category);

    if (Object.keys(data).length === 0) {
      return existing;
    }

    const startTime = 'startTime' in data ? data.startTime : (existing.startTime ?? existing.start_time);
    const endTime = 'endTime' in data ? data.endTime : (existing.endTime ?? existing.end_time);
    assertTimeOrder(startTime, endTime);

    data.updatedAt = new Date();
    return this.prisma.calendarEvent.update({ where: { id }, data });
  }

  async deleteEvent(id: string) {
    const existing = await this.prisma.calendarEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Calendar event not found.');
    }
    await this.prisma.calendarEvent.delete({ where: { id } });
    return { success: true, id };
  }
}

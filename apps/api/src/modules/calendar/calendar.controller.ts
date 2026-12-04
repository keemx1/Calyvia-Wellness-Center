import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CalendarService } from './calendar.service';
import {
  CreateCalendarEventDto,
  ListCalendarEventsQueryDto,
  UpdateCalendarEventDto,
} from './dto/calendar.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { UserRole } from '@calyvia/shared';

@ApiTags('28. Shared Calendar of Events')
@Controller('calendar')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('events')
  @Roles(...Object.values(UserRole))
  @ApiOperation({
    summary: 'List shared calendar events in a date range (defaults to the current month)',
  })
  async listEvents(@Query() query: ListCalendarEventsQueryDto) {
    return this.calendarService.listEvents(query.from, query.to);
  }

  @Post('events')
  @Roles(...Object.values(UserRole))
  @AuditLog({ action: 'CREATE_CALENDAR_EVENT', resource: 'CALENDAR_EVENT' })
  @ApiOperation({ summary: 'Add an entry to the shared day planner' })
  async createEvent(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCalendarEventDto,
  ) {
    return this.calendarService.createEvent(userId, dto);
  }

  @Patch('events/:id')
  @Roles(...Object.values(UserRole))
  @AuditLog({ action: 'UPDATE_CALENDAR_EVENT', resource: 'CALENDAR_EVENT' })
  @ApiOperation({ summary: 'Update the title, notes, date, times or category of a calendar entry' })
  async updateEvent(@Param('id') id: string, @Body() dto: UpdateCalendarEventDto) {
    return this.calendarService.updateEvent(id, dto);
  }

  @Delete('events/:id')
  @Roles(...Object.values(UserRole))
  @HttpCode(HttpStatus.OK)
  @AuditLog({ action: 'DELETE_CALENDAR_EVENT', resource: 'CALENDAR_EVENT' })
  @ApiOperation({ summary: 'Remove an entry from the shared day planner' })
  async deleteEvent(@Param('id') id: string) {
    return this.calendarService.deleteEvent(id);
  }
}

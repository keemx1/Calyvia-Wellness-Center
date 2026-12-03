import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  ALL_WORKFORCE_READ_ROLES,
  ALL_WORKFORCE_WRITE_ROLES,
  LEAD_READ_ROLES,
  LEAD_WRITE_ROLES,
  MEAL_PLAN_ROLES,
  ProcurementCadence,
  READ_MANAGER_ROLES,
  WRITE_MANAGER_ROLES,
} from './constants';
import {
  CreateMarketingLeadDto,
  CreateWorkRecordDto,
  ProcurementReminderDto,
  SubmitStaffReportDto,
  UpdateLeadFollowUpDto,
  UpdateWorkRecordDto,
  WorkRecordActionDto,
  WorkRecordQueryDto,
  WorkforceDomainQueryDto,
} from './dto/workforce.dto';
import { WorkforceActor } from './rules';
import { WorkforceReminderService } from './workforce-reminder.service';
import { WorkforceService } from './workforce.service';

@ApiTags('Workforce (Non-clinical operations)')
@Controller('workforce')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class WorkforceController {
  constructor(
    private readonly service: WorkforceService,
    private readonly reminders: WorkforceReminderService,
  ) {}

  private actor(user: any): WorkforceActor {
    return {
      id: String(user?.id ?? user?.sub ?? ''),
      role: user?.role,
      phone: user?.phone ?? null,
    };
  }

  @Get('overview')
  @Roles(...ALL_WORKFORCE_READ_ROLES)
  @ApiOperation({ summary: 'Role-specific workforce overview: metrics, recent records and alerts' })
  overview(@CurrentUser() user: any, @Query() query: WorkforceDomainQueryDto) {
    return this.service.getOverview(this.actor(user), query.domain);
  }

  @Get('records')
  @Roles(...ALL_WORKFORCE_READ_ROLES)
  @ApiOperation({ summary: 'List work records in a domain (staff see only their own records)' })
  records(@CurrentUser() user: any, @Query() query: WorkRecordQueryDto) {
    return this.service.getRecords(this.actor(user), query);
  }

  @Post('records')
  @Roles(...ALL_WORKFORCE_WRITE_ROLES)
  @AuditLog({ action: 'CREATE_WORKFORCE_RECORD', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Create a prototype work record (task, job card, incident, meal, …)' })
  createRecord(@CurrentUser() user: any, @Body() dto: CreateWorkRecordDto) {
    return this.service.createRecord(this.actor(user), dto);
  }

  @Patch('records/:id')
  @Roles(...ALL_WORKFORCE_WRITE_ROLES)
  @AuditLog({ action: 'UPDATE_WORKFORCE_RECORD', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Update status, title or payload of a work record' })
  updateRecord(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateWorkRecordDto) {
    return this.service.updateRecord(this.actor(user), id, dto);
  }

  @Post('records/:id/action')
  @Roles(...ALL_WORKFORCE_WRITE_ROLES)
  @AuditLog({ action: 'WORKFORCE_RECORD_ACTION', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Perform an authorised workflow action on a work record' })
  performAction(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: WorkRecordActionDto) {
    return this.service.performAction(this.actor(user), id, dto);
  }

  @Get('reports/all')
  @Roles(...READ_MANAGER_ROLES)
  @ApiOperation({ summary: 'Every work report across all domains (Director / management review)' })
  allReports(
    @CurrentUser() user: any,
    @Query('domain') domain?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getAllReports(this.actor(user), { domain, from, to });
  }

  @Get('reports')
  @Roles(...ALL_WORKFORCE_READ_ROLES)
  @ApiOperation({ summary: 'List submitted workforce work reports' })
  reports(@CurrentUser() user: any, @Query() query: WorkforceDomainQueryDto) {
    return this.service.getReports(this.actor(user), query.domain);
  }

  @Post('reports')
  @Roles(...ALL_WORKFORCE_WRITE_ROLES)
  @AuditLog({ action: 'SUBMIT_WORKFORCE_REPORT', resource: 'STAFF_REPORT' })
  @ApiOperation({ summary: 'Submit a work report; Director and Facility Manager are notified' })
  submitReport(@CurrentUser() user: any, @Body() dto: SubmitStaffReportDto) {
    return this.service.submitReport(this.actor(user), dto);
  }

  @Get('leads')
  @Roles(...LEAD_READ_ROLES)
  @ApiOperation({ summary: 'List marketing enquiries (CRM leads register)' })
  leads() {
    return this.service.getLeads();
  }

  @Post('leads')
  @Roles(...LEAD_WRITE_ROLES)
  @AuditLog({ action: 'CREATE_MARKETING_ENQUIRY', resource: 'LEAD' })
  @ApiOperation({ summary: 'Record a marketing enquiry as a new CRM lead' })
  createLead(@CurrentUser() user: any, @Body() dto: CreateMarketingLeadDto) {
    return this.service.createLead(this.actor(user), dto);
  }

  @Patch('leads/:id/follow-up')
  @Roles(...LEAD_WRITE_ROLES)
  @AuditLog({ action: 'UPDATE_ENQUIRY_FOLLOW_UP', resource: 'LEAD' })
  @ApiOperation({ summary: 'Update enquiry follow-up and notify the Director' })
  followUpLead(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateLeadFollowUpDto,
  ) {
    return this.service.followUpLead(this.actor(user), id, dto);
  }

  @Get('meal-plan')
  @Roles(...MEAL_PLAN_ROLES)
  @ApiOperation({ summary: 'Approved static weekly chef menu and meal times' })
  mealPlan() {
    return this.service.getMealPlan();
  }

  @Post('reminders/procurement/trigger')
  @Roles(...WRITE_MANAGER_ROLES)
  @AuditLog({ action: 'TRIGGER_CHEF_PROCUREMENT_REMINDER', resource: 'STAFF_REMINDER' })
  @ApiOperation({ summary: 'Send the chef procurement reminder to active chef users' })
  triggerProcurement(@Body() dto: ProcurementReminderDto) {
    return this.reminders.triggerProcurement((dto.cadence as ProcurementCadence) ?? 'WEEKLY');
  }
}

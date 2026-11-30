import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  ALLOWED_ACTIONS,
  PROCUREMENT_CADENCES,
  WorkforceDomainEnum,
} from '../constants';

export class WorkforceDomainQueryDto {
  @ApiProperty({ enum: WorkforceDomainEnum })
  @IsIn(Object.values(WorkforceDomainEnum))
  domain!: WorkforceDomainEnum;
}

export class WorkRecordQueryDto extends WorkforceDomainQueryDto {
  @ApiPropertyOptional({ description: 'Prototype record type, e.g. TASK, JOB_CARD, INCIDENT' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  status?: string;

  @ApiPropertyOptional({ description: 'ISO date (YYYY-MM-DD or full timestamp), inclusive' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'ISO date (YYYY-MM-DD or full timestamp), inclusive' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class CreateWorkRecordDto {
  @ApiProperty({ enum: WorkforceDomainEnum })
  @IsIn(Object.values(WorkforceDomainEnum))
  domain!: WorkforceDomainEnum;

  @ApiProperty({ example: 'TASK' })
  @IsString()
  @IsNotEmpty()
  recordType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({ example: 'Assigned' })
  @IsString()
  @IsNotEmpty()
  status!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ description: 'User id of the assigned staff member (manager assignment)' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  assignedTo?: string;

  @ApiProperty({ type: Object, description: 'Prototype-specific payload for the work record' })
  @IsObject()
  data!: Record<string, any>;
}

export class UpdateWorkRecordDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;
}

export class WorkRecordActionDto {
  @ApiProperty({ enum: ALLOWED_ACTIONS })
  @IsIn(ALLOWED_ACTIONS as unknown as string[])
  action!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;
}

export class SubmitStaffReportDto {
  @ApiProperty({ enum: WorkforceDomainEnum })
  @IsIn(Object.values(WorkforceDomainEnum))
  domain!: WorkforceDomainEnum;

  @ApiProperty({ example: 'Weekly Report' })
  @IsString()
  @IsNotEmpty()
  reportType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  periodStart?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  periodEnd?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  summary!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  challenges?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nextSteps?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateMarketingLeadDto {
  @ApiProperty({ example: 'John Kamau' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ example: '0712345678' })
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'Date the enquiry was received' })
  @IsOptional()
  @IsDateString()
  dateReceived?: string;

  @ApiProperty({ example: 'WhatsApp' })
  @IsString()
  @IsNotEmpty()
  source!: string;

  @ApiPropertyOptional({ example: 'General enquiry' })
  @IsOptional()
  @IsString()
  interest?: string;

  @ApiProperty({ example: 'New' })
  @IsString()
  @IsNotEmpty()
  followUpStatus!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextFollowUpDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  owner?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateLeadFollowUpDto {
  @ApiPropertyOptional({ example: 'Contacted' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  followUpStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextFollowUpDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  owner?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  interest?: string;
}

export class ProcurementReminderDto {
  @ApiPropertyOptional({ enum: PROCUREMENT_CADENCES, default: 'WEEKLY' })
  @IsOptional()
  @IsIn(PROCUREMENT_CADENCES as unknown as string[])
  cadence?: string;
}

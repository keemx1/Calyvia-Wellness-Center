import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/** Ticks for the card's duties, as `{ title, status }` where status is 'Completed' or not. */
export class JobCardDutyStatusDto {
  @ApiProperty() @IsString() @IsNotEmpty() title!: string;
  @ApiProperty({ enum: ['Completed', 'Not completed'] })
  @IsIn(['Completed', 'Not completed'])
  status!: 'Completed' | 'Not completed';
}

/**
 * Actions on a job-card magic link. A link cannot authenticate anyone, so the
 * worker's typed name travels with every action and is recorded with it.
 */
export class JobCardLinkActionDto {
  @ApiProperty({ description: 'The casual worker’s full name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: [JobCardDutyStatusDto] })
  @IsOptional()
  dutyStatuses?: JobCardDutyStatusDto[];

  @ApiPropertyOptional({ description: 'Anything the worker wants management to know' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateJobCardLinkDto {
  @ApiProperty({ description: 'The job card (staff_operations) to open for the casual worker' })
  @IsString()
  @IsNotEmpty()
  jobCardId!: string;

  @ApiPropertyOptional({ description: 'Link lifetime in days, default 7' })
  @IsOptional()
  @IsString()
  expiresInDays?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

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
  /**
   * The typed name is the whole assertion: a magic link authenticates nobody.
   * Whitespace alone must not satisfy it, so this checks for a visible
   * character rather than merely a non-empty string. The wording matches the
   * prompt on the link page.
   */
  @ApiProperty({ description: 'The casual worker’s full name, typed by them' })
  @IsString({ message: 'Enter your full name before continuing.' })
  @Matches(/\S/, { message: 'Enter your full name before continuing.' })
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
  /**
   * The job card comes from the route (`POST /job-cards/:id/links`), which is
   * unambiguous and cannot disagree with the card being opened. It is accepted
   * here only for callers that send it in the body; the controller overwrites
   * it with the route value. Requiring it in the body would reject the normal
   * call, which legitimately posts an empty object.
   */
  @ApiPropertyOptional({
    description: 'The job card (staff_operations) to open. Optional: taken from the route.',
  })
  @IsOptional()
  @IsString()
  jobCardId?: string;

  /**
   * Deliberately not typed as a string or a number: clients send either, and
   * the service clamps the value to 1–30 days before it is used.
   */
  @ApiPropertyOptional({ description: 'Link lifetime in days, default 7 (1–30)' })
  @IsOptional()
  expiresInDays?: string | number;
}

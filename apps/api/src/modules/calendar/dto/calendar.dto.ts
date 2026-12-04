import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/** Matches an optional "HH:MM" 24-hour clock time. */
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateCalendarEventDto {
  @ApiProperty({ example: 'Family session in Room 2' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  title!: string;

  @ApiPropertyOptional({ example: 'Bring the signed consent form.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @ApiProperty({ description: 'The day the entry belongs to (YYYY-MM-DD)', example: '2026-12-14' })
  @IsDateString()
  eventDate!: string;

  @ApiPropertyOptional({ description: 'Optional start time (HH:MM)', example: '14:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_REGEX, { message: 'startTime must be a 24-hour HH:MM time' })
  startTime?: string;

  @ApiPropertyOptional({ description: 'Optional end time (HH:MM)', example: '15:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_REGEX, { message: 'endTime must be a 24-hour HH:MM time' })
  endTime?: string;

  @ApiPropertyOptional({
    description: 'Free-text grouping, e.g. Clinical, Operations, Maintenance, Family, Administration, Other',
    example: 'Family',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;
}

export class UpdateCalendarEventDto {
  @ApiPropertyOptional({ example: 'Family session in Room 2' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  title?: string;

  @ApiPropertyOptional({ example: 'Bring the signed consent form.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @ApiPropertyOptional({ description: 'The day the entry belongs to (YYYY-MM-DD)', example: '2026-12-14' })
  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @ApiPropertyOptional({ description: 'Optional start time (HH:MM)', example: '14:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_REGEX, { message: 'startTime must be a 24-hour HH:MM time' })
  startTime?: string;

  @ApiPropertyOptional({ description: 'Optional end time (HH:MM)', example: '15:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_REGEX, { message: 'endTime must be a 24-hour HH:MM time' })
  endTime?: string;

  @ApiPropertyOptional({ example: 'Family' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;
}

export class ListCalendarEventsQueryDto {
  @ApiPropertyOptional({
    description: 'Range start (inclusive, YYYY-MM-DD). Defaults to the first day of the current month.',
    example: '2026-12-01',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    description: 'Range end (inclusive, YYYY-MM-DD). Defaults to the last day of the current month.',
    example: '2026-12-31',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

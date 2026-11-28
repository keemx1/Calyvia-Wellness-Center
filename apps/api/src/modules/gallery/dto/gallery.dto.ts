import { Type } from 'class-transformer';
import {
  Allow,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const GALLERY_CATEGORIES = [
  'Interior',
  'Therapy',
  'Outdoors',
  'Rooms',
  'Wellness',
] as const;

export class CreateGalleryImageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;

  @IsOptional()
  @IsIn(GALLERY_CATEGORIES as unknown as string[])
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  // Multipart forms send "true"/"false"; JSON clients send a boolean.
  @IsOptional()
  @Allow()
  isVisible?: boolean | string;
}

export class UpdateGalleryImageDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;

  @IsOptional()
  @IsIn(GALLERY_CATEGORIES as unknown as string[])
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @Allow()
  isVisible?: boolean | string;
}

export class ReorderGalleryImagesDto {
  @Allow()
  ids!: string[];
}

/** Repeated multipart fields arrive as arrays; a single value arrives as a string. */
export class BatchGalleryImageDto {
  @IsOptional()
  @Allow()
  title?: string | string[];

  @IsOptional()
  @Allow()
  alt?: string | string[];

  @IsOptional()
  @IsIn(GALLERY_CATEGORIES as unknown as string[])
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @Allow()
  isVisible?: boolean | string;
}

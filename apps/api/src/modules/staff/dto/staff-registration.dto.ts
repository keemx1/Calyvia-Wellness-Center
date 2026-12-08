import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { UserRole } from '@calyvia/shared';

/**
 * Staff registration from the owner's staff management prototype.
 *
 * A registration is a PERSONNEL FILE, not a login. Saving it must never create
 * or activate a system account: an authorised administrator assigns a role and
 * activates access separately (see the verification section).
 */

export class StaffPersonalDto {
  @ApiProperty() @IsString() @IsNotEmpty() firstName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() middleName?: string;
  @ApiProperty() @IsString() @IsNotEmpty() surname!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() preferredName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dateOfBirth?: string;
  @ApiPropertyOptional({ enum: ['Female', 'Male', 'Other', 'Prefer not to say'] })
  @IsOptional() @IsIn(['Female', 'Male', 'Other', 'Prefer not to say']) gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nationality?: string;
  @ApiProperty() @IsString() @IsNotEmpty() idNumber!: string;
  @ApiProperty() @IsString() @IsNotEmpty() phone!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() altPhone?: string;
  @ApiProperty() @IsString() @IsNotEmpty() email!: string;
  @ApiPropertyOptional({ enum: ['Single', 'Married', 'Separated', 'Divorced', 'Widowed', 'Prefer not to say'] })
  @IsOptional()
  @IsIn(['Single', 'Married', 'Separated', 'Divorced', 'Widowed', 'Prefer not to say'])
  maritalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() address?: string;
  @ApiPropertyOptional({ enum: ['Nairobi', 'Kiambu', 'Machakos', 'Kitui', 'Kajiado', 'Other'] })
  @IsOptional() @IsIn(['Nairobi', 'Kiambu', 'Machakos', 'Kitui', 'Kajiado', 'Other']) county?: string;
  /** Base64 data URL of the staff photograph. */
  @ApiPropertyOptional() @IsOptional() @IsString() photoBase64?: string;
  /** Set true to remove the photograph already on file. */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() removePhoto?: boolean;
}

export class StaffEmploymentDto {
  @ApiPropertyOptional({ description: 'Auto-generated when left blank' })
  @IsOptional() @IsString() employeeNumber?: string;

  @ApiPropertyOptional({
    enum: [
      'Manager',
      'Psychiatric Doctor',
      'Psychiatric Nurse',
      'Counsellor',
      'Addiction Counsellor',
      'Chef',
      'Security Officer',
      'Housekeeper',
      'Administrator',
      'Other',
    ],
  })
  @IsOptional()
  @IsIn([
    'Manager',
    'Psychiatric Doctor',
    'Psychiatric Nurse',
    'Counsellor',
    'Addiction Counsellor',
    'Chef',
    'Security Officer',
    'Housekeeper',
    'Administrator',
    'Other',
  ])
  jobTitle?: string;

  @ApiPropertyOptional({
    enum: [
      'Administration',
      'Clinical Services',
      'Counselling',
      'Nursing',
      'Operations',
      'Kitchen and Catering',
      'Security',
      'Housekeeping',
    ],
  })
  @IsOptional()
  @IsIn([
    'Administration',
    'Clinical Services',
    'Counselling',
    'Nursing',
    'Operations',
    'Kitchen and Catering',
    'Security',
    'Housekeeping',
  ])
  department?: string;

  @ApiPropertyOptional({ enum: ['Permanent', 'Contract', 'Casual', 'Probation'] })
  @IsOptional() @IsIn(['Permanent', 'Contract', 'Casual', 'Probation']) employmentType?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() startDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() probationPeriodMonths?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() probationEnd?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contractStart?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contractEnd?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() reportingManager?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() workStation?: string;

  @ApiPropertyOptional({ enum: ['Active', 'On Leave', 'Suspended', 'Resigned', 'Terminated'] })
  @IsOptional()
  @IsIn(['Active', 'On Leave', 'Suspended', 'Resigned', 'Terminated'])
  employmentStatus?: string;

  /** Restricted HR / finance fields. Stored encrypted. */
  @ApiPropertyOptional() @IsOptional() @IsString() salary?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() allowances?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() salaryMethod?: string;
}

export class StaffStatutoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() kraPin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nssf?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sha?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bankName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bankBranch?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() accountName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() accountNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() paymentMethod?: string;
}

/** Emergency contact and next of kin are separate records. */
export class StaffContactDto {
  @ApiPropertyOptional() @IsOptional() @IsString() fullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relationship?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() altPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() address?: string;
}

export class StaffQualificationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() academicLevel?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() course?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() institution?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() yearCompleted?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() professionalQualification?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() professionalBody?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() registrationNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() licenceNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() licenceExpiry?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() membership?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() experience?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() previousEmployer?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() previousPosition?: string;
}

export class StaffDocumentDto {
  @ApiProperty() @IsString() @IsNotEmpty() category!: string;
  @ApiProperty() @IsString() @IsNotEmpty() fileName!: string;
  @ApiProperty() @IsString() @IsNotEmpty() mimeType!: string;
  /** Base64 file bytes (data URL prefix accepted). */
  @ApiProperty() @IsString() @IsNotEmpty() dataBase64!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() expiryDate?: string;
}

export class StaffVerificationDto {
  @ApiPropertyOptional({ description: 'Checklist item label -> ticked' })
  @IsOptional() @IsObject() checklist?: Record<string, boolean>;
  @ApiPropertyOptional() @IsOptional() @IsString() verifiedBy?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() verificationDate?: string;
  @ApiPropertyOptional({ enum: ['Pending', 'Partially verified', 'Verified'] })
  @IsOptional() @IsIn(['Pending', 'Partially verified', 'Verified']) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() remarks?: string;
}

export class CreateStaffRegistrationDto {
  @ApiProperty({ type: StaffPersonalDto })
  @IsObject() @ValidateNested() @Type(() => StaffPersonalDto)
  personal!: StaffPersonalDto;

  @ApiProperty({ type: StaffEmploymentDto })
  @IsObject() @ValidateNested() @Type(() => StaffEmploymentDto)
  employment!: StaffEmploymentDto;

  @ApiPropertyOptional({ type: StaffStatutoryDto })
  @IsOptional() @ValidateNested() @Type(() => StaffStatutoryDto)
  statutory?: StaffStatutoryDto;

  @ApiPropertyOptional({ type: StaffContactDto })
  @IsOptional() @ValidateNested() @Type(() => StaffContactDto)
  emergencyContact?: StaffContactDto;

  @ApiPropertyOptional({ type: StaffContactDto })
  @IsOptional() @ValidateNested() @Type(() => StaffContactDto)
  nextOfKin?: StaffContactDto;

  @ApiPropertyOptional({ type: [StaffQualificationDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffQualificationDto)
  qualifications?: StaffQualificationDto[];

  @ApiPropertyOptional({ type: [StaffDocumentDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffDocumentDto)
  documents?: StaffDocumentDto[];

  @ApiPropertyOptional({ type: StaffVerificationDto })
  @IsOptional() @ValidateNested() @Type(() => StaffVerificationDto)
  verification?: StaffVerificationDto;
}

/**
 * Completing a personnel file: every section is optional so an administrator can
 * fill in only what is missing on an existing staff member's profile. The
 * classes are genuinely partial at runtime too — an edit must never demand the
 * create-mode mandatory fields.
 */
export class UpdateStaffPersonalDto extends PartialType(StaffPersonalDto) {}
export class UpdateStaffEmploymentDto extends PartialType(StaffEmploymentDto) {}

export class UpdateStaffRegistrationDto {
  @ApiPropertyOptional({ type: UpdateStaffPersonalDto })
  @IsOptional() @ValidateNested() @Type(() => UpdateStaffPersonalDto)
  personal?: UpdateStaffPersonalDto;

  @ApiPropertyOptional({ type: UpdateStaffEmploymentDto })
  @IsOptional() @ValidateNested() @Type(() => UpdateStaffEmploymentDto)
  employment?: UpdateStaffEmploymentDto;

  @ApiPropertyOptional({ type: StaffStatutoryDto })
  @IsOptional() @ValidateNested() @Type(() => StaffStatutoryDto)
  statutory?: StaffStatutoryDto;

  @ApiPropertyOptional({ type: StaffContactDto })
  @IsOptional() @ValidateNested() @Type(() => StaffContactDto)
  emergencyContact?: StaffContactDto;

  @ApiPropertyOptional({ type: StaffContactDto })
  @IsOptional() @ValidateNested() @Type(() => StaffContactDto)
  nextOfKin?: StaffContactDto;

  @ApiPropertyOptional({ type: [StaffQualificationDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffQualificationDto)
  qualifications?: StaffQualificationDto[];

  @ApiPropertyOptional({ type: [StaffDocumentDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffDocumentDto)
  documents?: StaffDocumentDto[];

  @ApiPropertyOptional({ type: StaffVerificationDto })
  @IsOptional() @ValidateNested() @Type(() => StaffVerificationDto)
  verification?: StaffVerificationDto;
}

/**
 * Giving a registered staff member system access. This is the separate
 * administrator action the prototype calls for: the personnel file exists first,
 * and only now is a login created and linked to it.
 */
export class ProvisionStaffAccountDto {
  @ApiProperty({ enum: UserRole, example: UserRole.COUNSELLOR })
  @IsEnum(UserRole, { message: 'A valid institutional system role must be selected' })
  @IsNotEmpty()
  role!: UserRole;

  @ApiProperty({ example: 'TempPass2026!' })
  @IsString()
  @MinLength(8, { message: 'Initial temporary password must be at least 8 characters long.' })
  initialPassword!: string;
}

export class StaffRegistrationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() department?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
}

/** Link (or unlink) a system account to a registered staff member. */
export class LinkStaffAccountDto {
  @ApiPropertyOptional({ description: 'User id to link. Omit to unlink.' })
  @IsOptional() @IsString() @IsNotEmpty() userId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() unlink?: boolean;
}

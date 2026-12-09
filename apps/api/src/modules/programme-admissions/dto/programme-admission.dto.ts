import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

import {
  PROGRAMME_FORM_TYPES,
  PROGRAMME_IDS,
  ProgrammeFormType,
} from '../programme-form-type';

/**
 * One drawn signature with its audit metadata. Keys are signer roles such as
 * `applicant`, `serviceUser` or `witness` so each owner form can define its own
 * signers while retaining the same storage shape.
 */
export interface ProgrammeSignatureCapture {
  signerName?: string;
  signedAt?: string;
  dataUrl?: string;
  witnessName?: string;
  witnessSignedAt?: string;
  witnessDataUrl?: string;
}

/** Flat answers printed onto the owner's Rehabilitation programme templates. */
export class ProgrammeFormDataDto {
  @ApiPropertyOptional() @IsOptional() @IsString() clientName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientAge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() date?: string;

  // Voluntary / involuntary / emergency admission
  @ApiPropertyOptional() @IsOptional() @IsString() applicantName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() applicantAddress?: string;
  /** Base64 image of the applicant's identity document, front and back. */
  @ApiPropertyOptional() @IsOptional() @IsString() applicantIdFront?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() applicantIdBack?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() applicantRole?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() stationName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relationship?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() noRelativeName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() circumstances?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() grounds?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() custodyPeriod?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() recommendedClient?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referringDoctor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() decision?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() decisionDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admittingOfficer?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admittingOfficerName?: string;

  // Consent to treatment
  @ApiPropertyOptional() @IsOptional() @IsString() serviceUserName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admittingStaffName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admittingStaff?: string;

  // Payment agreement — monthly instalments only
  @ApiPropertyOptional() @IsOptional() @IsString() patientName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorFullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() totalAmount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() firstInstalment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() secondInstalment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() secondDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() thirdInstalment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() thirdDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() witnessName?: string;

  // Payment pricing basis — cash rate or a percentage discount
  @ApiPropertyOptional({ enum: ['CASH', 'DISCOUNT'] })
  @IsOptional()
  @IsIn(['CASH', 'DISCOUNT'])
  pricingBasis?: 'CASH' | 'DISCOUNT';
  @ApiPropertyOptional({ example: '10' })
  @IsOptional()
  @IsString()
  discountPercent?: string;
  @ApiPropertyOptional({ example: '26000' })
  @IsOptional()
  @IsString()
  discountAmount?: string;

  // Client surrender list
  @ApiPropertyOptional({ type: Array })
  @IsOptional()
  @IsArray()
  surrenderItems?: Array<Record<string, string>>;
  @ApiPropertyOptional() @IsOptional() @IsString() comments?: string;

  // Published tariff package the instalments and invoice are charged at
  @ApiPropertyOptional({ example: 'rehab-cash-three-months' })
  @IsOptional()
  @IsString()
  tariffPackageId?: string;

  // Payment method - M-Pesa, bank, cash or insurance
  @ApiPropertyOptional({ enum: ['MPESA', 'BANK', 'CASH', 'INSURANCE'] })
  @IsOptional()
  @IsIn(['MPESA', 'BANK', 'CASH', 'INSURANCE'])
  paymentMethod?: 'MPESA' | 'BANK' | 'CASH' | 'INSURANCE';
  @ApiPropertyOptional({ example: 'Jubilee Insurance' })
  @IsOptional()
  @IsString()
  insurerName?: string;
  @ApiPropertyOptional({ example: 'JIL-004412' })
  @IsOptional()
  @IsString()
  insurancePolicyNumber?: string;
  /**
   * Bank payment details, typed by the staff member because they differ per
   * agreement. The M-Pesa paybill is not here: it is fixed and printed from
   * the shared constant, so nobody can type a wrong one.
   */
  @ApiPropertyOptional({ example: 'Equity Bank' })
  @IsOptional()
  @IsString()
  bankName?: string;
  @ApiPropertyOptional({ example: '0100 1234 5678' })
  @IsOptional()
  @IsString()
  bankAccountNumber?: string;

  // Rules acknowledgement
  @ApiPropertyOptional() @IsOptional() @IsString() admissionTime?: string;
  @ApiPropertyOptional({ description: 'Client ticked acceptance of the Rules and Terms and Conditions' })
  @IsOptional()
  @IsBoolean()
  termsAccepted?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() termsAcceptedAt?: string;
}

export class ProgrammeAdmissionFormDto {
  @ApiProperty({ enum: PROGRAMME_FORM_TYPES })
  @IsIn(PROGRAMME_FORM_TYPES)
  formType!: ProgrammeFormType;

  @ApiProperty({ type: ProgrammeFormDataDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ProgrammeFormDataDto)
  formData!: ProgrammeFormDataDto;

  @ApiPropertyOptional({ type: Object, description: 'Signer role → drawn signature and metadata' })
  @IsOptional()
  @IsObject()
  signatures?: Record<string, ProgrammeSignatureCapture>;

  @ApiPropertyOptional() @IsOptional() @IsString() completedAt?: string;
}

export class CreateProgrammeAdmissionDto {
  @ApiProperty({ example: 'uuid-patient-id' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiPropertyOptional({ example: 'uuid-admission-id' })
  @IsOptional()
  @IsString()
  admissionId?: string;

  @ApiProperty({ enum: PROGRAMME_IDS })
  @IsIn(PROGRAMME_IDS)
  programmeId!: string;

  @ApiProperty({ example: 'Rehabilitation' })
  @IsString()
  @IsNotEmpty()
  programmeName!: string;

  @ApiProperty({ enum: ['INPATIENT', 'OUTPATIENT'] })
  @IsIn(['INPATIENT', 'OUTPATIENT'])
  mode!: 'INPATIENT' | 'OUTPATIENT';

  @ApiProperty({ enum: ['VOLUNTARY', 'INVOLUNTARY', 'EMERGENCY'] })
  @IsIn(['VOLUNTARY', 'INVOLUNTARY', 'EMERGENCY'])
  admissionType!: 'VOLUNTARY' | 'INVOLUNTARY' | 'EMERGENCY';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  emergency?: boolean;

  @ApiPropertyOptional({ description: 'Groups all documents produced by one wizard run.' })
  @IsOptional()
  @IsString()
  batchId?: string;

  @ApiProperty({ type: [ProgrammeAdmissionFormDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProgrammeAdmissionFormDto)
  forms!: ProgrammeAdmissionFormDto[];
}

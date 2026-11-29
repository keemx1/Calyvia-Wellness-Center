import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

import { CLINICAL_FORM_TYPES, ClinicalFormType } from '../clinical-form-type';

/**
 * Flat answer keys used by all seven owner-controlled PDF templates. Fields are
 * optional because a form may legitimately be saved before every section is
 * complete. Signatures are typed names captured by staff, not drawn images.
 */
export class ClinicalFormDataDto {
  @ApiPropertyOptional() @IsOptional() @IsString() clientName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientAge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nationality?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() idPassportNumber?: string;

  // Treatment discharge summary
  @ApiPropertyOptional() @IsOptional() @IsString() reportDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralSource?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dischargeDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() levelOfCare?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() lengthOfTreatment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() initialReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() reasonsForDischarge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() servicesProvided?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dischargeSummary?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clinicianName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clinicianSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clinicianSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientNameConfirmation?: string;

  // Referral letter
  @ApiPropertyOptional() @IsOptional() @IsString() referralDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() escortName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() escortPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientGender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinAge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinGender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contactPerson?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relationship?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() briefHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() problemAreas?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() progressMade?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() stuckPoints?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() prognosis?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() familyInvolvement?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() plan?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() reporterName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() reporterDesignation?: string;

  // Involuntary admission form
  @ApiPropertyOptional() @IsOptional() @IsString() applicantName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() applicantAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relatedPerson?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relationshipDetails?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() noRelativeName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() circumstances?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() recommendedClient?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referringDoctor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() applicantSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() decision?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admittingOfficer?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objectives?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() resourcesRequired?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objectivesWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objectivesWhere?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objectivesClientComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objectivesClientSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clinicalInterventions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() interventionResources?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() interventionWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() interventionWhere?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() interventionClientComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() interventionClientSignature?: string;

  // Discharge clearance
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clearanceDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() treatmentBalance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() medicationBalance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() doctorBalance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() otherBalance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() receiverName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() receiverSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() companySeal?: string;

  // Client consent
  @ApiPropertyOptional() @IsOptional() @IsString() clientSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorSignatureDate?: string;

  // Authorization to release information
  @ApiPropertyOptional() @IsOptional() @IsString() recipients?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() informationTypes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() disclosurePurpose?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() expiryDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() expiryEvent?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() expiryCondition?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() witnessName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() witnessDate?: string;

  // Aftercare agreement
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareDischargeDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareClientSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareClientSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareSponsorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareSponsorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareSponsorSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coordinatorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coordinatorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coordinatorSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareCounsellorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aftercareCounsellorSignatureDate?: string;
}

export class CreateClinicalFormDto {
  @ApiProperty({ example: 'uuid-patient-id' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiPropertyOptional({ example: 'uuid-admission-id' })
  @IsOptional()
  @IsString()
  admissionId?: string;

  @ApiProperty({ enum: CLINICAL_FORM_TYPES })
  @IsIn(CLINICAL_FORM_TYPES)
  formType!: ClinicalFormType;

  @ApiProperty({ type: ClinicalFormDataDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ClinicalFormDataDto)
  formData!: ClinicalFormDataDto;
}

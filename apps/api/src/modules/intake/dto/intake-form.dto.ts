import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/**
 * Every field printed on the owner's two-page admission and client intake
 * form. Values are intentionally optional so staff can complete the form even
 * when a client cannot answer every question at admission.
 */
export class AdmissionIntakeFormDto {
  @ApiPropertyOptional() @IsOptional() @IsString() admissionDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() admissionTime?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referredBy?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() causeOfAdmission?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() programMode?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() admissionNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientSurname?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() firstName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() lastName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() age?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nationality?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() placeOfBirth?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() orderOfBirth?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() idPassportNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() currentResidence?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() postalAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() postalCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cellPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() maritalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() numberOfChildren?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() languageSpoken?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() educationLevel?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinRelationship?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextOfKinEmail?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() presentingProblems?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drugsOfChoice?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() onsetOfUse?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() frequencyOfUse?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mentalStatusMood?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sleepPattern?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() violentBehavior?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() allergies?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() currentMedication?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() generalHealthHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() psychiatricHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() previousAdmissions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() significantMedicalProblems?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() everSuicidal?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() suicideAttemptHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() familyMentalIllness?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() familyAddictions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() familySuicideHomicide?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() everArrested?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() arrestDetails?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() arrestReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() currentLegalUndertaking?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() legalDetails?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() otherObservations?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact1Name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact1Phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact2Name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact2Phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact3Name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() emergencyContact3Phone?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() patientFullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorFullName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() patientSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() patientSignatureDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() administratorCounsellor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() administratorSignature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() administratorSignatureDate?: string;
}

export class CreateIntakeFormDto {
  @ApiProperty({ example: 'uuid-patient-id' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiPropertyOptional({ example: 'uuid-admission-id' })
  @IsOptional()
  @IsString()
  admissionId?: string;

  @ApiProperty({ type: AdmissionIntakeFormDto })
  @ValidateNested()
  @Type(() => AdmissionIntakeFormDto)
  intakeForm!: AdmissionIntakeFormDto;
}

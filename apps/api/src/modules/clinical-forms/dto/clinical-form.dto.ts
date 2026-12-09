import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { CLINICAL_FORM_TYPES, ClinicalFormType } from '../clinical-form-type';

/**
 * Drawn signature captured by the admin SignatureCapture widget: a canvas PNG
 * plus the signer's typed full name and the moment it was applied.
 */
export class SignatureDto {
  @ApiPropertyOptional() @IsOptional() @IsString() signerName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() signedAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dataUrl?: string;
}

/** One row of the Counselling Session Plan grid (max 12 weeks). */
export class SessionPlanWeekDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? value : Number(value)))
  @IsInt()
  @Min(1)
  @Max(12)
  weekNo?: number;

  @ApiPropertyOptional() @IsOptional() @IsString() dateFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dateTo?: string;

  // Cell marks: '' (blank), 'tick' or 'x'.
  @ApiPropertyOptional({ enum: ['', 'tick', 'x'] }) @IsOptional() @IsString() personal?: string;
  @ApiPropertyOptional({ enum: ['', 'tick', 'x'] }) @IsOptional() @IsString() psychiatric?: string;
  @ApiPropertyOptional({ enum: ['', 'tick', 'x'] }) @IsOptional() @IsString() spiritual?: string;
  @ApiPropertyOptional({ enum: ['', 'tick', 'x'] }) @IsOptional() @IsString() family?: string;
  @ApiPropertyOptional({ enum: ['', 'tick', 'x'] }) @IsOptional() @IsString() others?: string;
}

/** One weekly SOAP note; each session becomes its own page in the PDF. */
export class SoapSessionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() sessionNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() date?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() time?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() duration?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() subjective?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objective?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() assessment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() plan?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorName?: string;
  @ApiPropertyOptional({ type: SignatureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignatureDto)
  counsellorSignature?: SignatureDto;
  @ApiPropertyOptional() @IsOptional() @IsString() nextSession?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextSessionTime?: string;
}

/**
 * Flat answer keys for the four owner-controlled PDF templates. Fields are
 * optional because a form may legitimately be saved before every section is
 * complete; structured sections (weeks, sessions) and drawn signatures live
 * alongside them.
 */
export class ClinicalFormDataDto {
  // Prefill / shared client details
  @ApiPropertyOptional() @IsOptional() @IsString() clientName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientAge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nationality?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() idPassportNumber?: string;

  // Bio psychosocial intake
  @ApiPropertyOptional() @IsOptional() @IsString() intakeDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dateOfBirth?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() age?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() maritalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() placeOfResidence?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() postalAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() significantOther?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() relationship?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() soPostal?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() soPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralSource?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() referralEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() additionalContacts?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() longestSobriety?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() blackouts?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() convulsions?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hallucinations?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() memoryLoss?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() aaNa?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() psychotherapy?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() treatmentCentre?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() otherCounselling?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mentalHealthTreated?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mentalHealthExpound?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() onMedications?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() medicationNames?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() violenceHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() presentation?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientPerception?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() medicalIllness?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hospRequired?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hospWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hospWhere?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() tbIllness?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() tbTreatment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() allergies?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduPrimary?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduSecondary?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduCollege?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduDiploma?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduDegree?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduPostGrad?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() eduOther?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() schoolExperience?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() schoolExplain?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() presentEmployment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() carerSatisfaction?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() carerExplain?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() jobsLastFiveYears?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fired?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() firedCircumstances?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() alcoholJobLoss?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() alcoholExplain?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() arrested?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() arrestCount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() arrestReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drugArrestYes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drugArrestExplain?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() convicted?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() convictedWhy?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sexuallyActive?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() firstSexAge?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sexualOrientation?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() riskySex?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() unprotectedSex?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() transactionalSex?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() stiYes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() stiWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() stiTreatment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hivTested?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hivTestedWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() hivStatus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() reproductiveHealth?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rapeVictim?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rapeWhen?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rapeCircumstances?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sexualAttitudes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() birthOrder?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() siblingsInfo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() mentalHealthFamily?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() domesticViolenceFamily?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() separationDetails?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() boysCount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() girlsCount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() domesticViolenceHistory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() pastStressors?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1Drug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1Mode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1FirstUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1Freq?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1Qty?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug1LastUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2Drug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2Mode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2FirstUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2Freq?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2Qty?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug2LastUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3Drug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3Mode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3FirstUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3Freq?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3Qty?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug3LastUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4Drug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4Mode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4FirstUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4Freq?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4Qty?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() drug4LastUsed?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fatherAlive?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fatherAod?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() fatherComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() motherAlive?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() motherAod?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() motherComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() brothersAlive?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() brothersAod?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() brothersComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sistersAlive?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sistersAod?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sistersComments?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() needsAssessment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() treatmentRecommendations?: string;

  // Counselling consent
  @ApiPropertyOptional() @IsOptional() @IsString() institution?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() consentDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() clientSignDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() counsellorSignDate?: string;

  // SOAP notes
  @ApiPropertyOptional() @IsOptional() @IsString() serviceUserCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() date?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() time?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() duration?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sessionNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() subjective?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() objective?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() assessment?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() plan?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextSession?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nextSessionTime?: string;

  // Counselling session plan
  @ApiPropertyOptional() @IsOptional() @IsString() admissionDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;

  // Family Conjoint Form — one set per family session. The five numbered slots
  // of "family members present" on the paper form.
  @ApiPropertyOptional({ description: 'Family member present, slot 1' })
  @IsOptional() @IsString() familyMember1?: string;
  @ApiPropertyOptional({ description: 'Family member present, slot 2' })
  @IsOptional() @IsString() familyMember2?: string;
  @ApiPropertyOptional({ description: 'Family member present, slot 3' })
  @IsOptional() @IsString() familyMember3?: string;
  @ApiPropertyOptional({ description: 'Family member present, slot 4' })
  @IsOptional() @IsString() familyMember4?: string;
  @ApiPropertyOptional({ description: 'Family member present, slot 5' })
  @IsOptional() @IsString() familyMember5?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() issuesRaised?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() conclusion?: string;
  /** Prefilled from the signed-in clinician and correctable. */
  @ApiPropertyOptional() @IsOptional() @IsString() therapistName?: string;

  // Aftercare Agreement - the blanks on the owner's template. `clientSignDate`
  // and `counsellorSignDate` are shared with the consent form above.
  @ApiPropertyOptional() @IsOptional() @IsString() dischargeDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coordinatorName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sponsorSignDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() coordinatorSignDate?: string;

  @ApiPropertyOptional({ type: SignatureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignatureDto)
  sponsorSignature?: SignatureDto;

  @ApiPropertyOptional({ type: SignatureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignatureDto)
  coordinatorSignature?: SignatureDto;

  // Drawn signatures
  @ApiPropertyOptional({ type: SignatureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignatureDto)
  clientSignature?: SignatureDto;

  @ApiPropertyOptional({ type: SignatureDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SignatureDto)
  counsellorSignature?: SignatureDto;

  // Counselling Session Plan rows (locked once saved).
  @ApiPropertyOptional({ type: [SessionPlanWeekDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SessionPlanWeekDto)
  weeks?: SessionPlanWeekDto[];

  // SOAP note sessions (locked once saved).
  @ApiPropertyOptional({ type: [SoapSessionDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SoapSessionDto)
  sessions?: SoapSessionDto[];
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

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateProgrammeAdmissionDto } from './dto/programme-admission.dto';

/**
 * The wizard sends whatever the operator has filled in, and the global
 * validation pipe rejects the whole request if it contains a key the DTO does
 * not declare. That is a whole admission failing because of one stray field,
 * which is exactly what happened when a prefilled key was not declared here.
 *
 * These run the same whitelist the pipe runs, over a payload shaped the way the
 * wizard builds it, so a key added on either side is caught here rather than by
 * somebody trying to register a patient.
 */
describe('ProgrammeAdmission form payload', () => {
  const submit = async (formData: Record<string, unknown>) =>
    validate(
      plainToInstance(CreateProgrammeAdmissionDto, {
        patientId: 'patient-1',
        programmeId: 'rehabilitation',
        programmeName: 'Rehabilitation',
        mode: 'INPATIENT',
        admissionType: 'VOLUNTARY',
        emergency: false,
        batchId: 'batch-1',
        forms: [
          {
            formType: 'VOLUNTARY_ADMISSION',
            formData,
            signatures: {},
            completedAt: new Date().toISOString(),
          },
        ],
      }),
      { whitelist: true, forbidNonWhitelisted: true },
    );

  it('accepts every answer the prefill fills in', async () => {
    // These are the values the wizards seed before the operator touches
    // anything: the client, the date, and the officer running the admission.
    const errors = await submit({
      clientName: 'Kenneth Gikunda',
      patientName: 'Kenneth Gikunda',
      serviceUserName: 'Kenneth Gikunda',
      recommendedClient: 'Kenneth Gikunda',
      applicantName: 'Kenneth Gikunda',
      admittingOfficer: 'Jane Admin',
      admittingStaffName: 'Jane Admin',
      admittingStaff: 'Jane Admin',
      date: '09/12/2026',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts the answers the admission forms actually collect', async () => {
    const errors = await submit({
      applicantAddress: 'Ruiru, Kiambu',
      relationship: 'Brother',
      noRelativeName: '',
      circumstances: 'The client refused voluntary admission.',
      referringDoctor: 'Dr. Wanjiku',
      decision: 'Admitted',
      decisionDate: '09/12/2026',
      witnessName: 'Mary Wanjiku',
      comments: 'None',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts the surrender list and the rules acceptance', async () => {
    const errors = await submit({
      surrenderItems: [{ item: 'Phone', date: '2026-12-09' }],
      termsAccepted: true,
      termsAcceptedAt: '2026-12-09',
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects a field nothing declares, rather than saving half an admission', async () => {
    const errors = await submit({ clientName: 'Kenneth Gikunda', somethingNew: 'x' });

    expect(errors.length).toBeGreaterThan(0);
  });
});

import { PDFDocument } from 'pdf-lib';
import { buildPaymentSchedule, tariffPackageById } from '@calyvia/shared';

import { ProgrammeAdmissionPdfService } from './programme-admission-pdf.service';
import { ProgrammeFormType } from './programme-form-type';

describe('payment agreement schedule of charges', () => {
  it('appends the service breakdown and totals after the agreement', async () => {
    const pkg = tariffPackageById('rehab-cash-three-months')!;
    const schedule = buildPaymentSchedule(pkg, 'CASH', 0);
    const service = new ProgrammeAdmissionPdfService();

    const result = await service.generate({
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      fields: {
        patientName: 'Amina Otieno',
        paymentMethod: 'MPESA',
        totalAmount: '260,000',
        firstInstalment: '100,000',
        secondInstalment: '80,000',
        thirdInstalment: '80,000',
      } as any,
      schedule,
    });

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(1).getHeight()).toBeCloseTo(841.7, 1);
  });

  it('shows the discount as its own line when one is applied', () => {
    const schedule = buildPaymentSchedule(tariffPackageById('rehab-cash-three-months')!, 'DISCOUNT', 10);
    expect(schedule.baseTotalKES).toBe(260000);
    expect(schedule.payableTotalKES).toBe(234000);
    expect(schedule.discountKES).toBe(26000);
  });
});

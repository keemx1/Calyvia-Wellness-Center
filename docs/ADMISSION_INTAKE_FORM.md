# Admission & Client Intake Form

The full two-page `ADMISSION AND INTAKE FORM.pdf` is captured in the
**Register Patient** modal in the patient dashboard. The same form is also
available in **CRM → Admissions & Referrals → Admit Patient** for staff who
admit an already-registered patient.

When registration or admission is saved:

1. `POST /api/v1/patients` (or `POST /api/v1/crm/admissions`) creates the record
   exactly as before.
2. The nested `intakeForm` object is stored in `public.admission_intake_forms`.
3. The owner's form template (`apps/api/assets/admission-intake-form.pdf`) is
   filled and uploaded to the private `patient-documents` bucket under
   `intake/<patientId>/`.
4. The generated PDF is listed on the patient dashboard under **Intake Forms**
   and can be downloaded through `GET /api/v1/intake-forms/:id/pdf`.

Welcome SMS/WhatsApp messages are untouched: they are sent only by patient
registration in `PatientsService.create()`.

## One-time database setup

Run [`supabase/sql/15_admission_intake_forms.sql`](../supabase/sql/15_admission_intake_forms.sql)
in the Supabase SQL editor. It is idempotent and safe to re-run. The PDF itself
uses the existing private `patient-documents` bucket, so no new storage bucket
is required.

## Verification

- `npm test --workspace=@calyvia/api -- --runInBand src/modules/intake`
- `npm run build --workspace=@calyvia/api`
- `npm run build --workspace=@calyvia/admin`

After deployment, admit a patient with the form completed, open the patient
dashboard, select **Intake Forms**, and download the PDF.

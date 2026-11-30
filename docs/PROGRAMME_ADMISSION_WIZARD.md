# Programme admission wizard (Rehabilitation)

The patient chart now has a **Programme Admission** tab. It implements the owner's administration sequence for Rehabilitation. Other programmes are visible in step 1 but disabled until their form sets are supplied; the old Admission Intake Form remains available for Teen Wellness/Detox under **Intake Forms** and is no longer part of the Rehab flow.

## Workflow

1. **Programme** — Rehab, Teen Wellness, Detox, Counselling & Psychotherapy, Aftercare. Only Rehab is enabled.
2. **Care mode** — In patient or Out patient.
3. **Admission route** — Voluntary or Involuntary. The **Emergency** checkbox at the bottom adds the Application for Emergency Admission as an extra form after the selected route; it does not replace it.
4. **Owner forms** — Consent to Treatment, Payment Agreement, Client Surrender List, Rules and Regulations.
5. **Review & save** — optionally link the documents to an admission record, then save the whole bundle.

The API returns one signed PDF per form and all documents share a `batchId` so they can be treated as one admission packet.

## Forms and signers

| Form | Signers |
|---|---|
| Voluntary Admission | Client/applicant + admitting officer |
| Involuntary Admission | Applicant (relative/authorised person) + admitting officer |
| Emergency Admission | Applicant (police/administrative officer/chief) + admitting officer |
| Consent to Treatment | Service user + admitting staff |
| Payment Agreement | Parent/guardian/sponsor + Calyvia staff witness |
| Client's Surrender List | Client + Calyvia staff |
| Rules and Regulations | Client + Calyvia staff witness |

## Signature capture

The agreed hybrid method is used:

- the signer draws on an on-screen canvas (mouse, touch or stylus);
- the signer types their full name and selects the date;
- the authenticated staff member performing the entry is recorded by the API as `createdBy`;
- the drawn PNG is embedded into the generated PDF and the full capture (image, name, timestamp, staff id) is stored in `programme_admission_forms.form_data`;
- the signer name is also printed next to the drawn image to keep the document legible.

A form step cannot be completed until every required signer has a drawn signature, typed name and date.

## Payment plan

The one-time option was removed. Rehab has **three monthly instalments only**, prefilled from the three-month cash schedule (100,000 / 80,000 / 80,000 KES, total 260,000). Staff can edit the instalment amounts and the dates for months 2 and 3. Outpatient amounts are left blank until a separate outpatient charge sheet is supplied.

## Deployment / setup

Apply the new table migration once in the Supabase SQL editor:

```sql
-- supabase/sql/18_programme_admission_forms.sql
```

The seven owner PDF templates are stored in `apps/api/assets/programmes/rehab/` and are copied into the API Docker image with the rest of `assets`. They are private; the portal downloads completed documents through `GET /api/v1/programme-admissions/:id/pdf` or uses short-lived signed URLs from the list endpoint.

## API

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/v1/programme-admissions` | Save a bundle of completed forms, generate and privately store PDFs |
| `GET` | `/api/v1/patients/:patientId/programme-admissions` | List saved documents for a patient |
| `GET` | `/api/v1/programme-admissions/:id/pdf` | Download a completed signed PDF |

Write access is limited to Super Admin, Facility Admin, Medical Director, Admissions Front Desk, Doctor/Psychiatrist, Nurse and Counsellor. Read access additionally includes Management Executive.

## Tests

```powershell
npm test --workspace=@calyvia/api -- --testPathPattern=programme-admission
npm run build --workspace=@calyvia/admin
```

# Patient Clinical Forms

The patient dashboard now has a **Clinical Forms** tab. Staff can complete the
owner's official forms against a patient record, and the system saves both the
structured answers and a PDF filled onto the original stationery.

## Included forms

1. Treatment Discharge Summary
2. Referral Letter
3. Involuntary Admission Form
4. Client Discharge Clearance Form
5. Client Consent Form
6. Authorization to Release Information
7. Aftercare Agreement

Templates are stored in `apps/api/assets/forms/` and are copied into the API
Docker image by `apps/api/Dockerfile`. They are never exposed as public static
files.

## Workflow

1. Open a patient from **Patient Registry**.
2. Select **Clinical Forms**.
3. Click **New form** and choose the document.
4. Saved patient details are pre-filled; complete the remaining fields.
5. Signatures are typed names plus dates, as required by the owner's forms.
6. Click **Save & generate PDF**.

Each completed form appears in the patient's **Clinical Forms** list and can be
downloaded through `GET /api/v1/clinical-forms/:id/pdf`.

## Data model

Answers are stored in `public.clinical_forms.form_data` and the generated PDF is
stored in the private `patient-documents` bucket under `forms/<patientId>/`.
Only the authenticated NestJS service role can read or write the table; the
admin portal receives short-lived signed URLs or downloads through the API.
The API routes are guarded by `JwtAuthGuard` and explicit `RolesGuard` roles.

## One-time database setup

Run [`supabase/sql/16_clinical_forms.sql`](../supabase/sql/16_clinical_forms.sql)
in the Supabase SQL editor. It is idempotent and safe to re-run. Run it after
`15_admission_intake_forms.sql`.

## Manual verification

After deployment:

- Create a test form for a non-production patient.
- Download the PDF and confirm the owner's letterhead, headings, table rows and
  typed signatures appear in the correct places.
- Confirm the form appears in the patient dashboard list after a page refresh.
- Confirm `anon` and authenticated Supabase clients cannot select from
  `public.clinical_forms` directly.

## Notes

- Involuntary Admission table fields accept one item per line; each line is
  written to its own row on page two.
- Balance fields in the discharge clearance form are plain text so staff can
  enter exact amounts, including `Nil` or `Cleared`.
- No welcome SMS or WhatsApp messages are sent by this flow. Welcome messages
  remain tied only to patient registration.

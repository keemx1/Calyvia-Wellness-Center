# Programmes, Services and Invoicing

The patient dashboard now has a **Programmes** tab. Staff select a service,
choose **Inpatient** or **Outpatient**, select a package, and click
**Create invoice**. The invoice appears immediately in:

- the patient dashboard **Billing** tab; and
- the global **Billing** section.

No additional database migration is needed for the catalogue itself: the
selection is recorded as invoice line items and in the invoice notes, e.g.
`Programme: Rehabilitation | Package: Three-month residential programme — cash | Mode: INPATIENT`.

## Services

| Service | Modes | Prices currently available |
| --- | --- | --- |
| Rehabilitation | Inpatient, Outpatient | Cash KES 260,000; insurance KES 330,000 for the three-month inpatient programme. Outpatient pricing pending. |
| Teen Wellness | Inpatient, Outpatient | Six published outpatient packages plus add-ons. Inpatient pricing pending. |
| Detoxification | Inpatient, Outpatient | Outpatient KES 25,000; inpatient KES 35,000; extra inpatient day KES 3,500. |
| Counselling & Psychotherapy | Inpatient, Outpatient | Charge sheet pending. |
| Recovery Aftercare | Outpatient only | Phase 1 KES 22,500; Phase 2 KES 15,000; full six-month pathway KES 37,500; add-ons. |

Packages without a published charge are shown as **Price to be added** and
their invoice button is disabled. Use the manual **New invoice** form until the
missing charge sheets are added.

## Source PDFs

- `REHABILITATION PROGRAMME.pdf`
- `PROFESSIONAL SUPPORT FOR TEENAGERS.pdf`
- `DETOXIFICATION SERVICES.pdf`
- `RECOVERY AFTERCARE PROGRAMME.pdf`

The catalogue lives in
[`apps/admin/src/components/ProgrammeCatalogue.ts`](../apps/admin/src/components/ProgrammeCatalogue.ts)
so packages and prices can be updated in one place. Once the
Counselling & Psychotherapy charge sheet and the separate inpatient/teen or
outpatient rehabilitation prices are shared, add them there.

## Billing behaviour

- One invoice is created per selected package, with one line item per month,
  session or phase as printed in the owner's PDF.
- Where the patient has an active admission, the invoice is linked to that
  admission. Otherwise it is linked only to the patient.
- The patient's SMS phone and guardian WhatsApp number are passed through the
  same notes mechanism used by the existing manual invoice form.
- Payment receipts and PDF delivery continue to use the existing billing flow.

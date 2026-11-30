# Non-clinical workforce roles

Calyvia supports four role-specific workspaces in addition to the existing clinical and administrative roles:

| Role | Workspace | Director / management oversight |
|---|---|---|
| `DIGITAL_MARKETER` | Digital Marketing Work Tracker | `SUPER_ADMIN` (Director), `FACILITY_ADMIN` (Facility Manager), `MANAGEMENT_EXECUTIVE` |
| `JANITOR` | Visit-based job cards, work reports and supplies/issues | `SUPER_ADMIN` and `FACILITY_ADMIN` |
| `SECURITY_OFFICER` | Shift reports, visitor register, room inspections, patrols, incidents and handovers | `SUPER_ADMIN` and `FACILITY_ADMIN` |
| `CHEF` | Meal plan, meal records, kitchen checks, stock and requisitions | `SUPER_ADMIN` and `FACILITY_ADMIN` |

The Director is the `SUPER_ADMIN` role. Notification recipient phone numbers are read from active staff accounts, never from a hardcoded list. Marketing enquiries reuse the existing `leads` CRM register with additional follow-up columns; they must never contain clinical or patient-identifying details.

## Deployment

Apply `supabase/sql/17_workforce_roles_operations.sql` after `16_clinical_forms.sql`. It is idempotent and:

1. Adds the four values to the existing `UserRole` enum.
2. Creates private `staff_operations` and `staff_reports` tables with RLS restricted to the service role.
3. Adds marketing follow-up columns to `leads`.

No new npm packages are required. Procurement reminders run from an in-process Nest timer and skip dispatch when `NODE_ENV=test`.

## API

All routes are under `/api/v1/workforce`, authenticated with the bearer token and protected by `RolesGuard`. Every route declares an explicit role policy.

- `GET /overview?domain=...` — role-specific dashboard metrics, recent records and alerts.
- `GET /records?domain=...&type=...&status=...&from=...&to=...` — own records for staff, all records for management.
- `POST /records`, `PATCH /records/:id` — create/update work records.
- `POST /records/:id/action` — workflow transitions: `accept`, `decline`, `complete`, `verify`, `check-out`, `resolve`, `review-approve`, `review-decline`.
- `GET /reports?domain=...`, `POST /reports` — work reports submitted to the Director.
- `GET /leads`, `POST /leads`, `PATCH /leads/:id/follow-up` — marketing enquiry/follow-up register.
- `GET /meal-plan` — approved standard weekly menu (read-only).
- `POST /reminders/procurement/trigger` — manual reminder dispatch for testing/administration.

## Notifications

Notifications are sent through the existing communication providers: ByteWave SMS and WhatsApp. Both channels are used for:

- Janitor job card creation, acceptance/decline and work report submission.
- Security critical incidents, room deficiency verification and shift/handover reports.
- Chef delayed or unserved meals, urgent kitchen issues and submitted requisitions.
- Marketing content submitted for approval, lead follow-ups and weekly reports.
- All work reports submitted through `POST /reports`.

Chef procurement reminders are scheduled every Thursday and on the 30th of each month and can also be triggered manually by the Director/Facility Manager. Delivery failures are recorded by the communication service and never roll back the underlying work record.

## Separation of duties

- Content cannot be created or updated by staff to `Approved` or `Published`; the Director/Facility Manager applies those statuses.
- Chef requisitions cannot be self-approved; staff submit them as `Awaiting Manager Review`.
- A room deficiency cannot be verified by the officer who reported it.
- Chef menu changes and requisitions require Facility Manager/Director approval.
- Staff see only their own work records; management views are role-gated in both the API and the admin portal.

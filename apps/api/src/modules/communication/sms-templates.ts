import { BadRequestException } from '@nestjs/common';
import { SystemSettingsService } from '../system-admin/settings.service';

/**
 * Operator-editable SMS message templates.
 *
 * Stored as one JSON value in system_settings so no database migration is
 * needed. `listSmsTemplates` always merges the saved values over the built-in
 * defaults: a new release can add a template without erasing operator edits,
 * and a half-written save can never leave the system with no templates.
 */
export const SMS_TEMPLATE_SETTING_KEY = 'communication.sms_templates';

export type SmsTemplateCategory =
  | 'ADMISSION'
  | 'APPOINTMENT'
  | 'BILLING'
  | 'CLINICAL'
  | 'DISCHARGE'
  | 'FOLLOW_UP'
  | 'FAMILY'
  | 'GENERAL';

export interface SmsTemplate {
  key: string;
  label: string;
  category: SmsTemplateCategory;
  description: string;
  /** Mustache-style {{placeholders}}. */
  body: string;
  variables: string[];
  enabled: boolean;
}

export const SMS_VARIABLE_LABELS: Record<string, string> = {
  patient_name: 'Patient’s first name',
  caregiver_name: 'Caregiver / family contact name',
  facility: 'Facility name',
  phone: 'Facility contact number',
  date: 'Today’s date',
  time: 'Time',
  staff_name: 'Staff member’s name',
  sender_name: 'Name of the colleague who sent the message',
  preview: 'First line of the message',
  appointment_date: 'Appointment date and time',
  invoice_number: 'Invoice number',
  amount_due: 'Amount due (KES)',
  amount_paid: 'Amount paid (KES)',
  balance: 'Outstanding balance (KES)',
  room: 'Room name / number',
  bed: 'Bed label',
  program: 'Program or service track',
  diagnosis: 'Primary diagnosis',
  survey_link: 'Feedback survey link',
  terms_link: 'Rules and Terms and Conditions link',
  message: 'Custom message text',
};

export const DEFAULT_SMS_TEMPLATES: SmsTemplate[] = [
  {
    key: 'WELCOME',
    label: 'Welcome / enrolment',
    category: 'ADMISSION',
    description: 'Sent to the parent or guardian when a client is registered or starts care.',
    body: 'Hello {{caregiver_name}}, thank you for choosing {{facility}} for {{patient_name}}. We are glad to walk this path alongside your family. Our team will call you shortly with the next steps. Questions? Call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'GUARDIAN_WELCOME',
    label: 'Guardian / parent welcome',
    category: 'FAMILY',
    description: 'Sent on SMS and WhatsApp to the parent or guardian entered at registration.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has been registered at {{facility}}. We will keep you informed about their care and next steps. Questions? Call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'GUARDIAN_ADMISSION_WELCOME',
    label: 'Guardian admission welcome (terms accepted)',
    category: 'FAMILY',
    description:
      'Sent to the guardian once a client is admitted and has accepted the Rules and Regulations and Terms and Conditions. The rules document itself is sent with it on WhatsApp.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has been admitted to {{facility}} ({{program}}). On {{date}} {{patient_name}} accepted the Rules and Regulations and Terms and Conditions. A copy of the rules is attached to this message. Questions? Call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'program', 'date', 'phone'],
    enabled: true,
  },
  {
    key: 'JANITOR_JOB_CARD',
    label: 'Janitor job card assigned',
    category: 'GENERAL',
    description: 'Tells a janitor what cleaning work has been assigned to them, by name.',
    body: 'Hello {{janitor_name}}, a job card has been assigned to you for {{date}} at {{location}}. Duties: {{duties}}. Please confirm with the Facility Manager. Questions? Call {{phone}}.',
    variables: ['janitor_name', 'date', 'location', 'duties', 'phone'],
    enabled: true,
  },
  {
    key: 'JOB_CARD_LINK',
    label: 'Casual worker job-card link',
    category: 'GENERAL',
    description: 'Sends a casual labourer the magic link to their job card.',
    body: '{{worker_name}}, your job card for {{location}} is ready. Duties: {{duties}}. Open, confirm and mark done: {{link}}',
    variables: ['worker_name', 'location', 'duties', 'link'],
    enabled: true,
  },
  {
    key: 'JOB_CARD_DONE_WORKER',
    label: 'Job card submitted (to the worker)',
    category: 'GENERAL',
    description: 'Confirms to the casual labourer that their work has been sent for review.',
    body: 'Thank you {{worker_name}}. Your job card has been submitted for review ({{summary}}). The link is now closed. Questions? Call {{phone}}.',
    variables: ['worker_name', 'summary', 'phone'],
    enabled: true,
  },
  {
    key: 'JOB_CARD_DONE_DIRECTOR',
    label: 'Job card submitted (to the Director)',
    category: 'GENERAL',
    description: 'Tells the Director a casual labourer has marked their work done.',
    body: '{{worker_name}} marked a job card done at {{location}} ({{summary}}). Review and close it in the Janitorial workspace.',
    variables: ['worker_name', 'location', 'summary'],
    enabled: true,
  },
  {
    key: 'VISITOR_WELCOME',
    label: 'Visitor welcome (gate registration)',
    category: 'GENERAL',
    description: 'Sent to a visitor when they are registered at the gate.',
    body: 'Welcome to {{facility}}, {{visitor_name}}. Your visit to see {{host_name}} is registered at {{time}}. Please report to reception on arrival. For assistance call {{phone}}.',
    variables: ['visitor_name', 'host_name', 'time', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'STAFF_MESSAGE',
    label: 'Staff message',
    category: 'GENERAL',
    description: 'Tells a staff member they have a new internal message.',
    body: 'Hello {{staff_name}}, you have a new message from {{sender_name}} at {{facility}}: "{{preview}}". Sign in to reply.',
    variables: ['staff_name', 'sender_name', 'facility', 'preview'],
    enabled: true,
  },
  {
    key: 'STAFF_CREDENTIALS',
    label: 'Staff login credentials',
    category: 'GENERAL',
    description:
      'Sent to a staff member when their system account is created or their password is reset. The temporary password is redacted from the message log.',
    body: 'Calyvia Wellness staff login\nPortal: {{portal}}\nEmail: {{email}}\nTemporary password: {{temporary_password}}\nDo not share these credentials with anyone. Change this password at your first sign-in. Questions? Call {{phone}}.',
    variables: ['portal', 'email', 'temporary_password', 'phone'],
    enabled: true,
  },
  {
    key: 'CRITICAL_EVENT_ALERT',
    label: 'Critical event reported',
    category: 'GENERAL',
    description: 'Alerts the Director when any staff member reports a critical event.',
    body: 'CRITICAL EVENT at {{facility}}: {{summary}}. Reported by {{staff_name}} ({{staff_role}}) at {{time}}. Please review immediately.',
    variables: ['facility', 'summary', 'staff_name', 'staff_role', 'time'],
    enabled: true,
  },
  {
    key: 'ADMIN_NEW_PATIENT',
    label: 'Administrator new-patient alert',
    category: 'GENERAL',
    description: 'Sent to facility administrators when a new client is registered.',
    body: 'New patient registered at {{facility}}: {{patient_name}}. Guardian: {{guardian_name}}. Our facility contact is {{phone}}. Registered {{date}}. Please review the record and prepare next steps.',
    variables: ['patient_name', 'guardian_name', 'facility', 'phone', 'date'],
    enabled: true,
  },
  {
    key: 'ADMISSION_CONFIRMATION',
    label: 'Admission confirmed',
    category: 'ADMISSION',
    description: 'Confirms to the guardian that the client has been admitted.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has been admitted to {{facility}}. Please bring their identification and any current medication, and report to reception on arrival. Call {{phone}} if you need directions.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'ADMISSION_SCHEDULED',
    label: 'Admission scheduled',
    category: 'ADMISSION',
    description: 'Sent to the guardian when an admission date has been booked.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} is booked to be admitted at {{facility}} on {{date}}. Please call {{phone}} to confirm or reschedule.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'date', 'phone'],
    enabled: true,
  },
  {
    key: 'BED_ASSIGNED',
    label: 'Room / bed assigned',
    category: 'ADMISSION',
    description: 'Sent to the guardian after a bed allocation is made.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has been allocated {{bed}} in {{room}} at {{facility}}. Please ask at the nursing station if you need anything.',
    variables: ['caregiver_name', 'patient_name', 'bed', 'room', 'facility'],
    enabled: true,
  },
  {
    key: 'BED_TRANSFER',
    label: 'Room / bed transfer',
    category: 'ADMISSION',
    description: 'Sent to the guardian when a client is moved to another bed.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has moved to {{room}}, {{bed}}. Please help them settle their belongings. Contact {{phone}} with any questions.',
    variables: ['caregiver_name', 'patient_name', 'room', 'bed', 'phone'],
    enabled: true,
  },
  {
    key: 'APPOINTMENT_CONFIRMATION',
    label: 'Appointment confirmation',
    category: 'APPOINTMENT',
    description: 'Confirms a booked appointment to the guardian.',
    body: 'Hello {{caregiver_name}}, {{patient_name}}\u2019s appointment at {{facility}} is confirmed for {{appointment_date}}. Please arrive 15 minutes early. To reschedule, call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'appointment_date', 'phone'],
    enabled: true,
  },
  {
    key: 'APPOINTMENT_REMINDER',
    label: 'Appointment reminder',
    category: 'APPOINTMENT',
    description: 'Sent to the guardian before an upcoming appointment.',
    body: 'Hello {{caregiver_name}}, a reminder that {{patient_name}} has an appointment at {{facility}} on {{appointment_date}}. Please confirm by replying or call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'appointment_date', 'phone'],
    enabled: true,
  },
  {
    key: 'PSYCHIATRIC_ASSESSMENT_SUBMITTED',
    label: 'Psychiatric assessment submitted',
    category: 'GENERAL',
    description: 'Tells the Director that a psychiatrist has submitted an assessment.',
    body: 'A psychiatric assessment for {{patient_name}} was submitted by {{staff_name}} at {{facility}} on {{date}}. It is filed in the patient record.',
    variables: ['patient_name', 'staff_name', 'facility', 'date'],
    enabled: true,
  },
  {
    key: 'STAFF_APPOINTMENT',
    label: 'Appointment assigned to staff',
    category: 'APPOINTMENT',
    description: 'Tells a clinician they have been booked to see a patient.',
    body: 'Hello {{staff_name}}, you are booked to see {{patient_name}} on {{appointment_date}} at {{location}} ({{appointment_type}}). Questions? Call {{phone}}.',
    variables: ['staff_name', 'patient_name', 'appointment_date', 'location', 'appointment_type', 'phone'],
    enabled: true,
  },
  {
    key: 'ASSESSMENT_BOOKED',
    label: 'Assessment booked',
    category: 'APPOINTMENT',
    description: 'Sent to the guardian when a clinical assessment is scheduled.',
    body: 'Hello {{caregiver_name}}, {{patient_name}}\u2019s clinical assessment at {{facility}} is booked for {{appointment_date}}. Please bring a list of their current medications. Questions: {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'appointment_date', 'phone'],
    enabled: true,
  },
  {
    key: 'THERAPY_REMINDER',
    label: 'Therapy session reminder',
    category: 'APPOINTMENT',
    description: 'Sent to the guardian before a counselling or group therapy session.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} has a therapy session with {{staff_name}} at {{appointment_date}}. Please make sure they are on time. Call {{phone}} if they cannot attend.',
    variables: ['caregiver_name', 'patient_name', 'staff_name', 'appointment_date', 'phone'],
    enabled: true,
  },
  {
    key: 'MEDICATION_REMINDER',
    label: 'Medication reminder',
    category: 'FOLLOW_UP',
    description: 'Sent to the guardian about the client\u2019s scheduled medication.',
    body: 'Hello {{caregiver_name}}, a reminder from {{facility}} about {{patient_name}}\u2019s medication at {{time}}. If you have questions, speak to the nurse or call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'time', 'phone'],
    enabled: true,
  },
  {
    key: 'INVOICE_ISSUED',
    label: 'Invoice issued',
    category: 'BILLING',
    description: 'Sent to the guardian when a new invoice is raised.',
    body: 'Hello {{caregiver_name}}, invoice {{invoice_number}} for {{patient_name}} at {{facility}} has been issued. Amount: {{amount_due}}. Balance due: {{balance}}. Please pay by the due date or call {{phone}} to discuss.',
    variables: ['caregiver_name', 'patient_name', 'invoice_number', 'amount_due', 'balance', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'PAYMENT_RECEIPT',
    label: 'Payment receipt',
    category: 'BILLING',
    description: 'Acknowledges a received payment to the guardian.',
    body: 'Thank you, {{caregiver_name}}. We received {{amount_paid}} towards invoice {{invoice_number}} for {{patient_name}}. Remaining balance: {{balance}}. Receipt from {{facility}}, {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'amount_paid', 'invoice_number', 'balance', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'PAYMENT_REMINDER',
    label: 'Outstanding balance reminder',
    category: 'BILLING',
    description: 'Sent to the guardian when an invoice is overdue.',
    body: 'Hello {{caregiver_name}}, invoice {{invoice_number}} for {{patient_name}} still has a balance of {{balance}}. Please settle at {{facility}} or call {{phone}} to arrange payment.',
    variables: ['caregiver_name', 'patient_name', 'invoice_number', 'balance', 'facility', 'phone'],
    enabled: true,
  },
  {
    key: 'DISCHARGE_SUMMARY',
    label: 'Discharge summary',
    category: 'DISCHARGE',
    description: 'Sent to the guardian when a client is discharged.',
    body: 'Hello {{caregiver_name}}, {{patient_name}} was discharged from {{facility}} on {{date}}. Please help them follow the aftercare plan and attend the scheduled check-ins. For support, call {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'date', 'phone'],
    enabled: true,
  },
  {
    key: 'AFTERCARE_CHECKIN',
    label: 'Aftercare check-in',
    category: 'FOLLOW_UP',
    description: 'Sent to the guardian during post-discharge follow-up.',
    body: 'Hello {{caregiver_name}}, how is {{patient_name}} doing since leaving {{facility}}? Reply with a number from 1 (struggling) to 5 (doing well), or call {{phone}} to speak to {{staff_name}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'phone', 'staff_name'],
    enabled: true,
  },
  {
    key: 'FEEDBACK_SURVEY',
    label: 'Feedback survey invite',
    category: 'FOLLOW_UP',
    description: 'Invites the guardian or family member to give feedback.',
    body: 'Hello {{caregiver_name}}, we value your family\u2019s experience at {{facility}} with {{patient_name}}. Please take 2 minutes to share feedback: {{survey_link}}. Thank you — {{phone}}.',
    variables: ['caregiver_name', 'patient_name', 'facility', 'survey_link', 'phone'],
    enabled: true,
  },
  {
    key: 'FAMILY_BROADCAST',
    label: 'Family support broadcast',
    category: 'FAMILY',
    description: 'General update to a caregiver or family contact.',
    body: 'Hello {{caregiver_name}}, this is {{facility}} with an update about {{patient_name}}: {{message}} Call {{phone}} if you need to speak with our team.',
    variables: ['caregiver_name', 'facility', 'patient_name', 'message', 'phone'],
    enabled: true,
  },
  {
    key: 'LEAD_FOLLOW_UP',
    label: 'Enquiry follow-up',
    category: 'FOLLOW_UP',
    description: 'Sent to a prospective client who enquired.',
    body: 'Hello {{patient_name}}, thank you for enquiring about {{facility}}’s {{program}} program. We would love to answer your questions — call {{phone}} at your convenience.',
    variables: ['patient_name', 'facility', 'program', 'phone'],
    enabled: true,
  },
  {
    key: 'GENERAL',
    label: 'General / custom message',
    category: 'GENERAL',
    description: 'Ad-hoc message that does not fit a defined format.',
    body: '{{message}} — {{facility}}. Call {{phone}} for more information.',
    variables: ['message', 'facility', 'phone'],
    enabled: true,
  },
];

interface StoredSmsTemplate {
  key?: unknown;
  label?: unknown;
  category?: unknown;
  description?: unknown;
  body?: unknown;
  variables?: unknown;
  enabled?: unknown;
}

/** Saved edits layered over the built-in defaults. */
export async function listSmsTemplates(settings: SystemSettingsService): Promise<SmsTemplate[]> {
  const raw = await settings.readSetting(SMS_TEMPLATE_SETTING_KEY);
  if (!raw) return DEFAULT_SMS_TEMPLATES.map((t) => ({ ...t, variables: [...t.variables] }));

  let stored: StoredSmsTemplate[];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('expected an array');
    stored = parsed;
  } catch {
    throw new Error('Stored SMS templates are corrupt. Reset them to defaults in the admin UI.');
  }

  const byKey = new Map<string, SmsTemplate>(
    DEFAULT_SMS_TEMPLATES.map((t) => [t.key, { ...t, variables: [...t.variables] }]),
  );

  for (const item of stored) {
    if (!item || typeof item.key !== 'string' || !item.key.trim()) continue;
    const key = item.key.trim();
    const base = byKey.get(key);
    byKey.set(key, {
      key,
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : base?.label ?? key,
      category: (base?.category ?? 'GENERAL') as SmsTemplateCategory,
      description: base?.description ?? '',
      body: typeof item.body === 'string' ? item.body : base?.body ?? '',
      variables: Array.isArray(item.variables)
        ? item.variables.filter((v): v is string => typeof v === 'string')
        : base?.variables ?? [],
      enabled: item.enabled !== false,
    });
  }

  return [...byKey.values()];
}

/** Validate and persist operator edits. Incomplete entries leave defaults in place. */
export async function saveSmsTemplates(
  settings: SystemSettingsService,
  entries: unknown,
): Promise<SmsTemplate[]> {
  if (!Array.isArray(entries) || entries.length > 100) {
    throw new BadRequestException('Expected an array of at most 100 SMS templates.');
  }

  const seen = new Set<string>();
  const clean = entries.map((raw: any, index: number) => {
    const key = String(raw?.key ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9_]{2,40}$/.test(key)) {
      throw new BadRequestException(`Template #${index + 1} has an invalid key "${raw?.key}".`);
    }
    if (seen.has(key)) throw new BadRequestException(`Duplicate template key "${key}".`);
    seen.add(key);

    if (typeof raw?.body !== 'string' || raw.body.trim().length === 0) {
      throw new BadRequestException(`Template "${key}" needs a non-empty body.`);
    }
    if (raw.body.length > 1000) {
      throw new BadRequestException(`Template "${key}" body is too long (max 1000 characters).`);
    }

    return {
      key,
      body: raw.body,
      enabled: raw.enabled !== false,
      ...(typeof raw.label === 'string' ? { label: raw.label.trim() } : {}),
      ...(Array.isArray(raw.variables)
        ? { variables: raw.variables.filter((v: unknown): v is string => typeof v === 'string') }
        : {}),
    };
  });

  await settings.set(SMS_TEMPLATE_SETTING_KEY, JSON.stringify(clean), {
    description: 'Operator-edited SMS message formats',
  });

  // A save that does not read back is a save that did not happen. Without this
  // check a write that quietly fails leaves the editor looking saved while the
  // next dispatch goes out in the old wording - the exact complaint this pins.
  const saved = await listSmsTemplates(settings);
  for (const entry of clean) {
    const round = saved.find((t) => t.key === entry.key);
    if (!round || round.body !== entry.body) {
      throw new BadRequestException(
        `Message format "${entry.key}" did not read back after saving, so the system still holds the previous wording. Check the system settings store.`,
      );
    }
  }
  return saved;
}

/** Replace {{placeholders}} in a template, failing loudly on missing values. */
export function renderSmsTemplate(
  template: Pick<SmsTemplate, 'key' | 'body'>,
  variables: Record<string, unknown> = {},
): string {
  const missing = new Set<string>();
  const rendered = template.body.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_match, name: string) => {
    const value = variables[name];
    if (value === undefined || value === null || String(value).trim() === '') {
      missing.add(name);
      return '';
    }
    return String(value).trim();
  });

  if (missing.size) {
    const names = [...missing].map((n) => `{{${n}}}`).join(', ');
    throw new BadRequestException(
      `Template "${template.key}" is missing required value(s): ${names}.`,
    );
  }
  if (!rendered.trim()) {
    throw new BadRequestException(`Template "${template.key}" rendered an empty message.`);
  }
  return rendered.trim();
}

/** Resolve a template key + variables into the body passed to the SMS driver. */
export async function resolveSmsTemplateBody(
  settings: SystemSettingsService,
  key: string,
  variables: Record<string, unknown> = {},
): Promise<string> {
  const templates = await listSmsTemplates(settings);
  const template = templates.find((t) => t.key === key.toUpperCase());
  if (!template) throw new BadRequestException(`Unknown SMS template "${key}".`);
  if (!template.enabled) throw new BadRequestException(`SMS template "${key}" is disabled.`);
  return renderSmsTemplate(template, variables);
}

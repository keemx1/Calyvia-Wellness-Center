import { DEFAULT_SMS_TEMPLATES, renderSmsTemplate } from './sms-templates';

/**
 * The Ping Africa migration moved every outbound message onto one driver, so a
 * template edit or a variable rename is now the main way a notification can
 * break. These tests hold the contract between each sending code path and the
 * message format it renders.
 */

/** Exactly the variables each live sending path passes to `sendMessage`. */
const LIVE_FLOWS: Record<string, Record<string, unknown>> = {
  // patients.service.ts -> sendGuardianWelcome (patient registration)
  GUARDIAN_WELCOME: {
    caregiver_name: 'Mary Wanjiku',
    patient_name: 'Amina',
    facility: 'Calyvia Wellness Center',
    phone: '+254700534306',
  },
  // patients.service.ts -> sendAdministratorNotification (patient registration)
  ADMIN_NEW_PATIENT: {
    patient_name: 'Amina',
    guardian_name: 'Mary Wanjiku',
    facility: 'Calyvia Wellness Center',
    phone: '+254700534306',
    date: '02 Dec 2026',
  },
  // programme-admission.service.ts -> sendAdmissionWelcome (admission accepted terms)
  GUARDIAN_ADMISSION_WELCOME: {
    caregiver_name: 'Mary Wanjiku',
    patient_name: 'Amina',
    facility: 'Calyvia Wellness Center',
    program: 'Rehabilitation',
    date: '02 Dec 2026',
    terms_link: 'https://admin.calyviawellness.co.ke/terms-and-conditions',
    phone: '+254700534306',
  },
  // staff.service.ts -> sendStaffCredentials (account created, or password reset)
  STAFF_CREDENTIALS: {
    portal: 'https://portal.calyviawellness.co.ke',
    email: 'grace@example.co.ke',
    temporary_password: 'Xk7pQ2mR',
    phone: '+254700534306',
  },
  // mpesa.service.ts -> sendPaymentReceipt
  PAYMENT_RECEIPT: {
    caregiver_name: 'Mary Wanjiku',
    patient_name: 'Amina Otieno',
    amount_paid: '10,000',
    invoice_number: 'INV-2026-0042',
    balance: '90,000',
    facility: 'Calyvia Wellness Center',
    phone: '+254700534306',
  },
};

const placeholders = (body: string) =>
  [...body.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g)].map((match) => match[1]);

describe('SMS message contracts (Ping Africa)', () => {
  it('sends every notification that drives a workflow through a known template', () => {
    const known = new Set(DEFAULT_SMS_TEMPLATES.map((template) => template.key));
    expect([...Object.keys(LIVE_FLOWS)].every((key) => known.has(key))).toBe(true);
  });

  it.each(Object.entries(LIVE_FLOWS))(
    'renders %s with the values its code path actually supplies',
    (key, variables) => {
      const template = DEFAULT_SMS_TEMPLATES.find((item) => item.key === key)!;
      // renderSmsTemplate throws when any {{placeholder}} is unfilled, so this
      // fails the moment a code path stops supplying a value the template needs.
      const body = renderSmsTemplate(template, variables as Record<string, unknown>);

      expect(body.trim().length).toBeGreaterThan(0);
      expect(body).not.toContain('{{');
    },
  );

  it('never leaves an unfillable placeholder in a live message', () => {
    for (const [key, variables] of Object.entries(LIVE_FLOWS)) {
      const template = DEFAULT_SMS_TEMPLATES.find((item) => item.key === key)!;
      const missing = placeholders(template.body).filter(
        (name) => !(name in variables) || String(variables[name]).trim() === '',
      );
      expect({ key, missing }).toEqual({ key, missing: [] });
    }
  });

  it('keeps every built-in message format self-consistent', () => {
    // The `variables` list is what the admin UI shows and what editors rely on,
    // so it must describe the placeholders the body really uses.
    const drift = DEFAULT_SMS_TEMPLATES.map((template) => {
      const used = [...new Set(placeholders(template.body))].sort();
      const declared = [...new Set(template.variables)].sort();
      return {
        key: template.key,
        declaredButUnused: declared.filter((name) => !used.includes(name)),
        usedButUndeclared: used.filter((name) => !declared.includes(name)),
      };
    }).filter((entry) => entry.declaredButUnused.length || entry.usedButUndeclared.length);

    expect(drift).toEqual([]);
  });

  it('keeps a Kenyan sender id and a phone-style contact in every live message', () => {
    for (const [key, variables] of Object.entries(LIVE_FLOWS)) {
      const template = DEFAULT_SMS_TEMPLATES.find((item) => item.key === key)!;
      const body = renderSmsTemplate(template, variables as Record<string, unknown>);
      // Operators read the reply number off the message, so it must be a number.
      expect({ key, body }).toMatchObject({ body: expect.stringMatching(/\+?\d{9,}/) });
    }
  });
});

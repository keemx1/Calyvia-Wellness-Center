const FALLBACK_TERMS_URL = 'https://calyviawellness.co.ke';

/**
 * Public link to the Rules and Regulations / Terms and Conditions page. The
 * page is served by the admin app at /terms-and-conditions, so deployments set
 * ADMIN_PUBLIC_URL (or TERMS_AND_CONDITIONS_URL when the page lives elsewhere).
 */
export function termsAndConditionsUrl(): { url: string; configured: boolean } {
  const explicit = process.env.TERMS_AND_CONDITIONS_URL?.trim();
  if (explicit) return { url: explicit, configured: true };
  const admin = process.env.ADMIN_PUBLIC_URL?.trim().replace(/\/+$/, '');
  if (admin) return { url: `${admin}/terms-and-conditions`, configured: true };
  return { url: FALLBACK_TERMS_URL, configured: false };
}

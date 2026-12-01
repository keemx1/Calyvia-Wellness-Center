# SMS gateway: Ping Africa

Ping Africa is the only SMS gateway in this build.
API reference: https://bulk.ping.africa/docs/api

## Switch-over checklist

1. **Create a token.** Log in to https://bulk.ping.africa → Account Settings → API Tokens → Create Token. Copy it immediately; Ping shows it once.
2. **Set the deployment environment** (Coolify, or `docker-compose.yml` values):
   - `SMS_PROVIDER=ping`
   - `PING_API_TOKEN=<token>`
   - `PING_SENDER_ID=PING-AFRICA` (shared sender; apply for your own under Dashboard → Shortcodes, then change this value)
3. **Or save in the admin portal:** System → Gateway Settings → SMS. Enter the token under *Ping Africa API token* and choose `ping` as the SMS provider.
4. **Apply `supabase/sql/19_remove_legacy_sms_gateway_settings.sql`.** This deletes retired SMS settings and normalizes any saved provider value to `ping`.
5. **Check the balance and send a test SMS** from the same Gateway Settings screen. The balance card reads `GET /credits/balance`; the test sends a real message to the number you enter.
6. **Check delivery reports (optional).** Register a callback URL under Dashboard → System → Webhooks for `sms.sent`, `sms.delivered`, `sms.failed`. The API does not yet record these callbacks; delivery is confirmed on the send response only.

## Precedence

- Deployment environment variables win over values saved in the admin portal.
- The balance and test-SMS buttons use that same precedence, so a token saved only in Coolify works without saving it again in the UI.
- `SMS_PROVIDER=mock` is ignored in production and resolves to `ping`.
- Any unknown or legacy provider value in production also resolves to `ping`; there is no alternate SMS driver to roll back to. Fix the saved token or deployment variable instead.

## Cost

Each send response reports `credits_charged`, which is recorded as the message cost. If a response omits it, the fallback `PING_SMS_COST_KES` (default `0.20`) is used.

The balance card reads the live local-SMS price from the public `GET /credits/pricing` endpoint (`service_type=sms_local`) and divides the credit balance by that price to show **≈ SMS available**. Ping reports credits, not a remaining-message count. If the pricing endpoint is unavailable, `PING_SMS_COST_KES` is used as a fallback and the UI labels the estimate accordingly. Credit top-ups are purchased in the Ping portal; no top-up API is used.

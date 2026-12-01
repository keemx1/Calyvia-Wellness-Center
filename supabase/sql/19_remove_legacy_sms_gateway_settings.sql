-- Remove retired legacy SMS gateway settings after the Ping Africa migration.
-- Idempotent: safe to re-run.

DELETE FROM public.system_settings
WHERE setting_key IN (
    'gateway.sms.bytewave.mode',
    'gateway.sms.bytewave.api_url',
    'gateway.sms.bytewave.api_key',
    'gateway.sms.bytewave.sender_id'
);

UPDATE public.system_settings
SET setting_value = 'ping',
    description = 'SMS provider: ping (Ping Africa)',
    updated_at = now()
WHERE setting_key = 'gateway.sms.provider'
  AND lower(trim(setting_value)) = 'bytewave';

-- supabase/seed.sql
-- Safe compile-aligned baseline runtime configuration seed for local development & resets.
-- Strictly free of hardcoded pilot localities, merchant UPI credentials, fake brands, or unapproved GST rates.

INSERT INTO public.runtime_configs (key, value, is_public) VALUES
  ('app.name', '"Homemade Food Marketplace"'::jsonb, true),
  ('app.tagline', '"Fresh home-cooked meals from verified neighbourhood kitchens"'::jsonb, true),
  ('commissionBps', '1500'::jsonb, false),
  ('minOrderPaise', '15000'::jsonb, true),
  ('deliveryFeePaise', '3000'::jsonb, true),
  ('freeDeliveryThresholdPaise', '49900'::jsonb, true),
  ('lunchCutoffIst', '"10:30"'::jsonb, false),
  ('chefAcceptTimeoutMinutes', '15'::jsonb, false),
  ('chefEscalationMinutes', '10'::jsonb, false),
  ('paymentUpiExpiryMinutes', '30'::jsonb, false),
  ('customerCancelBeforeAccept', 'true'::jsonb, false),
  ('customerCancelCutoffMinutes', '90'::jsonb, false),
  ('enabledMealCategories', '["lunch", "dinner"]'::jsonb, true),
  ('foodTaxBps', '0'::jsonb, false),
  ('deliveryTaxBps', '0'::jsonb, false)
ON CONFLICT (key) DO NOTHING;

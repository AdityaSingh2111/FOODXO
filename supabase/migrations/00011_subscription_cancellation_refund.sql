-- 00011_subscription_cancellation_refund.sql
-- Atomic AAL2-enforced admin tiffin subscription cancellation RPC with pro-rata refund tracking.

CREATE OR REPLACE FUNCTION public.cancel_tiffin_subscription_admin(
  p_subscription_id uuid,
  p_refund_paise integer,
  p_reason text,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_sub record;
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_cancelled_days integer := 0;
  v_summary text;
BEGIN
  IF v_admin IS NULL OR NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Admin AAL2 MFA required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_reason IS NULL OR char_length(v_reason) < 2 THEN
    RAISE EXCEPTION 'Cancellation reason is required' USING ERRCODE = 'check_violation';
  END IF;

  IF v_note IS NULL OR char_length(v_note) < 3 THEN
    RAISE EXCEPTION 'Admin note of at least 3 characters is required' USING ERRCODE = 'check_violation';
  END IF;

  SELECT *
  INTO v_sub
  FROM public.tiffin_subscriptions
  WHERE id = p_subscription_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription not found' USING ERRCODE = 'check_violation';
  END IF;

  IF v_sub.status NOT IN ('awaiting_payment', 'payment_submitted', 'active', 'paused') THEN
    RAISE EXCEPTION 'Subscription in status % cannot be cancelled', v_sub.status USING ERRCODE = 'check_violation';
  END IF;

  IF p_refund_paise IS NULL OR p_refund_paise < 0 OR p_refund_paise > v_sub.total_paise THEN
    RAISE EXCEPTION 'Refund amount % paise exceeds valid range [0..%]', p_refund_paise, v_sub.total_paise USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.subscription_meal_days
  SET status = 'cancelled'
  WHERE subscription_id = v_sub.id
    AND status = 'scheduled'
    AND service_date >= v_today_ist;
  GET DIAGNOSTICS v_cancelled_days = ROW_COUNT;

  v_summary := left(
    format(
      'Cancelled (%s) · Refund: %s paise · Meals cancelled: %s · Note: %s',
      v_reason,
      p_refund_paise,
      v_cancelled_days,
      v_note
    ),
    500
  );

  UPDATE public.tiffin_subscriptions
  SET status = 'cancelled',
      remaining_credits = 0,
      admin_note = v_summary
  WHERE id = v_sub.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_admin,
    'admin',
    'subscription.cancelled_with_refund',
    'tiffin_subscriptions',
    v_sub.id::text,
    jsonb_build_object(
      'subscription_number', v_sub.subscription_number,
      'previous_status', v_sub.status,
      'refund_paise', p_refund_paise,
      'cancelled_meal_days', v_cancelled_days,
      'reason', v_reason,
      'note', v_note
    )
  );

  RETURN jsonb_build_object(
    'subscription_id', v_sub.id,
    'subscription_number', v_sub.subscription_number,
    'status', 'cancelled',
    'refund_paise', p_refund_paise,
    'cancelled_meal_days', v_cancelled_days,
    'admin_note', v_summary
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_tiffin_subscription_admin(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_tiffin_subscription_admin(uuid, integer, text, text) TO authenticated, service_role;

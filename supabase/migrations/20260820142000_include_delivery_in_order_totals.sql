-- Migration: Include delivery assignments' fee in order totals calculation

BEGIN;

CREATE OR REPLACE FUNCTION public.recalc_order_totals(_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company uuid;
  v_sub numeric := 0;
  v_tax numeric := 0;
  v_svc_pct numeric := 0;
  v_discount numeric := 0;
  v_svc numeric := 0;
  v_delivery numeric := 0;
BEGIN
  SELECT company_id, discount_amount INTO v_company, v_discount
    FROM public.orders WHERE id = _order_id;
  IF v_company IS NULL THEN RETURN; END IF;

  SELECT
    COALESCE(SUM(line_base), 0),
    COALESCE(SUM(line_base * oi.tax_percent / 100.0), 0)
  INTO v_sub, v_tax
  FROM (
    SELECT oi.id, oi.tax_percent,
           oi.quantity * (oi.unit_price + COALESCE((
             SELECT SUM(m.price) FROM public.order_item_modifiers m WHERE m.order_item_id = oi.id
           ), 0)) AS line_base
    FROM public.order_items oi
    WHERE oi.order_id = _order_id AND oi.status <> 'VOID'
  ) oi;

  SELECT COALESCE(service_charge_percent, 0) INTO v_svc_pct
    FROM public.restaurant_settings WHERE company_id = v_company;

  v_svc := ROUND(v_sub * COALESCE(v_svc_pct, 0) / 100.0, 2);

  -- Sum delivery fees attached to this order (could be 0 or multiple assignments)
  SELECT COALESCE(SUM(delivery_fee), 0) INTO v_delivery FROM public.delivery_assignments WHERE order_id = _order_id;

  UPDATE public.orders
     SET subtotal = ROUND(v_sub, 2),
         tax_amount = ROUND(v_tax, 2),
         service_charge = v_svc,
         total_amount = GREATEST(ROUND(v_sub + v_tax, 2) + v_svc + COALESCE(v_delivery, 0) - COALESCE(v_discount, 0), 0)
   WHERE id = _order_id;
END; $$;

REVOKE ALL ON FUNCTION public.recalc_order_totals(uuid) FROM PUBLIC, anon, authenticated;

COMMIT;

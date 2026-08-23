-- Migration: Add trigger to recalc order totals when delivery assignments change

BEGIN;

CREATE OR REPLACE FUNCTION public.trg_delivery_assignments_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_order uuid;
BEGIN
  v_order := COALESCE(NEW.order_id, OLD.order_id);
  IF v_order IS NOT NULL THEN PERFORM public.recalc_order_totals(v_order); END IF;
  RETURN NULL;
END; $$;

REVOKE ALL ON FUNCTION public.trg_delivery_assignments_totals() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_delivery_assignments_totals ON public.delivery_assignments;
CREATE TRIGGER trg_delivery_assignments_totals
AFTER INSERT OR UPDATE OR DELETE ON public.delivery_assignments
FOR EACH ROW EXECUTE FUNCTION public.trg_delivery_assignments_totals();

COMMIT;

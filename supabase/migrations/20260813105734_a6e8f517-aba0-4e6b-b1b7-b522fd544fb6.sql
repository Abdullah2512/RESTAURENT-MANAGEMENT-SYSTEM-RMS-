
CREATE OR REPLACE FUNCTION public.assign_document_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_prefix text; v_col text;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    IF NEW.order_number IS NULL OR NEW.order_number = '' THEN
      NEW.order_number := public.next_document_number(NEW.company_id, 'ORD', 'orders');
    END IF;
  ELSIF TG_TABLE_NAME = 'purchase_orders' THEN
    IF NEW.po_number IS NULL OR NEW.po_number = '' THEN
      NEW.po_number := public.next_document_number(NEW.company_id, 'PO', 'purchase_orders');
    END IF;
  ELSIF TG_TABLE_NAME = 'goods_receipts' THEN
    IF NEW.grn_number IS NULL OR NEW.grn_number = '' THEN
      NEW.grn_number := public.next_document_number(NEW.company_id, 'GRN', 'goods_receipts');
    END IF;
  END IF;
  RETURN NEW;
END; $$;

REVOKE ALL ON FUNCTION public.assign_document_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_number ON public.orders;
CREATE TRIGGER trg_orders_number BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.assign_document_number();

DROP TRIGGER IF EXISTS trg_po_number ON public.purchase_orders;
CREATE TRIGGER trg_po_number BEFORE INSERT ON public.purchase_orders
FOR EACH ROW EXECUTE FUNCTION public.assign_document_number();

DROP TRIGGER IF EXISTS trg_grn_number ON public.goods_receipts;
CREATE TRIGGER trg_grn_number BEFORE INSERT ON public.goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.assign_document_number();

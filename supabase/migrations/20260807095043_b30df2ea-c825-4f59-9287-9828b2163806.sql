-- =====================================================================
-- Phase 2: Inventory, Purchasing, Stock Ledger
-- =====================================================================
-- NOTE: This migration has been superseded by 20260813104350_b546b5ab-2c82-4091-aaa0-e51b2c764c69.sql
-- with better error handling. The initial types and tables are now created there.

-- ------------------------------------------------------ item categories
CREATE TABLE public.item_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.item_categories TO authenticated;
GRANT ALL ON public.item_categories TO service_role;
ALTER TABLE public.item_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read item categories" ON public.item_categories FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Inventory managers write item categories" ON public.item_categories FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'inventory_item.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'inventory_item.create')));

-- ------------------------------------------------------ inventory items
CREATE TABLE public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.item_categories(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  kind public.item_kind NOT NULL DEFAULT 'RAW',
  stock_unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  purchase_unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  purchase_to_stock_factor numeric NOT NULL DEFAULT 1,
  reorder_level numeric NOT NULL DEFAULT 0,
  standard_cost numeric NOT NULL DEFAULT 0,
  is_perishable boolean NOT NULL DEFAULT false,
  shelf_life_days integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_items TO authenticated;
GRANT ALL ON public.inventory_items TO service_role;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read inventory items" ON public.inventory_items FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Inventory managers write inventory items" ON public.inventory_items FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'inventory_item.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'inventory_item.create')));

-- ------------------------------------------------------------ suppliers
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  contact_person text,
  phone text,
  email text,
  address text,
  tax_number text,
  payment_terms_days integer NOT NULL DEFAULT 0,
  opening_balance numeric NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read suppliers" ON public.suppliers FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Purchase officers write suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'supplier.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'supplier.create')));

CREATE TABLE public.supplier_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  last_purchase_price numeric NOT NULL DEFAULT 0,
  lead_time_days integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, item_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_items TO authenticated;
GRANT ALL ON public.supplier_items TO service_role;
ALTER TABLE public.supplier_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read supplier items" ON public.supplier_items FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Purchase officers write supplier items" ON public.supplier_items FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'supplier.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'supplier.create')));

-- ------------------------------------------------------ purchase orders
CREATE TABLE public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  po_number text NOT NULL,
  status public.po_status NOT NULL DEFAULT 'DRAFT',
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  expected_date date,
  subtotal numeric NOT NULL DEFAULT 0,
  tax_amount numeric NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, po_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read purchase orders" ON public.purchase_orders FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Purchase officers write purchase orders" ON public.purchase_orders FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'purchase_order.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'purchase_order.create')));

CREATE TABLE public.purchase_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  quantity numeric NOT NULL DEFAULT 0,
  received_quantity numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  tax_percent numeric NOT NULL DEFAULT 0,
  line_total numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_lines TO authenticated;
GRANT ALL ON public.purchase_order_lines TO service_role;
ALTER TABLE public.purchase_order_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read po lines" ON public.purchase_order_lines FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Purchase officers write po lines" ON public.purchase_order_lines FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'purchase_order.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'purchase_order.create')));

-- ------------------------------------------------------- goods receipts
CREATE TABLE public.goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  grn_number text NOT NULL,
  status public.grn_status NOT NULL DEFAULT 'DRAFT',
  receipt_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text,
  received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, grn_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goods_receipts TO authenticated;
GRANT ALL ON public.goods_receipts TO service_role;
ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read goods receipts" ON public.goods_receipts FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Receivers write goods receipts" ON public.goods_receipts FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'grn.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'grn.create')));

CREATE TABLE public.goods_receipt_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  goods_receipt_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  accepted_quantity numeric NOT NULL DEFAULT 0,
  rejected_quantity numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  batch_number text,
  expiry_date date,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goods_receipt_lines TO authenticated;
GRANT ALL ON public.goods_receipt_lines TO service_role;
ALTER TABLE public.goods_receipt_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read grn lines" ON public.goods_receipt_lines FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Receivers write grn lines" ON public.goods_receipt_lines FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'grn.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'grn.create')));

-- --------------------------------------------------------- stock tables
CREATE TABLE public.stock_on_hand (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  quantity numeric NOT NULL DEFAULT 0,
  average_cost numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, item_id)
);
GRANT SELECT ON public.stock_on_hand TO authenticated;
GRANT ALL ON public.stock_on_hand TO service_role;
ALTER TABLE public.stock_on_hand ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read stock on hand" ON public.stock_on_hand FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE TABLE public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  direction public.stock_direction NOT NULL,
  quantity numeric NOT NULL,
  unit_cost numeric NOT NULL DEFAULT 0,
  balance_after numeric NOT NULL DEFAULT 0,
  source_type text NOT NULL,
  source_id uuid,
  reference text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.stock_ledger TO authenticated;
GRANT ALL ON public.stock_ledger TO service_role;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read stock ledger" ON public.stock_ledger FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

CREATE INDEX idx_stock_ledger_item ON public.stock_ledger (company_id, item_id, created_at DESC);
CREATE INDEX idx_soh_branch ON public.stock_on_hand (company_id, branch_id);
CREATE INDEX idx_items_company ON public.inventory_items (company_id, is_active);
CREATE INDEX idx_po_company_status ON public.purchase_orders (company_id, status);

-- -------------------------------------------------------------- wastage
CREATE TABLE public.wastage_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  quantity numeric NOT NULL DEFAULT 0,
  reason text NOT NULL,
  notes text,
  status public.wastage_status NOT NULL DEFAULT 'PENDING',
  reported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wastage_entries TO authenticated;
GRANT ALL ON public.wastage_entries TO service_role;
ALTER TABLE public.wastage_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read wastage" ON public.wastage_entries FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members report wastage" ON public.wastage_entries FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND reported_by = auth.uid());
CREATE POLICY "Managers manage wastage" ON public.wastage_entries FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));
CREATE POLICY "Managers delete wastage" ON public.wastage_entries FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- ------------------------------------------------------ updated_at trgs
CREATE TRIGGER trg_units_updated BEFORE UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_item_categories_updated BEFORE UPDATE ON public.item_categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_inventory_items_updated BEFORE UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_suppliers_updated BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_supplier_items_updated BEFORE UPDATE ON public.supplier_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_purchase_orders_updated BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_po_lines_updated BEFORE UPDATE ON public.purchase_order_lines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_goods_receipts_updated BEFORE UPDATE ON public.goods_receipts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_grn_lines_updated BEFORE UPDATE ON public.goods_receipt_lines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_wastage_updated BEFORE UPDATE ON public.wastage_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------- stock movement primitive
CREATE OR REPLACE FUNCTION public.apply_stock_movement(
  _company_id uuid,
  _branch_id uuid,
  _item_id uuid,
  _direction public.stock_direction,
  _quantity numeric,
  _unit_cost numeric,
  _source_type text,
  _source_id uuid,
  _reference text,
  _actor uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qty numeric;
  v_avg numeric;
  v_new_qty numeric;
  v_new_avg numeric;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN RETURN; END IF;

  SELECT quantity, average_cost INTO v_qty, v_avg
  FROM public.stock_on_hand
  WHERE branch_id = _branch_id AND item_id = _item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    v_qty := 0;
    v_avg := 0;
  END IF;

  IF _direction = 'IN' THEN
    v_new_qty := v_qty + _quantity;
    v_new_avg := CASE WHEN v_new_qty > 0
      THEN ((v_qty * v_avg) + (_quantity * COALESCE(_unit_cost, 0))) / v_new_qty
      ELSE COALESCE(_unit_cost, 0) END;
  ELSE
    v_new_qty := v_qty - _quantity;
    v_new_avg := v_avg;
  END IF;

  INSERT INTO public.stock_on_hand (company_id, branch_id, item_id, quantity, average_cost, updated_at)
  VALUES (_company_id, _branch_id, _item_id, v_new_qty, v_new_avg, now())
  ON CONFLICT (branch_id, item_id)
  DO UPDATE SET quantity = v_new_qty, average_cost = v_new_avg, updated_at = now();

  INSERT INTO public.stock_ledger (
    company_id, branch_id, item_id, direction, quantity, unit_cost,
    balance_after, source_type, source_id, reference, created_by
  ) VALUES (
    _company_id, _branch_id, _item_id, _direction, _quantity,
    CASE WHEN _direction = 'IN' THEN COALESCE(_unit_cost, 0) ELSE v_avg END,
    v_new_qty, _source_type, _source_id, _reference, _actor
  );
END; $$;

REVOKE ALL ON FUNCTION public.apply_stock_movement(uuid,uuid,uuid,public.stock_direction,numeric,numeric,text,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_stock_movement(uuid,uuid,uuid,public.stock_direction,numeric,numeric,text,uuid,text,uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.apply_stock_movement(uuid,uuid,uuid,public.stock_direction,numeric,numeric,text,uuid,text,uuid) TO service_role;

-- --------------------------------------- purchase order line recompute
CREATE OR REPLACE FUNCTION public.recalc_purchase_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_po uuid := COALESCE(NEW.purchase_order_id, OLD.purchase_order_id);
  v_sub numeric;
  v_tax numeric;
BEGIN
  IF TG_OP <> 'DELETE' THEN
    NEW.line_total := ROUND(COALESCE(NEW.quantity,0) * COALESCE(NEW.unit_price,0), 4);
  END IF;

  SELECT COALESCE(SUM(quantity * unit_price), 0),
         COALESCE(SUM(quantity * unit_price * tax_percent / 100.0), 0)
    INTO v_sub, v_tax
  FROM public.purchase_order_lines
  WHERE purchase_order_id = v_po
    AND (TG_OP <> 'DELETE' OR id <> OLD.id);

  IF TG_OP = 'INSERT' THEN
    v_sub := v_sub;
  END IF;

  UPDATE public.purchase_orders
     SET subtotal = v_sub, tax_amount = v_tax, total_amount = v_sub + v_tax
   WHERE id = v_po;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END; $$;

CREATE TRIGGER trg_po_line_total BEFORE INSERT OR UPDATE ON public.purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.recalc_purchase_order();

CREATE OR REPLACE FUNCTION public.sync_purchase_order_totals()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_po uuid := COALESCE(NEW.purchase_order_id, OLD.purchase_order_id);
  v_sub numeric;
  v_tax numeric;
BEGIN
  SELECT COALESCE(SUM(quantity * unit_price), 0),
         COALESCE(SUM(quantity * unit_price * tax_percent / 100.0), 0)
    INTO v_sub, v_tax
  FROM public.purchase_order_lines WHERE purchase_order_id = v_po;

  UPDATE public.purchase_orders
     SET subtotal = v_sub, tax_amount = v_tax, total_amount = v_sub + v_tax
   WHERE id = v_po;

  RETURN NULL;
END; $$;

CREATE TRIGGER trg_po_totals AFTER INSERT OR UPDATE OR DELETE ON public.purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION public.sync_purchase_order_totals();

-- ---------------------------------------------- GRN posting -> stock
CREATE OR REPLACE FUNCTION public.post_goods_receipt()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_all_received boolean;
BEGIN
  IF NEW.status = 'POSTED' AND COALESCE(OLD.status, 'DRAFT') <> 'POSTED' THEN
    FOR r IN
      SELECT item_id, accepted_quantity, unit_price
      FROM public.goods_receipt_lines
      WHERE goods_receipt_id = NEW.id AND accepted_quantity > 0
    LOOP
      PERFORM public.apply_stock_movement(
        NEW.company_id, NEW.branch_id, r.item_id, 'IN',
        r.accepted_quantity, r.unit_price, 'GRN', NEW.id, NEW.grn_number, auth.uid()
      );

      IF NEW.purchase_order_id IS NOT NULL THEN
        UPDATE public.purchase_order_lines
           SET received_quantity = received_quantity + r.accepted_quantity
         WHERE purchase_order_id = NEW.purchase_order_id AND item_id = r.item_id;
      END IF;

      UPDATE public.supplier_items
         SET last_purchase_price = r.unit_price
       WHERE supplier_id = NEW.supplier_id AND item_id = r.item_id;
    END LOOP;

    NEW.posted_at := now();

    IF NEW.purchase_order_id IS NOT NULL THEN
      SELECT bool_and(received_quantity >= quantity) INTO v_all_received
      FROM public.purchase_order_lines WHERE purchase_order_id = NEW.purchase_order_id;

      UPDATE public.purchase_orders
         SET status = CASE WHEN COALESCE(v_all_received,false) THEN 'RECEIVED'::public.po_status
                           ELSE 'PARTIALLY_RECEIVED'::public.po_status END
       WHERE id = NEW.purchase_order_id AND status <> 'CANCELLED';
    END IF;
  END IF;

  RETURN NEW;
END; $$;

CREATE TRIGGER trg_post_grn BEFORE UPDATE ON public.goods_receipts
FOR EACH ROW EXECUTE FUNCTION public.post_goods_receipt();

-- ------------------------------------------ wastage approval -> stock
CREATE OR REPLACE FUNCTION public.post_wastage_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'APPROVED' AND COALESCE(OLD.status,'PENDING') <> 'APPROVED' THEN
    PERFORM public.apply_stock_movement(
      NEW.company_id, NEW.branch_id, NEW.item_id, 'OUT',
      NEW.quantity, 0, 'WASTAGE', NEW.id, NEW.reason, auth.uid()
    );
    NEW.approved_at := now();
    NEW.approved_by := auth.uid();
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_post_wastage BEFORE UPDATE ON public.wastage_entries
FOR EACH ROW EXECUTE FUNCTION public.post_wastage_entry();

-- ------------------------------------------------- document numbering
CREATE OR REPLACE FUNCTION public.next_document_number(_company_id uuid, _prefix text, _table text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count bigint;
BEGIN
  IF _table = 'purchase_orders' THEN
    SELECT count(*) INTO v_count FROM public.purchase_orders WHERE company_id = _company_id;
  ELSIF _table = 'goods_receipts' THEN
    SELECT count(*) INTO v_count FROM public.goods_receipts WHERE company_id = _company_id;
  ELSE
    RAISE EXCEPTION 'Unsupported document table %', _table;
  END IF;

  RETURN _prefix || '-' || to_char(now(), 'YYYYMM') || '-' || lpad((v_count + 1)::text, 4, '0');
END; $$;

GRANT EXECUTE ON FUNCTION public.next_document_number(uuid, text, text) TO authenticated;
-- Internal trigger routines: not callable directly by API roles
REVOKE ALL ON FUNCTION public.recalc_purchase_order() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_purchase_order_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_goods_receipt() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_wastage_entry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_stock_movement(uuid,uuid,uuid,public.stock_direction,numeric,numeric,text,uuid,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_company_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.next_document_number(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_document_number(uuid, text, text) TO authenticated;

-- ============ ENUMS ============
CREATE TYPE public.kitchen_station AS ENUM ('KITCHEN','GRILL','BAR','BAKERY','DESSERT');
CREATE TYPE public.table_status AS ENUM ('FREE','SEATED','BILLED','CLEANING','RESERVED');
CREATE TYPE public.order_type AS ENUM ('DINE_IN','TAKEAWAY','DELIVERY');
CREATE TYPE public.order_status AS ENUM ('OPEN','SENT','PREPARING','READY','SERVED','PAID','VOID');
CREATE TYPE public.order_item_status AS ENUM ('NEW','PREPARING','READY','SERVED','VOID');
CREATE TYPE public.payment_method AS ENUM ('CASH','CARD','WALLET','BANK_TRANSFER','CREDIT');

-- ============ MENU ============
CREATE TABLE public.menu_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  display_order integer NOT NULL DEFAULT 0,
  station public.kitchen_station NOT NULL DEFAULT 'KITCHEN',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_categories TO authenticated;
GRANT ALL ON public.menu_categories TO service_role;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "menu_categories_read" ON public.menu_categories FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "menu_categories_write" ON public.menu_categories FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.menu_categories(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  price numeric(14,2) NOT NULL DEFAULT 0,
  tax_percent numeric(6,3) NOT NULL DEFAULT 0,
  station public.kitchen_station NOT NULL DEFAULT 'KITCHEN',
  prep_minutes integer NOT NULL DEFAULT 10,
  image_url text,
  is_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_items TO authenticated;
GRANT ALL ON public.menu_items TO service_role;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "menu_items_read" ON public.menu_items FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "menu_items_write" ON public.menu_items FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  min_select smallint NOT NULL DEFAULT 0,
  max_select smallint NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.modifier_groups TO authenticated;
GRANT ALL ON public.modifier_groups TO service_role;
ALTER TABLE public.modifier_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "modifier_groups_read" ON public.modifier_groups FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "modifier_groups_write" ON public.modifier_groups FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  price numeric(14,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.modifiers TO authenticated;
GRANT ALL ON public.modifiers TO service_role;
ALTER TABLE public.modifiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "modifiers_read" ON public.modifiers FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "modifiers_write" ON public.modifiers FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.menu_item_modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (menu_item_id, group_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_item_modifier_groups TO authenticated;
GRANT ALL ON public.menu_item_modifier_groups TO service_role;
ALTER TABLE public.menu_item_modifier_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mimg_read" ON public.menu_item_modifier_groups FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "mimg_write" ON public.menu_item_modifier_groups FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- ============ FLOOR ============
CREATE TABLE public.dining_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  area text NOT NULL DEFAULT 'Main Hall',
  code text NOT NULL,
  seats smallint NOT NULL DEFAULT 4,
  status public.table_status NOT NULL DEFAULT 'FREE',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dining_tables TO authenticated;
GRANT ALL ON public.dining_tables TO service_role;
ALTER TABLE public.dining_tables ENABLE ROW LEVEL SECURITY;
CREATE POLICY "dining_tables_read" ON public.dining_tables FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "dining_tables_update" ON public.dining_tables FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "dining_tables_manage" ON public.dining_tables FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- ============ ORDERS ============
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  order_type public.order_type NOT NULL DEFAULT 'DINE_IN',
  status public.order_status NOT NULL DEFAULT 'OPEN',
  table_id uuid REFERENCES public.dining_tables(id) ON DELETE SET NULL,
  guest_count smallint NOT NULL DEFAULT 1,
  customer_name text,
  customer_phone text,
  notes text,
  discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  subtotal numeric(14,2) NOT NULL DEFAULT 0,
  tax_amount numeric(14,2) NOT NULL DEFAULT 0,
  service_charge numeric(14,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, order_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "orders_read" ON public.orders FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "orders_insert" ON public.orders FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "orders_update" ON public.orders FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "orders_delete" ON public.orders FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin(auth.uid()));

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  name_snapshot text NOT NULL,
  quantity numeric(10,2) NOT NULL DEFAULT 1,
  unit_price numeric(14,2) NOT NULL DEFAULT 0,
  tax_percent numeric(6,3) NOT NULL DEFAULT 0,
  station public.kitchen_station NOT NULL DEFAULT 'KITCHEN',
  status public.order_item_status NOT NULL DEFAULT 'NEW',
  notes text,
  fired_at timestamptz,
  ready_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order_items_all" ON public.order_items FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

CREATE TABLE public.order_item_modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  modifier_id uuid REFERENCES public.modifiers(id) ON DELETE SET NULL,
  name_snapshot text NOT NULL,
  price numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_item_modifiers TO authenticated;
GRANT ALL ON public.order_item_modifiers TO service_role;
ALTER TABLE public.order_item_modifiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order_item_modifiers_all" ON public.order_item_modifiers FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  method public.payment_method NOT NULL DEFAULT 'CASH',
  amount numeric(14,2) NOT NULL,
  tendered numeric(14,2),
  change_amount numeric(14,2) NOT NULL DEFAULT 0,
  reference text,
  received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payments_read" ON public.payments FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "payments_insert" ON public.payments FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());

-- ============ INDEXES ============
CREATE INDEX idx_menu_items_company ON public.menu_items(company_id, category_id);
CREATE INDEX idx_orders_branch_status ON public.orders(branch_id, status);
CREATE INDEX idx_order_items_order ON public.order_items(order_id);
CREATE INDEX idx_order_items_station_status ON public.order_items(company_id, station, status);
CREATE INDEX idx_payments_order ON public.payments(order_id);

-- ============ TIMESTAMP TRIGGERS ============
CREATE TRIGGER trg_menu_categories_updated BEFORE UPDATE ON public.menu_categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_menu_items_updated BEFORE UPDATE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_modifier_groups_updated BEFORE UPDATE ON public.modifier_groups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_modifiers_updated BEFORE UPDATE ON public.modifiers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_dining_tables_updated BEFORE UPDATE ON public.dining_tables FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_order_items_updated BEFORE UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ ORDER TOTALS ============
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

  UPDATE public.orders
     SET subtotal = ROUND(v_sub, 2),
         tax_amount = ROUND(v_tax, 2),
         service_charge = v_svc,
         total_amount = GREATEST(ROUND(v_sub + v_tax, 2) + v_svc - COALESCE(v_discount, 0), 0)
   WHERE id = _order_id;
END; $$;
REVOKE ALL ON FUNCTION public.recalc_order_totals(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_order_items_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.recalc_order_totals(COALESCE(NEW.order_id, OLD.order_id));
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.trg_order_items_totals() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_order_items_totals
AFTER INSERT OR UPDATE OR DELETE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.trg_order_items_totals();

CREATE OR REPLACE FUNCTION public.trg_order_modifiers_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_order uuid;
BEGIN
  SELECT order_id INTO v_order FROM public.order_items
   WHERE id = COALESCE(NEW.order_item_id, OLD.order_item_id);
  IF v_order IS NOT NULL THEN PERFORM public.recalc_order_totals(v_order); END IF;
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.trg_order_modifiers_totals() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_order_modifiers_totals
AFTER INSERT OR UPDATE OR DELETE ON public.order_item_modifiers
FOR EACH ROW EXECUTE FUNCTION public.trg_order_modifiers_totals();

CREATE OR REPLACE FUNCTION public.trg_orders_discount_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.discount_amount IS DISTINCT FROM OLD.discount_amount THEN
    PERFORM public.recalc_order_totals(NEW.id);
  END IF;
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.trg_orders_discount_totals() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_orders_discount_totals
AFTER UPDATE OF discount_amount ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.trg_orders_discount_totals();

-- ============ KITCHEN STATUS ROLL-UP ============
CREATE OR REPLACE FUNCTION public.trg_order_items_status_rollup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order uuid := COALESCE(NEW.order_id, OLD.order_id);
  v_active int;
  v_ready int;
  v_preparing int;
  v_current public.order_status;
BEGIN
  SELECT status INTO v_current FROM public.orders WHERE id = v_order;
  IF v_current IN ('PAID','VOID') THEN RETURN NULL; END IF;

  SELECT count(*) FILTER (WHERE status <> 'VOID'),
         count(*) FILTER (WHERE status IN ('READY','SERVED')),
         count(*) FILTER (WHERE status = 'PREPARING')
    INTO v_active, v_ready, v_preparing
  FROM public.order_items WHERE order_id = v_order;

  IF v_active > 0 AND v_ready = v_active THEN
    UPDATE public.orders SET status = 'READY', ready_at = COALESCE(ready_at, now())
     WHERE id = v_order AND status <> 'READY';
  ELSIF v_preparing > 0 AND v_current IN ('OPEN','SENT') THEN
    UPDATE public.orders SET status = 'PREPARING' WHERE id = v_order;
  END IF;
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.trg_order_items_status_rollup() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_order_items_status_rollup
AFTER UPDATE OF status ON public.order_items
FOR EACH ROW EXECUTE FUNCTION public.trg_order_items_status_rollup();

-- ============ PAYMENT POSTING ============
CREATE OR REPLACE FUNCTION public.trg_payment_posted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total numeric;
  v_paid numeric;
  v_table uuid;
BEGIN
  SELECT total_amount, table_id INTO v_total, v_table FROM public.orders WHERE id = NEW.order_id;
  SELECT COALESCE(SUM(amount), 0) INTO v_paid FROM public.payments WHERE order_id = NEW.order_id;

  UPDATE public.orders SET paid_amount = v_paid WHERE id = NEW.order_id;

  IF v_paid >= v_total - 0.01 THEN
    UPDATE public.orders
       SET status = 'PAID', closed_at = COALESCE(closed_at, now())
     WHERE id = NEW.order_id AND status <> 'VOID';
    IF v_table IS NOT NULL THEN
      UPDATE public.dining_tables SET status = 'CLEANING' WHERE id = v_table;
    END IF;
  END IF;
  RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.trg_payment_posted() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_payment_posted
AFTER INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.trg_payment_posted();

-- ============ DOCUMENT NUMBERING ============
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
  ELSIF _table = 'orders' THEN
    SELECT count(*) INTO v_count FROM public.orders WHERE company_id = _company_id;
  ELSE
    RAISE EXCEPTION 'Unsupported document table %', _table;
  END IF;

  RETURN _prefix || '-' || to_char(now(), 'YYYYMMDD') || '-' || lpad((v_count + 1)::text, 4, '0');
END; $$;
GRANT EXECUTE ON FUNCTION public.next_document_number(uuid, text, text) TO authenticated;

-- ============ REALTIME ============
ALTER TABLE public.orders REPLICA IDENTITY FULL;
ALTER TABLE public.order_items REPLICA IDENTITY FULL;
ALTER TABLE public.dining_tables REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.order_items;
-- ===================== ENUMS =====================
CREATE TYPE public.reservation_status AS ENUM ('BOOKED','SEATED','COMPLETED','CANCELLED','NO_SHOW');
CREATE TYPE public.delivery_status AS ENUM ('ASSIGNED','PICKED_UP','DELIVERED','FAILED');
CREATE TYPE public.expense_status AS ENUM ('PENDING','APPROVED','REJECTED');
CREATE TYPE public.production_status AS ENUM ('DRAFT','POSTED','CANCELLED');

-- ===================== RECIPES =====================
CREATE TABLE public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  output_item_id uuid REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  name text NOT NULL,
  yield_quantity numeric NOT NULL DEFAULT 1 CHECK (yield_quantity > 0),
  labour_cost numeric NOT NULL DEFAULT 0,
  overhead_cost numeric NOT NULL DEFAULT 0,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipes TO authenticated;
GRANT ALL ON public.recipes TO service_role;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read recipes" ON public.recipes FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members write recipes" ON public.recipes FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update recipes" ON public.recipes FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete recipes" ON public.recipes FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.recipe_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  loss_percent numeric NOT NULL DEFAULT 0 CHECK (loss_percent >= 0 AND loss_percent < 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipe_lines TO authenticated;
GRANT ALL ON public.recipe_lines TO service_role;
ALTER TABLE public.recipe_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read recipe lines" ON public.recipe_lines FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members write recipe lines" ON public.recipe_lines FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update recipe lines" ON public.recipe_lines FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members delete recipe lines" ON public.recipe_lines FOR DELETE TO authenticated
  USING (company_id = public.current_company_id());

-- ===================== PRODUCTION =====================
CREATE TABLE public.production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id),
  output_item_id uuid NOT NULL REFERENCES public.inventory_items(id),
  batch_number text,
  quantity numeric NOT NULL CHECK (quantity > 0),
  status public.production_status NOT NULL DEFAULT 'DRAFT',
  notes text,
  created_by uuid REFERENCES auth.users(id),
  posted_by uuid REFERENCES auth.users(id),
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_batches TO authenticated;
GRANT ALL ON public.production_batches TO service_role;
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read production" ON public.production_batches FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create production" ON public.production_batches FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update production" ON public.production_batches FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete production" ON public.production_batches FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE OR REPLACE FUNCTION public.post_production_batch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  r RECORD;
  v_yield numeric;
  v_factor numeric;
  v_cost numeric := 0;
  v_labour numeric := 0;
  v_overhead numeric := 0;
  v_avg numeric;
  v_consume numeric;
BEGIN
  IF NEW.status = 'POSTED' AND COALESCE(OLD.status,'DRAFT') <> 'POSTED' THEN
    SELECT yield_quantity, labour_cost, overhead_cost
      INTO v_yield, v_labour, v_overhead
      FROM public.recipes WHERE id = NEW.recipe_id;
    IF v_yield IS NULL OR v_yield <= 0 THEN
      RAISE EXCEPTION 'Recipe has no usable yield quantity';
    END IF;
    v_factor := NEW.quantity / v_yield;

    FOR r IN
      SELECT rl.item_id, rl.quantity, rl.loss_percent
      FROM public.recipe_lines rl WHERE rl.recipe_id = NEW.recipe_id
    LOOP
      v_consume := ROUND(r.quantity * v_factor / (1 - (r.loss_percent / 100.0)), 6);
      SELECT average_cost INTO v_avg FROM public.stock_on_hand
        WHERE branch_id = NEW.branch_id AND item_id = r.item_id;
      v_cost := v_cost + (v_consume * COALESCE(v_avg, 0));
      PERFORM public.apply_stock_movement(
        NEW.company_id, NEW.branch_id, r.item_id, 'OUT',
        v_consume, 0, 'PRODUCTION', NEW.id, NEW.batch_number, auth.uid()
      );
    END LOOP;

    v_cost := v_cost + ((COALESCE(v_labour,0) + COALESCE(v_overhead,0)) * v_factor);

    PERFORM public.apply_stock_movement(
      NEW.company_id, NEW.branch_id, NEW.output_item_id, 'IN',
      NEW.quantity, CASE WHEN NEW.quantity > 0 THEN ROUND(v_cost / NEW.quantity, 6) ELSE 0 END,
      'PRODUCTION', NEW.id, NEW.batch_number, auth.uid()
    );

    NEW.posted_at := now();
    NEW.posted_by := auth.uid();
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.post_production_batch() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_post_production BEFORE UPDATE ON public.production_batches
  FOR EACH ROW EXECUTE FUNCTION public.post_production_batch();

-- ===================== RESERVATIONS =====================
CREATE TABLE public.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  table_id uuid REFERENCES public.dining_tables(id) ON DELETE SET NULL,
  guest_name text NOT NULL,
  guest_phone text,
  party_size smallint NOT NULL DEFAULT 2 CHECK (party_size > 0),
  reserved_for timestamptz NOT NULL,
  status public.reservation_status NOT NULL DEFAULT 'BOOKED',
  notes text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reservations TO authenticated;
GRANT ALL ON public.reservations TO service_role;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read reservations" ON public.reservations FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create reservations" ON public.reservations FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update reservations" ON public.reservations FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete reservations" ON public.reservations FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- ===================== DELIVERY =====================
CREATE TABLE public.delivery_riders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  phone text,
  vehicle text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_riders TO authenticated;
GRANT ALL ON public.delivery_riders TO service_role;
ALTER TABLE public.delivery_riders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read riders" ON public.delivery_riders FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create riders" ON public.delivery_riders FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update riders" ON public.delivery_riders FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete riders" ON public.delivery_riders FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.delivery_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  rider_id uuid REFERENCES public.delivery_riders(id) ON DELETE SET NULL,
  status public.delivery_status NOT NULL DEFAULT 'ASSIGNED',
  delivery_fee numeric NOT NULL DEFAULT 0,
  address text,
  notes text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  picked_up_at timestamptz,
  delivered_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_assignments TO authenticated;
GRANT ALL ON public.delivery_assignments TO service_role;
ALTER TABLE public.delivery_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read deliveries" ON public.delivery_assignments FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create deliveries" ON public.delivery_assignments FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update deliveries" ON public.delivery_assignments FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete deliveries" ON public.delivery_assignments FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- ===================== EXPENSES =====================
CREATE TABLE public.expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expense_categories TO authenticated;
GRANT ALL ON public.expense_categories TO service_role;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read expense categories" ON public.expense_categories FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create expense categories" ON public.expense_categories FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Members update expense categories" ON public.expense_categories FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "Managers delete expense categories" ON public.expense_categories FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.expense_categories(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL CHECK (amount > 0),
  method public.payment_method NOT NULL DEFAULT 'CASH',
  reference text,
  description text NOT NULL,
  status public.expense_status NOT NULL DEFAULT 'PENDING',
  created_by uuid REFERENCES auth.users(id),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT ALL ON public.expenses TO service_role;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read expenses" ON public.expenses FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "Members create expenses" ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND created_by = auth.uid());
CREATE POLICY "Managers update expenses" ON public.expenses FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));
CREATE POLICY "Managers delete expenses" ON public.expenses FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

CREATE OR REPLACE FUNCTION public.stamp_expense_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status <> OLD.status AND NEW.status IN ('APPROVED','REJECTED') THEN
    NEW.approved_at := now();
    NEW.approved_by := auth.uid();
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.stamp_expense_approval() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_expense_approval BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.stamp_expense_approval();

-- ===================== updated_at triggers =====================
CREATE TRIGGER trg_recipes_updated BEFORE UPDATE ON public.recipes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_recipe_lines_updated BEFORE UPDATE ON public.recipe_lines
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_production_updated BEFORE UPDATE ON public.production_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_reservations_updated BEFORE UPDATE ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_riders_updated BEFORE UPDATE ON public.delivery_riders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_delivery_assignments_updated BEFORE UPDATE ON public.delivery_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_expense_categories_updated BEFORE UPDATE ON public.expense_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_expenses_updated BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===================== indexes =====================
CREATE INDEX idx_recipe_lines_recipe ON public.recipe_lines(recipe_id);
CREATE INDEX idx_recipes_company ON public.recipes(company_id);
CREATE INDEX idx_production_company ON public.production_batches(company_id, created_at DESC);
CREATE INDEX idx_reservations_company_time ON public.reservations(company_id, reserved_for);
CREATE INDEX idx_deliveries_company ON public.delivery_assignments(company_id, created_at DESC);
CREATE INDEX idx_expenses_company_date ON public.expenses(company_id, expense_date DESC);
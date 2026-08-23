-- ============================================================
-- Synexus RMS — Phase 1: Identity, RBAC, Company/Branch, Settings
-- ============================================================

CREATE TYPE public.app_role AS ENUM (
  'OWNER','ADMIN','MANAGER','CASHIER','WAITER','CHEF',
  'INVENTORY_MANAGER','PURCHASE_OFFICER','ACCOUNTANT',
  'HR_MANAGER','DELIVERY_RIDER','AUDITOR'
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- ---------- companies ----------
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  legal_name text,
  currency_code text NOT NULL DEFAULT 'PKR' CHECK (length(currency_code) = 3),
  timezone text NOT NULL DEFAULT 'Asia/Karachi',
  tax_number text,
  logo_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_companies_updated BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- branches ----------
CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 24),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  address text,
  phone text,
  is_central_kitchen boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX idx_branches_company ON public.branches(company_id) WHERE is_active;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO authenticated;
GRANT ALL ON public.branches TO service_role;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_branches_updated BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- profiles ----------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  default_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  full_name text NOT NULL DEFAULT '',
  email text,
  phone text,
  avatar_url text,
  employee_code text,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_profiles_company ON public.profiles(company_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- permission catalogue ----------
CREATE TABLE public.permissions (
  code text PRIMARY KEY,
  module text NOT NULL,
  action text NOT NULL,
  label text NOT NULL
);
GRANT SELECT ON public.permissions TO authenticated;
GRANT ALL ON public.permissions TO service_role;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.role_permissions (
  role public.app_role NOT NULL,
  permission_code text NOT NULL REFERENCES public.permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role, permission_code)
);
CREATE INDEX idx_role_permissions_role ON public.role_permissions(role);
GRANT SELECT, INSERT, DELETE ON public.role_permissions TO authenticated;
GRANT ALL ON public.role_permissions TO service_role;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- ---------- user_roles (roles NEVER live on profiles) ----------
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  branch_id uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_user_roles_unique
  ON public.user_roles(user_id, role, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX idx_user_roles_user ON public.user_roles(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ---------- restaurant settings ----------
CREATE TABLE public.restaurant_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  currency_symbol text NOT NULL DEFAULT 'Rs',
  decimal_places smallint NOT NULL DEFAULT 2 CHECK (decimal_places BETWEEN 0 AND 4),
  service_charge_percent numeric(6,3) NOT NULL DEFAULT 0 CHECK (service_charge_percent >= 0 AND service_charge_percent <= 100),
  default_tax_percent numeric(6,3) NOT NULL DEFAULT 0 CHECK (default_tax_percent >= 0 AND default_tax_percent <= 100),
  prices_include_tax boolean NOT NULL DEFAULT false,
  invoice_prefix text NOT NULL DEFAULT 'INV',
  order_prefix text NOT NULL DEFAULT 'ORD',
  enable_dine_in boolean NOT NULL DEFAULT true,
  enable_takeaway boolean NOT NULL DEFAULT true,
  enable_delivery boolean NOT NULL DEFAULT true,
  low_stock_alerts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_settings TO authenticated;
GRANT ALL ON public.restaurant_settings TO service_role;
ALTER TABLE public.restaurant_settings ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_settings_updated BEFORE UPDATE ON public.restaurant_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- audit logs ----------
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  changes jsonb,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_company_created ON public.audit_logs(company_id, created_at DESC);
CREATE INDEX idx_audit_entity ON public.audit_logs(entity_type, entity_id);
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- Security-definer helpers (avoid RLS recursion)
-- ============================================================
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('OWNER','ADMIN')
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role = ur.role
    WHERE ur.user_id = _user_id AND rp.permission_code = _permission
  );
$$;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.profiles WHERE id = auth.uid();
$$;

-- ============================================================
-- RLS policies
-- ============================================================
CREATE POLICY "Members read their company" ON public.companies
  FOR SELECT TO authenticated USING (id = public.current_company_id());
CREATE POLICY "Admins update their company" ON public.companies
  FOR UPDATE TO authenticated
  USING (id = public.current_company_id() AND public.is_admin(auth.uid()))
  WITH CHECK (id = public.current_company_id() AND public.is_admin(auth.uid()));

CREATE POLICY "Members read branches" ON public.branches
  FOR SELECT TO authenticated USING (company_id = public.current_company_id());
CREATE POLICY "Admins manage branches" ON public.branches
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin(auth.uid()))
  WITH CHECK (company_id = public.current_company_id() AND public.is_admin(auth.uid()));

CREATE POLICY "Read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "Read colleagues in company" ON public.profiles
  FOR SELECT TO authenticated
  USING (company_id IS NOT NULL AND company_id = public.current_company_id());
CREATE POLICY "Update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "Admins manage profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin(auth.uid()))
  WITH CHECK (company_id = public.current_company_id() AND public.is_admin(auth.uid()));

CREATE POLICY "Signed-in users read permissions" ON public.permissions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Signed-in users read role permissions" ON public.role_permissions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage role permissions" ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admins read all roles" ON public.user_roles
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins manage roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Members read settings" ON public.restaurant_settings
  FOR SELECT TO authenticated USING (company_id = public.current_company_id());
CREATE POLICY "Admins manage settings" ON public.restaurant_settings
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND public.is_admin(auth.uid()))
  WITH CHECK (company_id = public.current_company_id() AND public.is_admin(auth.uid()));

CREATE POLICY "Auditors and admins read audit logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'AUDITOR'))
  );
CREATE POLICY "Members append audit logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND actor_id = auth.uid());

-- ============================================================
-- Seed the permission catalogue
-- ============================================================
INSERT INTO public.permissions (code, module, action, label)
SELECT c,
       split_part(c, '.', 1),
       split_part(c, '.', 2),
       initcap(replace(split_part(c, '.', 2), '_', ' ')) || ' ' || replace(split_part(c, '.', 1), '_', ' ')
FROM unnest(ARRAY['dashboard.view','user.view','user.create','user.update','user.delete','role.view','role.create','role.update','role.delete','company.view','company.update','branch.view','branch.create','branch.update','branch.delete','store.view','store.create','store.update','store.delete','pos_counter.view','pos_counter.create','pos_counter.update','pos_counter.delete','settings.view','settings.update','approval.view','approval.create','approval.update','approval.delete','approval.approve','approval.reject','audit.view','uom.view','uom.create','uom.update','uom.delete','unit_conversion.view','unit_conversion.create','unit_conversion.update','unit_conversion.delete','item_category.view','item_category.create','item_category.update','item_category.delete','inventory_item.view','inventory_item.create','inventory_item.update','inventory_item.delete','supplier.view','supplier.create','supplier.update','supplier.delete','supplier_item.view','supplier_item.create','supplier_item.update','supplier_item.delete','stock_ledger.view','stock_adjustment.view','stock_adjustment.create','stock_adjustment.update','stock_adjustment.post','stock_adjustment.cancel','stock_on_hand.view','low_stock.view','purchase_requisition.view','purchase_requisition.create','purchase_requisition.update','purchase_requisition.approve','purchase_requisition.cancel','purchase_order.view','purchase_order.create','purchase_order.update','purchase_order.approve','purchase_order.cancel','grn.view','grn.create','grn.post','grn.cancel','purchase_invoice.view','purchase_invoice.create','purchase_invoice.approve','purchase_invoice.cancel','purchase_return.view','purchase_return.create','purchase_return.post','purchase_return.cancel','supplier_ledger.view','supplier_payment.view','supplier_payment.create','supplier_payment.post','supplier_payment.cancel','recipe.view','recipe.create','recipe.update','recipe.delete','recipe.approve','recipe.cost','costing.view','costing.recalculate','menu_category.view','menu_category.create','menu_category.update','menu_category.delete','menu_item.view','menu_item.create','menu_item.update','menu_item.delete','menu_item.availability','menu_modifier.view','menu_modifier.create','menu_modifier.update','menu_modifier.delete','menu_combo.view','menu_combo.create','menu_combo.update','menu_combo.delete','order.view','order.create','order.update','order.delete','order.confirm','order.cancel','order.send_to_kitchen','pos_invoice.view','pos_invoice.create','pos_invoice.pay','pos_invoice.refund','pos_invoice.void','cash_session.view','cash_session.create','cash_session.close','kitchen_station.view','kitchen_station.create','kitchen_station.update','kitchen_station.delete','kitchen_ticket.view','kitchen_ticket.create','kitchen_ticket.update','kitchen_ticket.delete','kitchen_ticket.status','production_batch.view','production_batch.create','production_batch.update','production_batch.delete','production_batch.post','wastage.view','wastage.create','wastage.update','wastage.delete','wastage.approve','wastage.post','floor.view','floor.create','floor.update','floor.delete','table.view','table.create','table.update','table.delete','table.status','table.merge','table.transfer','reservation.view','reservation.create','reservation.update','reservation.delete','delivery_zone.view','delivery_zone.create','delivery_zone.update','delivery_zone.delete','delivery_order.view','delivery_order.create','delivery_order.update','delivery_order.delete','delivery_order.assign_rider','delivery_order.status','delivery_rider.view','delivery_rider.create','delivery_rider.update','delivery_rider.delete','customer.view','customer.create','customer.update','customer.delete','customer.history','customer_feedback.view','customer_feedback.create','customer_feedback.update','customer_feedback.delete','loyalty.view','loyalty.create','loyalty.redeem','promotion.view','promotion.create','promotion.update','promotion.delete','coupon.view','coupon.validate','department.view','department.create','department.update','department.delete','designation.view','designation.create','designation.update','designation.delete','employee.view','employee.create','employee.update','employee.delete','shift.view','shift.create','shift.update','shift.delete','attendance.view','attendance.create','attendance.update','attendance.delete','leave.view','leave.create','leave.update','leave.delete','leave.approve','payroll_run.view','payroll_run.create','payroll_run.update','payroll_run.delete','payroll_run.post','staff_meal.view','staff_meal.create','staff_meal.update','staff_meal.delete','tip.view','tip.create','tip.update','tip.delete','expense_category.view','expense_category.create','expense_category.update','expense_category.delete','expense.view','expense.create','expense.update','expense.delete','expense.approve','expense.post','ledger_account.view','ledger_account.create','ledger_account.update','ledger_account.delete','journal_entry.view','journal_entry.create','journal_entry.update','journal_entry.delete','journal_entry.post','bank_account.view','bank_account.create','bank_account.update','bank_account.delete','cash_bank_transaction.view','cash_bank_transaction.create','cash_bank_transaction.update','cash_bank_transaction.delete','tax_rule.view','tax_rule.create','tax_rule.update','tax_rule.delete','service_charge.view','service_charge.create','service_charge.update','service_charge.delete','report.view','notification.view','notification.create','notification.read','integration.view','integration.create','integration.update','integration.delete','integration_log.view','integration_log.create','backup_log.view','backup_log.create','central_production_plan.view','central_production_plan.create','central_production_plan.update','central_production_plan.delete','branch_requisition.view','branch_requisition.create','branch_requisition.update','branch_requisition.delete','central_dispatch.view','central_dispatch.create','central_dispatch.update','central_dispatch.delete','virtual_brand.view','virtual_brand.create','virtual_brand.update','virtual_brand.delete','franchise_setting.view','franchise_setting.create','franchise_setting.update','franchise_setting.delete','franchise_royalty.view','franchise_royalty.create','franchise_royalty.update','franchise_royalty.delete']) AS c;

-- ============================================================
-- Seed role -> permission grants
-- ============================================================
-- OWNER + ADMIN: everything
INSERT INTO public.role_permissions (role, permission_code)
SELECT r, p.code FROM public.permissions p, unnest(ARRAY['OWNER','ADMIN']::public.app_role[]) AS r;

-- AUDITOR: read-only everywhere
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'AUDITOR', code FROM public.permissions WHERE action = 'view';

-- MANAGER: everything except user/role administration and integrations/backups
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'MANAGER', code FROM public.permissions
WHERE module NOT IN ('role','integration','integration_log','backup_log','franchise_setting','franchise_royalty')
  AND NOT (module = 'user' AND action = 'delete');

-- CASHIER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'CASHIER', code FROM public.permissions
WHERE module IN ('dashboard','order','pos_invoice','cash_session','table','floor','reservation','customer','coupon','notification')
   OR (module IN ('menu_item','menu_category','menu_modifier','menu_combo','promotion','pos_counter','customer_feedback') AND action = 'view');

-- WAITER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'WAITER', code FROM public.permissions
WHERE code IN ('dashboard.view','order.view','order.create','order.update','order.send_to_kitchen','customer.view','customer.create','notification.view','notification.read')
   OR module IN ('table','reservation')
   OR (module IN ('menu_item','menu_category','menu_modifier','menu_combo','floor') AND action = 'view');

-- CHEF / kitchen staff
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'CHEF', code FROM public.permissions
WHERE module IN ('kitchen_station','kitchen_ticket','production_batch')
   OR code IN ('dashboard.view','order.view','menu_item.view','menu_item.availability','recipe.view','wastage.view','wastage.create','stock_on_hand.view','notification.view','notification.read');

-- INVENTORY_MANAGER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'INVENTORY_MANAGER', code FROM public.permissions
WHERE module IN ('inventory_item','item_category','stock_ledger','stock_adjustment','stock_on_hand','low_stock','uom','unit_conversion','wastage','store','grn','production_batch','branch_requisition','central_dispatch')
   OR code IN ('dashboard.view','recipe.view','supplier.view','supplier_item.view','report.view','notification.view','notification.read');

-- PURCHASE_OFFICER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'PURCHASE_OFFICER', code FROM public.permissions
WHERE module IN ('supplier','supplier_item','supplier_ledger','purchase_requisition','purchase_order','purchase_invoice','purchase_return','grn')
   OR code IN ('dashboard.view','inventory_item.view','item_category.view','uom.view','stock_on_hand.view','low_stock.view','report.view','notification.view','notification.read');

-- ACCOUNTANT
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'ACCOUNTANT', code FROM public.permissions
WHERE module IN ('ledger_account','journal_entry','expense','expense_category','bank_account','cash_bank_transaction','tax_rule','service_charge','supplier_payment','supplier_ledger','tip','report')
   OR code IN ('dashboard.view','cash_session.view','pos_invoice.view','purchase_invoice.view','payroll_run.view','costing.view','audit.view','notification.view','notification.read');

-- HR_MANAGER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'HR_MANAGER', code FROM public.permissions
WHERE module IN ('department','designation','employee','shift','attendance','leave','payroll_run','staff_meal','tip')
   OR code IN ('dashboard.view','user.view','report.view','notification.view','notification.read');

-- DELIVERY_RIDER
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'DELIVERY_RIDER', code FROM public.permissions
WHERE code IN ('dashboard.view','delivery_order.view','delivery_order.status','delivery_zone.view','order.view','notification.view','notification.read');

-- ============================================================
-- New-user bootstrap: first signup becomes OWNER of a new company
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company_id uuid;
  v_branch_id uuid;
  v_is_first boolean;
BEGIN
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles) INTO v_is_first;

  IF v_is_first THEN
    INSERT INTO public.companies (name, legal_name)
    VALUES (
      COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'company_name', ''), 'My Restaurant'),
      NULLIF(NEW.raw_user_meta_data ->> 'company_name', '')
    )
    RETURNING id INTO v_company_id;

    INSERT INTO public.branches (company_id, code, name)
    VALUES (v_company_id, 'MAIN', 'Main Branch')
    RETURNING id INTO v_branch_id;

    INSERT INTO public.restaurant_settings (company_id) VALUES (v_company_id);
  ELSE
    SELECT id INTO v_company_id FROM public.companies ORDER BY created_at LIMIT 1;
    SELECT id INTO v_branch_id FROM public.branches
      WHERE company_id = v_company_id ORDER BY created_at LIMIT 1;
  END IF;

  INSERT INTO public.profiles (id, company_id, default_branch_id, full_name, email)
  VALUES (
    NEW.id,
    v_company_id,
    v_branch_id,
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''), split_part(COALESCE(NEW.email, ''), '@', 1)),
    NEW.email
  );

  IF v_is_first THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'OWNER');
  END IF;

  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
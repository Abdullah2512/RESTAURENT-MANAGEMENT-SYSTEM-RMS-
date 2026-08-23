-- ============ CHART OF ACCOUNTS ============
CREATE TYPE public.account_type AS ENUM ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE');
CREATE TYPE public.journal_status AS ENUM ('DRAFT','POSTED','VOID');

CREATE TABLE public.chart_of_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  type public.account_type NOT NULL,
  parent_id uuid REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chart_of_accounts TO authenticated;
GRANT ALL ON public.chart_of_accounts TO service_role;
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "coa_select" ON public.chart_of_accounts FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "coa_write" ON public.chart_of_accounts FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')));

CREATE TRIGGER trg_coa_updated BEFORE UPDATE ON public.chart_of_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ JOURNAL ENTRIES ============
CREATE TABLE public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  entry_number text NOT NULL DEFAULT '',
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  memo text NOT NULL DEFAULT '',
  source_type text NOT NULL DEFAULT 'MANUAL',
  source_id uuid,
  status public.journal_status NOT NULL DEFAULT 'DRAFT',
  posted_at timestamptz,
  posted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_entries TO authenticated;
GRANT ALL ON public.journal_entries TO service_role;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "je_select" ON public.journal_entries FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "je_insert" ON public.journal_entries FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')));
CREATE POLICY "je_update" ON public.journal_entries FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND status = 'DRAFT' AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')))
  WITH CHECK (company_id = public.current_company_id());
CREATE POLICY "je_delete" ON public.journal_entries FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND status = 'DRAFT' AND public.is_admin(auth.uid()));

CREATE TRIGGER trg_je_updated BEFORE UPDATE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.journal_entry_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  description text,
  debit numeric(14,2) NOT NULL DEFAULT 0,
  credit numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_entry_lines TO authenticated;
GRANT ALL ON public.journal_entry_lines TO service_role;
ALTER TABLE public.journal_entry_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "jel_select" ON public.journal_entry_lines FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "jel_write" ON public.journal_entry_lines FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_permission(auth.uid(),'journal_entry.create')));

CREATE INDEX idx_jel_entry ON public.journal_entry_lines(journal_entry_id);
CREATE INDEX idx_jel_account ON public.journal_entry_lines(account_id);
CREATE INDEX idx_je_date ON public.journal_entries(company_id, entry_date DESC);

-- ============ NUMBERING + BALANCE GUARD ============
CREATE OR REPLACE FUNCTION public.set_journal_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count bigint;
BEGIN
  IF COALESCE(NEW.entry_number,'') = '' THEN
    SELECT count(*) INTO v_count FROM public.journal_entries WHERE company_id = NEW.company_id;
    NEW.entry_number := 'JV-' || to_char(now(),'YYYYMMDD') || '-' || lpad((v_count+1)::text, 4, '0');
  END IF;
  IF NEW.created_by IS NULL THEN NEW.created_by := auth.uid(); END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.set_journal_number() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_je_number BEFORE INSERT ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_journal_number();

CREATE OR REPLACE FUNCTION public.guard_journal_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_debit numeric; v_credit numeric; v_lines int;
BEGIN
  IF NEW.status = 'POSTED' AND COALESCE(OLD.status,'DRAFT') <> 'POSTED' THEN
    SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0), count(*)
      INTO v_debit, v_credit, v_lines
      FROM public.journal_entry_lines WHERE journal_entry_id = NEW.id;
    IF v_lines < 2 THEN
      RAISE EXCEPTION 'A journal entry needs at least two lines';
    END IF;
    IF round(v_debit,2) <> round(v_credit,2) THEN
      RAISE EXCEPTION 'Journal entry is out of balance: debits % vs credits %', v_debit, v_credit;
    END IF;
    NEW.posted_at := now();
    NEW.posted_by := COALESCE(NEW.posted_by, auth.uid());
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.guard_journal_post() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_je_guard BEFORE UPDATE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_journal_post();

-- ============ AUTOMATIC POSTING HELPERS ============
CREATE OR REPLACE FUNCTION public.account_id_by_code(_company_id uuid, _code text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.chart_of_accounts WHERE company_id = _company_id AND code = _code LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.account_id_by_code(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.post_payment_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entry uuid;
  v_order RECORD;
  v_paid numeric;
  v_ratio numeric;
  v_cash_code text;
  v_cash uuid; v_sales uuid; v_tax uuid; v_service uuid;
BEGIN
  SELECT subtotal, tax_amount, service_charge, discount_amount, total_amount, order_number
    INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order IS NULL OR COALESCE(v_order.total_amount,0) <= 0 THEN RETURN NULL; END IF;

  v_ratio := LEAST(NEW.amount / v_order.total_amount, 1);
  v_cash_code := CASE NEW.method WHEN 'CASH' THEN '1010' WHEN 'CREDIT' THEN '1200' ELSE '1020' END;

  v_cash    := public.account_id_by_code(NEW.company_id, v_cash_code);
  v_sales   := public.account_id_by_code(NEW.company_id, '4010');
  v_tax     := public.account_id_by_code(NEW.company_id, '2100');
  v_service := public.account_id_by_code(NEW.company_id, '4020');
  IF v_cash IS NULL OR v_sales IS NULL THEN RETURN NULL; END IF;

  INSERT INTO public.journal_entries (company_id, branch_id, entry_date, memo, source_type, source_id, status, posted_at)
  VALUES (NEW.company_id, NEW.branch_id, CURRENT_DATE,
          'Sale settlement ' || v_order.order_number, 'SALE', NEW.order_id, 'POSTED', now())
  RETURNING id INTO v_entry;

  INSERT INTO public.journal_entry_lines (company_id, journal_entry_id, account_id, description, debit, credit)
  VALUES (NEW.company_id, v_entry, v_cash, 'Amount received', round(NEW.amount, 2), 0);

  INSERT INTO public.journal_entry_lines (company_id, journal_entry_id, account_id, description, debit, credit)
  VALUES (NEW.company_id, v_entry, v_sales, 'Food & beverage sales', 0,
          round((v_order.subtotal - v_order.discount_amount) * v_ratio, 2));

  IF v_tax IS NOT NULL AND v_order.tax_amount > 0 THEN
    INSERT INTO public.journal_entry_lines (company_id, journal_entry_id, account_id, description, debit, credit)
    VALUES (NEW.company_id, v_entry, v_tax, 'Sales tax payable', 0, round(v_order.tax_amount * v_ratio, 2));
  END IF;

  IF v_service IS NOT NULL AND v_order.service_charge > 0 THEN
    INSERT INTO public.journal_entry_lines (company_id, journal_entry_id, account_id, description, debit, credit)
    VALUES (NEW.company_id, v_entry, v_service, 'Service charge', 0, round(v_order.service_charge * v_ratio, 2));
  END IF;

  -- rounding plug so the entry always balances
  SELECT COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0) INTO v_paid
    FROM public.journal_entry_lines WHERE journal_entry_id = v_entry;
  IF round(v_paid, 2) <> 0 THEN
    UPDATE public.journal_entry_lines
       SET credit = round(credit + v_paid, 2)
     WHERE journal_entry_id = v_entry AND account_id = v_sales;
  END IF;

  RETURN NULL;
END; $$;
REVOKE EXECUTE ON FUNCTION public.post_payment_journal() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_payment_journal AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.post_payment_journal();

CREATE OR REPLACE FUNCTION public.post_expense_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entry uuid; v_expense uuid; v_cash uuid; v_cash_code text;
BEGIN
  IF NEW.status = 'APPROVED' AND COALESCE(OLD.status,'PENDING') <> 'APPROVED' THEN
    v_cash_code := CASE NEW.method WHEN 'CASH' THEN '1010' WHEN 'CREDIT' THEN '2010' ELSE '1020' END;
    v_expense := public.account_id_by_code(NEW.company_id, '5100');
    v_cash := public.account_id_by_code(NEW.company_id, v_cash_code);
    IF v_expense IS NULL OR v_cash IS NULL THEN RETURN NULL; END IF;

    INSERT INTO public.journal_entries (company_id, branch_id, entry_date, memo, source_type, source_id, status, posted_at)
    VALUES (NEW.company_id, NEW.branch_id, NEW.expense_date, 'Expense: ' || NEW.description, 'EXPENSE', NEW.id, 'POSTED', now())
    RETURNING id INTO v_entry;

    INSERT INTO public.journal_entry_lines (company_id, journal_entry_id, account_id, description, debit, credit)
    VALUES (NEW.company_id, v_entry, v_expense, NEW.description, round(NEW.amount,2), 0),
           (NEW.company_id, v_entry, v_cash, 'Paid via ' || NEW.method, 0, round(NEW.amount,2));
  END IF;
  RETURN NULL;
END; $$;
REVOKE EXECUTE ON FUNCTION public.post_expense_journal() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_expense_journal AFTER UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.post_expense_journal();

-- ============ SEED CHART OF ACCOUNTS FOR EXISTING COMPANIES ============
INSERT INTO public.chart_of_accounts (company_id, code, name, type)
SELECT c.id, v.code, v.name, v.type::public.account_type
FROM public.companies c
CROSS JOIN (VALUES
  ('1010','Cash in hand','ASSET'),
  ('1020','Bank account','ASSET'),
  ('1100','Inventory','ASSET'),
  ('1200','Accounts receivable','ASSET'),
  ('2010','Accounts payable','LIABILITY'),
  ('2100','Sales tax payable','LIABILITY'),
  ('3010','Owner equity','EQUITY'),
  ('4010','Food & beverage sales','INCOME'),
  ('4020','Service charge income','INCOME'),
  ('5010','Cost of goods sold','EXPENSE'),
  ('5020','Wastage & spoilage','EXPENSE'),
  ('5100','Operating expenses','EXPENSE'),
  ('5200','Salaries & wages','EXPENSE'),
  ('5300','Rent & utilities','EXPENSE')
) AS v(code,name,type)
ON CONFLICT (company_id, code) DO NOTHING;

-- seed the chart for any company created later
CREATE OR REPLACE FUNCTION public.seed_chart_of_accounts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.chart_of_accounts (company_id, code, name, type)
  SELECT NEW.id, v.code, v.name, v.type::public.account_type
  FROM (VALUES
    ('1010','Cash in hand','ASSET'),
    ('1020','Bank account','ASSET'),
    ('1100','Inventory','ASSET'),
    ('1200','Accounts receivable','ASSET'),
    ('2010','Accounts payable','LIABILITY'),
    ('2100','Sales tax payable','LIABILITY'),
    ('3010','Owner equity','EQUITY'),
    ('4010','Food & beverage sales','INCOME'),
    ('4020','Service charge income','INCOME'),
    ('5010','Cost of goods sold','EXPENSE'),
    ('5020','Wastage & spoilage','EXPENSE'),
    ('5100','Operating expenses','EXPENSE'),
    ('5200','Salaries & wages','EXPENSE'),
    ('5300','Rent & utilities','EXPENSE')
  ) AS v(code,name,type)
  ON CONFLICT (company_id, code) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.seed_chart_of_accounts() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_company_chart AFTER INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.seed_chart_of_accounts();
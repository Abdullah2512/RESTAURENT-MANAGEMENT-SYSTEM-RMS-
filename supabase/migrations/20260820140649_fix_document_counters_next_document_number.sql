-- Migration: 20260820140649_fix_document_counters_next_document_number.sql
-- Adds document_counters and replaces next_document_number with a transaction-safe implementation

BEGIN;

-- Create a persistent counter table per company and prefix
CREATE TABLE IF NOT EXISTS public.document_counters (
  company_id uuid NOT NULL,
  prefix text NOT NULL,
  last_seq bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (company_id, prefix)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_counters TO authenticated;
GRANT ALL ON public.document_counters TO service_role;
ALTER TABLE public.document_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "doc_counters_read" ON public.document_counters FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
CREATE POLICY "doc_counters_write" ON public.document_counters FOR ALL TO authenticated
  USING (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')))
  WITH CHECK (company_id = public.current_company_id() AND (public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'MANAGER')));

-- Initialize counters from existing document numbers so we won't generate duplicates
-- Orders: prefix 'ORD', format assumed: ORD-YYYYMMDD-####
INSERT INTO public.document_counters(company_id, prefix, last_seq)
SELECT company_id, 'ORD', COALESCE(MAX(NULLIF(split_part(order_number, '-', 3), '')::bigint), 0)
FROM public.orders WHERE order_number IS NOT NULL GROUP BY company_id
ON CONFLICT (company_id, prefix) DO NOTHING;

-- Purchase Orders: prefix 'PO'
INSERT INTO public.document_counters(company_id, prefix, last_seq)
SELECT company_id, 'PO', COALESCE(MAX(NULLIF(split_part(po_number, '-', 3), '')::bigint), 0)
FROM public.purchase_orders WHERE po_number IS NOT NULL GROUP BY company_id
ON CONFLICT (company_id, prefix) DO NOTHING;

-- Goods Receipts: prefix 'GRN'
INSERT INTO public.document_counters(company_id, prefix, last_seq)
SELECT company_id, 'GRN', COALESCE(MAX(NULLIF(split_part(grn_number, '-', 3), '')::bigint), 0)
FROM public.goods_receipts WHERE grn_number IS NOT NULL GROUP BY company_id
ON CONFLICT (company_id, prefix) DO NOTHING;

-- Replace the next_document_number implementation with a transaction-safe atomic upsert
CREATE OR REPLACE FUNCTION public.next_document_number(_company_id uuid, _prefix text, _table text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq bigint;
BEGIN
  -- Atomically insert or increment the counter for this (company, prefix)
  INSERT INTO public.document_counters(company_id, prefix, last_seq)
    VALUES (_company_id, _prefix, 1)
  ON CONFLICT (company_id, prefix)
    DO UPDATE SET last_seq = public.document_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN _prefix || '-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
END; $$;

GRANT EXECUTE ON FUNCTION public.next_document_number(uuid, text, text) TO authenticated;

COMMIT;

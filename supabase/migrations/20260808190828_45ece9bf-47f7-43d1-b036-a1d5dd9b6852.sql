-- Internal trigger / posting routines: not callable directly by clients
REVOKE ALL ON FUNCTION public.apply_stock_movement(uuid, uuid, uuid, public.stock_direction, numeric, numeric, text, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_goods_receipt() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_wastage_entry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalc_purchase_order() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_purchase_order_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

-- Keep helpers required by RLS policies and app flows
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_document_number(uuid, text, text) TO authenticated;
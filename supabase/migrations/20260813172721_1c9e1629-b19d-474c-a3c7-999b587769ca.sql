INSERT INTO public.user_roles (user_id, role)
VALUES ('72c13663-3c34-4c94-bc67-9656b1aeca75', 'OWNER')
ON CONFLICT DO NOTHING;

DELETE FROM public.user_roles
WHERE user_id = '72c13663-3c34-4c94-bc67-9656b1aeca75'
  AND role = 'CASHIER';
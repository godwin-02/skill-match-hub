-- Allow any authenticated user to read user_roles rows where role = 'student'.
-- This is needed so companies can fetch student IDs to send notifications.
-- It does NOT expose sensitive data — only user_id + role = 'student'.

DROP POLICY IF EXISTS "user_roles_select_students_public" ON public.user_roles;
CREATE POLICY "user_roles_select_students_public" ON public.user_roles
  FOR SELECT TO authenticated
  USING (role = 'student');

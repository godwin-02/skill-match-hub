-- ============================================================
-- Create initial admin account
-- ============================================================
-- This migration creates one admin account in auth.users and
-- assigns the "admin" role in user_roles.
--
-- HOW TO USE:
--   1. Replace the placeholder values below with real credentials.
--   2. Run this in Supabase Dashboard → SQL Editor.
--   3. The admin can then log in at /auth with those credentials.
--
-- IMPORTANT:
--   - Email must be a real address you control (or any placeholder for dev).
--   - The password hash below uses Supabase's bcrypt format.
--   - For production: create the user in Supabase Auth Dashboard UI instead,
--     then just run the INSERT INTO user_roles block below.
-- ============================================================

DO $$
DECLARE
  admin_uid  UUID;
  admin_email TEXT := 'admin@skillsync.dev';   -- ← change for production
BEGIN

  -- ── 1. Check if admin already exists ──────────────────────────────────
  SELECT id INTO admin_uid
  FROM auth.users
  WHERE email = admin_email
  LIMIT 1;

  -- ── 2. If not, create them ─────────────────────────────────────────────
  IF admin_uid IS NULL THEN
    admin_uid := gen_random_uuid();

    INSERT INTO auth.users (
      id,
      instance_id,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_user_meta_data,
      role,
      aud,
      created_at,
      updated_at,
      is_super_admin,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change
    ) VALUES (
      admin_uid,
      '00000000-0000-0000-0000-000000000000',
      admin_email,
      -- Default password: Admin@SkillSync1  (bcrypt hash — change in production)
      crypt('Admin@SkillSync1', gen_salt('bf')),
      now(),                          -- email already confirmed
      jsonb_build_object(
        'full_name', 'Platform Admin',
        'role',      'admin'
      ),
      'authenticated',
      'authenticated',
      now(),
      now(),
      false,
      '',
      '',
      '',
      ''
    );

    -- profiles row (the handle_new_user trigger may have fired already;
    -- use ON CONFLICT to be safe)
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (admin_uid, admin_email, 'Platform Admin')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- ── 3. Ensure admin role in user_roles ────────────────────────────────
  -- Remove any existing non-admin role first to avoid duplicates
  DELETE FROM public.user_roles
  WHERE user_id = admin_uid AND role != 'admin';

  INSERT INTO public.user_roles (user_id, role)
  VALUES (admin_uid, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  RAISE NOTICE 'Admin account ready. ID = %, Email = %', admin_uid, admin_email;
END;
$$;

-- ============================================================
-- RLS: ensure admin can read/write everything needed
-- ============================================================

-- Admin can read ALL applications (already covered by existing policy,
-- but adding explicit check for clarity)
DROP POLICY IF EXISTS "applications_select_admin" ON public.applications;
CREATE POLICY "applications_select_admin" ON public.applications
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin can read ALL messages
DROP POLICY IF EXISTS "messages_select_admin" ON public.messages;
CREATE POLICY "messages_select_admin" ON public.messages
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin can delete any message (for moderation)
DROP POLICY IF EXISTS "messages_delete_admin" ON public.messages;
CREATE POLICY "messages_delete_admin" ON public.messages
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin can read ALL profiles
DROP POLICY IF EXISTS "profiles_select_admin" ON public.profiles;
CREATE POLICY "profiles_select_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin can read ALL user_roles
DROP POLICY IF EXISTS "user_roles_select_admin" ON public.user_roles;
CREATE POLICY "user_roles_select_admin" ON public.user_roles
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Admin can read ALL notifications (needed for activity feed)
DROP POLICY IF EXISTS "notifications_select_admin" ON public.notifications;
CREATE POLICY "notifications_select_admin" ON public.notifications
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

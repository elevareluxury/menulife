-- =============================================================================
-- Suspensión con regla y aviso (auditoría del panel P0-3; DSA art. 17: "statement of reasons")
--
-- · profiles.suspension_rule: qué regla incumple (los mismos códigos que las denuncias + derechos de autor y
--   privacidad). Studio la muestra traducida al idioma de la persona, con el detalle y "Pedir revisión".
-- · admin_set_suspension suma p_rule (sin regla al suspender = 'other'); admin_resolve_report usa el motivo de la
--   denuncia. Lo cambian sólo las RPC de moderación (mycen_suspension_guard, como el resto de la suspensión) y no sube
--   la revisión del autosave.
-- · admin_suspension_notice: lo que necesita la Edge Function admin-support para avisarle por mail a la persona (su
--   email e idioma, la regla y el detalle). Nunca con una retención por abuso sexual infantil (docs/seguridad/csam.md:
--   no avisar). Queda en la bitácora.
-- Idempotente. Se aplica en Supabase → SQL Editor después de 20261215000001. Tests: tests/db/suspension_rules.test.sql.
-- =============================================================================

begin;

alter table public.profiles add column if not exists suspension_rule text;
alter table public.profiles drop constraint if exists profiles_suspension_rule_check;
alter table public.profiles add constraint profiles_suspension_rule_check check (suspension_rule is null or suspension_rule in
  ('spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other'));

-- Sólo las RPC de moderación cambian la suspensión (20261011000001 + la regla)
create or replace function public.mycen_suspension_guard()
returns trigger language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if (new.suspended_at is distinct from old.suspended_at or new.suspension_reason is distinct from old.suspension_reason
      or new.suspension_rule is distinct from old.suspension_rule)
     and coalesce(current_setting('mycen.moderating', true), '') <> 'on' then
    raise exception 'SUSPENSION_LOCKED' using errcode = '42501';
  end if;
  return new;
end $$;

-- Suspender no es un cambio de contenido: no sube la revisión (20261011000001 + la regla)
create or replace function public.mycen_profile_revision()
returns trigger language plpgsql set search_path = public, extensions, pg_temp as $$
declare
  v_skip text[] := array['revision', 'status', 'published_version_id', 'published_at', 'updated_at', 'onboarding_step',
                         'suspended_at', 'suspension_reason', 'suspension_rule'];
begin
  if (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip) then
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;

drop function if exists public.admin_set_suspension(uuid, boolean, text);
create or replace function public.admin_set_suspension(p_profile_id uuid, p_suspended boolean, p_reason text default null, p_rule text default null)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_rows integer;
  v_rule text := case when p_rule in ('spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other')
                      then p_rule else 'other' end;
begin
  perform mycen_assert_admin();
  perform set_config('mycen.moderating', 'on', true);
  update profiles set
    suspended_at      = case when p_suspended then coalesce(suspended_at, now()) end,
    suspension_reason = case when p_suspended then left(nullif(btrim(coalesce(p_reason, '')), ''), 300) end,
    suspension_rule   = case when p_suspended then v_rule end
  where id = p_profile_id;
  get diagnostics v_rows = row_count;
  perform set_config('mycen.moderating', '', true);
  if v_rows = 0 then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.admin_set_suspension(uuid, boolean, text, text) from public, anon;
grant execute on function public.admin_set_suspension(uuid, boolean, text, text) to authenticated;

-- Resolver una denuncia suspendiendo: la regla es el motivo de la denuncia (20261011000001 + la regla)
create or replace function public.admin_resolve_report(p_report_id uuid, p_action text, p_note text default null)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  r public.profile_reports;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  perform mycen_assert_admin();
  select * into r from profile_reports where id = p_report_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;

  if p_action = 'dismiss' then
    update profile_reports set status = 'dismissed', resolution_note = v_note, resolved_by = auth.uid(), resolved_at = now()
    where id = p_report_id;
  elsif p_action = 'suspend' then
    perform admin_set_suspension(r.profile_id, true, v_note, r.reason);
    update profile_reports set status = 'actioned', resolution_note = v_note, resolved_by = auth.uid(), resolved_at = now()
    where profile_id = r.profile_id and status = 'open';
  else
    raise exception 'INVALID_ACTION' using errcode = '22023';
  end if;
end $$;
revoke all on function public.admin_resolve_report(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_report(uuid, text, text) to authenticated;

-- Para el mail de aviso (Edge Function admin-support, con la sesión del super-admin)
create or replace function public.admin_suspension_notice(p_profile_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  p      profiles;
  v_mail text;
  v_lang text;
begin
  perform mycen_assert_admin();
  select * into p from profiles where id = p_profile_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if p.suspended_at is null then return jsonb_build_object('ok', false, 'reason', 'not_suspended'); end if;
  -- Abuso sexual infantil: no se avisa (puede entorpecer a la autoridad)
  if exists (select 1 from mycen_legal_holds h where h.user_id = p.user_id and h.reason = 'csam') then
    return jsonb_build_object('ok', false, 'reason', 'csam');
  end if;
  select lower(u.email), u.raw_user_meta_data ->> 'locale' into v_mail, v_lang from auth.users u where u.id = p.user_id;
  if v_mail is null then return jsonb_build_object('ok', false, 'reason', 'no_email'); end if;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'suspension_notice', 'profiles', p.id::text,
          jsonb_build_object('handle', mycen_space_handle(p.id), 'rule', p.suspension_rule));
  return jsonb_build_object('ok', true, 'email', v_mail, 'handle', mycen_space_handle(p.id),
    'rule', coalesce(p.suspension_rule, 'other'), 'detail', p.suspension_reason,
    'locale', coalesce((select language from user_settings where user_id = p.user_id),
                       case when v_lang in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru') then v_lang end, 'es'));
end $$;
revoke all on function public.admin_suspension_notice(uuid) from public, anon;
grant execute on function public.admin_suspension_notice(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

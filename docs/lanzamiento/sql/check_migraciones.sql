-- ¿Qué migraciones faltan aplicar? Pegar en Supabase → SQL Editor y correr: sólo LEE, no cambia nada.
-- Devuelve una fila por migración con "OK" o "FALTA". Si alguna dice FALTA, pegar ese archivo de
-- supabase/migrations/ (en orden de fecha) y volver a correr esto.
with checks(migracion, aplicada) as (values
  ('20261001000001_mycen_profiles_foundation',      to_regclass('public.profile_modules') is not null),
  ('20261001000002_mycen_import_hub',                exists (select 1 from pg_proc where proname = 'mycen_import_hub')),
  ('20261001000003_security_move_mp_token',          to_regclass('public.restaurant_secrets') is not null),
  ('20261002000001_profile_cards_tags_life_tasks',   to_regclass('public.life_tasks') is not null),
  ('20261003000001_cutover_resync_delete_account',   exists (select 1 from pg_proc where proname = 'delete_my_account')),
  ('20261004000001_user_settings',                   to_regclass('public.user_settings') is not null),
  ('20261005000001_brain_tasks',                     exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'life_brain_items' and column_name = 'is_focus')),
  ('20261006000001_goal_connections',                to_regclass('public.idx_lbi_goal') is not null),
  ('20261007000001_identity_spaces_expand',          to_regclass('public.identities') is not null),
  ('20261008000001_identity_versioned_publishing',   exists (select 1 from pg_proc where proname = 'publish_space')),
  ('20261009000001_identity_projects',               exists (select 1 from pg_proc where proname = 'get_public_project')),
  ('20261010000001_identity_links_connect',          exists (select 1 from pg_proc where proname = 'profile_traffic_sources')),
  ('20261011000001_identity_moderation',             to_regclass('public.profile_reports') is not null),
  ('20261012000001_identity_spaces',                 exists (select 1 from pg_proc where proname = 'duplicate_space')),
  ('20261013000001_launch_sitemap',                  exists (select 1 from pg_proc where proname = 'public_sitemap')),
  ('20261014000001_launch_errors',                   to_regclass('public.app_errors') is not null),
  ('20261015000001_v1_profile_look',                 exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'huella_salt')),
  ('20261016000001_v1_media_module',                 exists (select 1 from pg_constraint where conname = 'profile_modules_type_check' and pg_get_constraintdef(oid) like '%media%')),
  ('20261017000001_v1_profile_messages',             to_regclass('public.profile_messages') is not null),
  ('20261018000001_v1_referrals',                    to_regclass('public.referrals') is not null),
  ('20261019000001_v1_task_recurrence',              exists (select 1 from pg_proc where proname = 'life_valid_recurrence')),
  ('20261020000001_v1_habits',                       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'life_habits' and column_name = 'target_value')),
  ('20261021000001_v1_daily_review',                 to_regclass('public.life_daily_reviews') is not null),
  ('20261022000001_v1_product_events',               to_regclass('public.product_events') is not null),
  ('20261023000001_security_hardening',              exists (select 1 from pg_policies where policyname = 'super_admins_read')),
  ('20261023000002_access_requests_admin',           exists (select 1 from pg_policies where policyname = 'access_requests_admin_select')),
  ('20261024000001_v1_more_accents',                 exists (select 1 from pg_proc where proname = 'mycen_valid_profile_look' and prosrc like '%pizarra%')),
  ('20261025000001_v1_verification',                 to_regclass('public.verification_requests') is not null),
  ('20261026000001_life_goal_owner',                 exists (select 1 from pg_proc where proname = 'life_check_goal_owner')),
  ('20261027000001_life_recurring_transactions',     to_regclass('public.life_recurring_transactions') is not null),
  ('20261028000001_life_calendar_feed',              to_regclass('public.life_calendar_feeds') is not null),
  ('20261029000001_life_custom_categories',          to_regclass('public.life_categories') is not null),
  ('20261029000002_life_installments',               to_regclass('public.life_installment_plans') is not null),
  ('20261029000003_life_shared_expenses',            to_regclass('public.life_splits') is not null),
  ('20261030000001_life_budgets',                    to_regclass('public.life_budgets') is not null),
  ('20261030000002_life_reflection',                 to_regclass('public.life_weekly_reviews') is not null),
  ('20261030000003_life_why',                        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'life_habits' and column_name = 'why')),
  ('20261030000004_life_journal',                    to_regclass('public.life_journal_entries') is not null),
  ('20261031000001_bio_module_types',                exists (select 1 from pg_constraint where conname = 'profile_modules_type_check' and pg_get_constraintdef(oid) like '%latest_video%')),
  ('20261031000002_profile_collab_messages',         exists (select 1 from pg_proc where proname = 'submit_profile_collab')),
  ('20261031000003_profile_subscribers',             to_regclass('public.profile_subscribers') is not null),
  ('20261101000001_profile_click_analytics',         exists (select 1 from pg_proc where proname = 'profile_click_stats')),
  ('20261102000001_audit2_db',                       exists (select 1 from pg_proc where proname = 'mycen_check_published_version')),
  ('20261103000002_life_task_next_once',             exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'life_brain_items' and column_name = 'occurrence_of')),
  ('20261104000001_site_flags',                      to_regclass('public.mycen_site_flags') is not null),
  ('20261105000001_admin_console',                   to_regclass('public.admin_audit_log') is not null),
  ('20261106000001_message_block_report',            to_regclass('public.profile_blocked_senders') is not null),
  ('20261107000001_testimonials_rls',                exists (select 1 from pg_policies where policyname = 'testimonials_public_read')),
  ('20261107000002 + 20261108000001 (Business)',     not has_column_privilege('anon', 'public.restaurants', 'email', 'select')),
  ('20261109000001_life_web_push',                   to_regclass('public.life_push_subscriptions') is not null),
  ('20261110000001_reserved_usernames_expand',       exists (select 1 from public.reserved_usernames where username = 'mycenhq')),
  ('20261111000001_life_os_metrics',                 to_regclass('public.product_event_types') is not null),
  ('20261112000001_life_onboarding',                 exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_settings' and column_name = 'life_onboarding_at')),
  ('20261113000001_signup_sources',                  exists (select 1 from pg_proc where proname = 'admin_signup_sources')),
  ('20261114000001_advisor_hardening',               exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'business_media_owner_select')),
  ('20261115000001_admin_system_status',             exists (select 1 from pg_proc where proname = 'admin_system_status')),
  ('20261116000001_admin_growth',                    to_regclass('public.user_activity_days') is not null),
  ('20261117000001_launch_hardening',                to_regclass('public.app_error_hits_hash_day_idx') is not null),
  ('20261118000001_status_app_queries',              exists (select 1 from pg_proc where proname = 'admin_system_status' and prosrc like '%authenticator%')),
  ('20261119000001_identity_modules_v2',              to_regclass('public.profile_poll_votes') is not null),
  -- Sin la tabla de presupuestos (Business no se usó en esta base) la migración no tiene nada que crear
  ('20261120000001_business_quotes_lockdown',         to_regclass('public.service_quotes') is null or exists (select 1 from pg_proc where proname = 'get_public_quote')),
  ('20261121000001_retention_hardening',              exists (select 1 from pg_proc where proname = 'mycen_purge_expired')),
  ('20261122000001_identity_events_module',           exists (select 1 from pg_constraint where conname = 'profile_modules_type_check' and pg_get_constraintdef(oid) like '%events%')),
  ('20261123000001_web_launch_hardening',             exists (select 1 from pg_proc where proname = 'mycen_username_impersonates')),
  ('20261124000001_emergency_switches_mfa_csam',      exists (select 1 from pg_proc where proname = 'mycen_flag_on')),
  ('20261125000001_alerts_links_events_scale',        to_regclass('public.mycen_cron_keys') is not null),
  ('20261126000001_talent_reservations',              to_regclass('public.talent_reservations') is not null),
  ('20261127000001_identity_portfolio_modules',       exists (select 1 from pg_constraint where conname = 'profile_modules_type_check' and pg_get_constraintdef(oid) like '%measurements%')),
  ('20261128000001_cards_flyers_to_events',           exists (select 1 from pg_proc where proname = 'mycen_cards_flyers_to_events')),
  ('20261129000001_security_audit_fixes_1',           exists (select 1 from pg_proc where proname = 'admin_log_evidence_quarantine')),
  ('20261130000001_security_audit_fixes_2',           exists (select 1 from pg_proc where proname = 'mycen_prune_versions')),
  ('20261201000001_security_audit_fixes_3',           to_regclass('public.mycen_link_scans') is not null),
  ('20261202000001_security_audit_fixes_4',           exists (select 1 from pg_proc where proname = 'mycen_restaurant_org_locked')),
  -- 20261220000001 rehízo life_claim_due_reminders (el "limit 300" pasó a life_claim_reminders_core): se mira el tope
  -- de 10 dispositivos de life_push_subscribe, que sólo cambia esta migración.
  ('20261203000001_scale_reminders',                  exists (select 1 from pg_proc where proname = 'life_push_subscribe' and prosrc like '%limit 10%')),
  ('20261204000001_storage_quota',                    exists (select 1 from pg_proc where proname = 'mycen_storage_usage')),
  ('20261205000001_account_rate_limits',              exists (select 1 from pg_proc where proname = 'mycen_account_hit')),
  ('20261206000001_sitemap_index',                    exists (select 1 from pg_proc where proname = 'public_sitemap_index')),
  ('20261207000001_admin_snapshots',                  to_regclass('public.mycen_admin_snapshots') is not null),
  ('20261208000001_admin_search_index',               to_regclass('mycen_private.account_emails') is not null),
  ('20261209000001_web_push_status',                 to_regclass('public.life_push_runs') is not null),
  ('20261210000001_reapply_account_limits',          exists (select 1 from pg_proc where proname = 'mycen_account_rate_limit_for' and prosrc like '%admin_refresh_snapshot%')
                                                      and exists (select 1 from pg_proc where proname = 'mycen_account_hit')
                                                      and not exists (select 1 from pg_proc p where p.proname = 'verify_staff_pin'
                                                                      and has_function_privilege('authenticated', p.oid, 'execute'))),
  ('20261211000001_selfcheck_pre_request',           exists (select 1 from pg_proc where proname = 'admin_security_selfcheck' and prosrc like '%mycen_pre_request%')),
  ('20261212000001_status_more_checks',              to_regclass('public.mycen_cron_runs') is not null
                                                      and exists (select 1 from pg_proc where proname = 'admin_system_status' and prosrc like '%slow_panel%')),
  ('20261213000001_support_inbox',                   to_regclass('public.support_tickets') is not null
                                                      and exists (select 1 from pg_proc where proname = 'cron_alert_digest' and prosrc like '%support_new%')),
  ('20261214000001_support_account_actions',         to_regclass('public.mycen_erasure_log') is not null
                                                      and exists (select 1 from pg_proc where proname = 'admin_account_detail' and prosrc like '%account_viewed%')),
  ('20261215000001_support_order',                   to_regclass('public.support_account_notes') is not null
                                                      and to_regprocedure('public.admin_list_reports(text, timestamptz, integer)') is not null),
  ('20261216000001_suspension_rules',                exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'suspension_rule')
                                                      and exists (select 1 from pg_proc where proname = 'admin_suspension_notice')),
  ('20261217000001_notice_legal_export_rename',      to_regclass('public.legal_requests') is not null
                                                      and to_regprocedure('public.admin_rename_username(uuid, text, boolean)') is not null),
  ('20261218000001_support_chat',                    to_regclass('public.support_signals') is not null
                                                      and to_regprocedure('public.support_chat_send(text, jsonb)') is not null),
  ('20261219000001_identity_faq_countdown',          exists (select 1 from pg_constraint where conname = 'profile_modules_type_check'
                                                      and pg_get_constraintdef(oid) like '%countdown%')),
  ('20261220000001_life_reminders_insist',           to_regprocedure('public.life_claim_reminders_core(timestamptz, uuid, text)') is not null
                                                      and to_regprocedure('public.life_reminder_snooze(text, uuid, uuid, integer)') is not null),
  ('20261221000001_life_reminders_tz_fast',          to_regprocedure('public.life_valid_tz(text)') is not null)
)
select migracion, case when aplicada then 'OK' else 'FALTA' end as estado
from checks
order by aplicada, migracion;

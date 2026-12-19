#!/usr/bin/env bash
# Pruebas de base de datos de Identity: aplica las migraciones sobre un Postgres limpio y corre tests/db/*.test.sql.
# Usa las variables estándar de Postgres (PGHOST, PGPORT, PGUSER, PGPASSWORD). Ej.:
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres npm run test:db
set -euo pipefail
# Las sesiones de prueba llevan el segundo paso hecho (aal2), como el equipo en el panel: mycen_is_admin() lo exige
# desde 20261124000001. emergency_mfa_csam.test.sql prueba también sin él.
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning -c request.jwt.claims={\"aal\":\"aal2\"}"
cd "$(dirname "$0")/../.."
DB="mycen_test_$$"
psql -d postgres -qAtX -c "create database $DB" >/dev/null
trap 'psql -d postgres -qAtX -c "drop database if exists $DB" >/dev/null' EXIT
PSQL=(psql -d "$DB" -q -v ON_ERROR_STOP=1 -X)

"${PSQL[@]}" -f tests/db/supabase_stubs.sql
for m in \
  20261001000001_mycen_profiles_foundation \
  20261002000001_profile_cards_tags_life_tasks \
  20261004000001_user_settings \
  20261007000001_identity_spaces_expand \
  20261008000001_identity_versioned_publishing \
  20261009000001_identity_projects \
  20261010000001_identity_links_connect \
  20261011000001_identity_moderation \
  20261012000001_identity_spaces \
  20261013000001_launch_sitemap \
  20261014000001_launch_errors \
  20261015000001_v1_profile_look \
  20261016000001_v1_media_module \
  20261017000001_v1_profile_messages \
  20261018000001_v1_referrals \
  20261019000001_v1_task_recurrence \
  20261020000001_v1_habits \
  20261021000001_v1_daily_review \
  20261022000001_v1_product_events \
  20261023000001_security_hardening \
  20261023000002_access_requests_admin \
  20261024000001_v1_more_accents \
  20261025000001_v1_verification \
  20261026000001_life_goal_owner \
  20261027000001_life_recurring_transactions \
  20261028000001_life_calendar_feed \
  20261029000001_life_custom_categories \
  20261029000002_life_installments \
  20261029000003_life_shared_expenses \
  20261030000001_life_budgets \
  20261030000002_life_reflection \
  20261030000003_life_why \
  20261030000004_life_journal \
  20261031000001_bio_module_types \
  20261031000002_profile_collab_messages \
  20261031000003_profile_subscribers \
  20261101000001_profile_click_analytics \
  20261102000001_audit2_db \
  20261103000002_life_task_next_once \
  20261104000001_site_flags \
  20261105000001_admin_console \
  20261106000001_message_block_report \
  20261107000001_testimonials_rls \
  20261107000002_business_owner_policies_authenticated \
  20261108000001_restaurants_public_columns \
  20261109000001_life_web_push \
  20261110000001_reserved_usernames_expand \
  20261111000001_life_os_metrics \
  20261112000001_life_onboarding \
  20261113000001_signup_sources \
  20261114000001_advisor_hardening \
  20261115000001_admin_system_status \
  20261116000001_admin_growth \
  20261117000001_launch_hardening \
  20261118000001_status_app_queries \
  20261119000001_identity_modules_v2 \
  20261120000001_business_quotes_lockdown \
  20261121000001_retention_hardening \
  20261122000001_identity_events_module \
  20261123000001_web_launch_hardening \
  20261124000001_emergency_switches_mfa_csam \
  20261125000001_alerts_links_events_scale \
  20261126000001_talent_reservations \
  20261127000001_identity_portfolio_modules \
  20261128000001_cards_flyers_to_events \
  20261129000001_security_audit_fixes_1 \
  20261130000001_security_audit_fixes_2 \
  20261201000001_security_audit_fixes_3 \
  20261202000001_security_audit_fixes_4 \
  20261203000001_scale_reminders \
  20261204000001_storage_quota \
  20261205000001_account_rate_limits \
  20261206000001_sitemap_index \
  20261207000001_admin_snapshots \
  20261208000001_admin_search_index \
  20261209000001_web_push_status \
  20261210000001_reapply_account_limits \
  20261211000001_selfcheck_pre_request \
  20261212000001_status_more_checks \
  20261213000001_support_inbox \
  20261214000001_support_account_actions \
  20261215000001_support_order \
  20261216000001_suspension_rules \
  20261217000001_notice_legal_export_rename \
  20261218000001_support_chat \
  20261219000001_identity_faq_countdown \
  20261220000001_life_reminders_insist \
  20261221000001_life_reminders_tz_fast; do
  "${PSQL[@]}" -f "supabase/migrations/$m.sql" >/dev/null
done

fail=0
for t in tests/db/*.test.sql; do
  if "${PSQL[@]}" -f "$t" >/dev/null 2>/tmp/db-test-err; then
    echo "✓ $(basename "$t")"
  else
    echo "✗ $(basename "$t")"; cat /tmp/db-test-err; fail=1
  fi
done
exit $fail

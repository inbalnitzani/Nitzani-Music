// Keeps price_table in step with ACUM's published sync tariff (feature and
// documentary). Runs daily from pg_cron; admins can also run it from Monitoring.
//   {}                 sync now (skipped if a run happened in the last 10 minutes)
//   { force: true }    admins only: apply even a change that looked suspicious
// Every run is written to price_sync_log. Our own fee is added in the
// calculator code, so this only ever stores ACUM's base prices.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';

import { ACUM_URL, parseAcum, diff, type Change, type DbRow } from './parse.ts';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({}));

  // Is the caller a signed-in admin? (Only they may force a held change.)
  let isAdmin = false;
  const auth = req.headers.get('Authorization');
  if (auth) {
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (user) {
      const { data: profile } = await asUser.from('profiles').select('role').eq('id', user.id).single();
      isAdmin = profile?.role === 'admin';
    }
  }
  const force = body.force === true && isAdmin;
  const trigger = isAdmin ? 'admin' : 'schedule';

  // Anyone can reach this URL, so callers who are not admins get at most one run per 10 minutes
  if (!isAdmin) {
    const { data: last } = await admin.from('price_sync_log').select('ran_at')
      .order('ran_at', { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.ran_at).getTime() < 10 * 60_000) {
      return json({ status: 'skipped', message: 'Ran less than 10 minutes ago' });
    }
  }

  const log = async (status: string, changes: Change[], message: string | null) => {
    await admin.from('price_sync_log').insert({ status, trigger, changes, message });
    return json({ status, changes, message });
  };

  try {
    const res = await fetch(ACUM_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (price sync)' } });
    if (!res.ok) throw new Error(`ACUM's page answered ${res.status}`);
    const { rows: fresh, warnings, skipped } = parseAcum(await res.text());

    const { data: current, error } = await admin.from('price_table').select('*');
    if (error) throw new Error(error.message);
    const { changes, updates, removed, suspicious } = diff(current as DbRow[], fresh, skipped);
    const notes = warnings.length ? warnings.join('\n') : null;

    if (!changes.length) return await log('unchanged', [], notes);
    if (suspicious.length && !force) {
      return await log('held', changes,
        ['Not applied: these changes are unusually large. Check them on ACUM\'s page, then apply from Monitoring.', ...suspicious, ...warnings].join('\n'));
    }

    const now = new Date().toISOString();
    for (const u of updates) {
      const { error } = await admin.from('price_table').update({ ...u.row, updated_at: now }).eq('id', u.id);
      if (error) throw new Error(error.message);
    }
    const added = changes.filter(c => c.kind === 'added').map(c => ({ ...c.row, updated_at: now }));
    if (added.length) {
      const { error } = await admin.from('price_table').insert(added);
      if (error) throw new Error(error.message);
    }
    if (removed.length) {
      const { error } = await admin.from('price_table').delete().in('id', removed.map(r => r.id));
      if (error) throw new Error(error.message);
    }
    return await log('updated', changes, notes);
  } catch (e) {
    return await log('error', [], e instanceof Error ? e.message : String(e));
  }
});

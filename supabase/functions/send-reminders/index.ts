// Star Desk: sends phone alerts for reminders that are due.
// Runs every minute from a Supabase Cron job. Needs these secrets (Edge Functions > Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (for example mailto:you@example.com)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!
);

Deno.serve(async () => {
  const { data: due, error } = await supabase.rpc('due_reminders');
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let sent = 0;
  for (const r of due ?? []) {
    const { data: subs } = await supabase.from('push_subscriptions').select('endpoint, subscription').eq('user_id', r.user_id);
    const payload = JSON.stringify({ id: r.id, title: r.title || 'Reminder', body: (r.notes || '').split('\n')[0] || 'Star Desk reminder' });
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification(s.subscription, payload, { TTL: 3600, urgency: 'high' });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      }
    }
    await supabase.from('reminder_log').insert({ record_id: r.id, remind_at: r.remind_at });
  }
  return new Response(JSON.stringify({ due: due?.length ?? 0, sent }), { headers: { 'Content-Type': 'application/json' } });
});

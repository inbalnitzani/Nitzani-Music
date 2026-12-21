import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient.ts';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '../types/profiles.ts';

export function useProfile(user: User | null) {
  const [profile, setProfile] = useState<Profile | null>(null);
  // Which user the profile above belongs to. Loading is worked out from it during render,
  // so there is never a render where the user is known but their role isn't yet
  // (that made admin pages redirect away on a fresh load).
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setLoadedFor(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, updated_at, username, full_name, role')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setProfile(data);
        setLoadedFor(user.id);
      });
    return () => { cancelled = true; };
  }, [user]);

  const loading = Boolean(user) && loadedFor !== user!.id;
  const current = user && loadedFor === user.id ? profile : null;
  return { profile: current, loading, role: current?.role || null };
}

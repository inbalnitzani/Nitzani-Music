import { useEffect, useState, useRef } from 'react';
import { supabase } from '../supabaseClient.ts';
import type { User } from '@supabase/supabase-js';

// Visitors don't log in: each browser gets an anonymous Supabase session, so its
// searches and calculations can be grouped in the monitor. Admins log in with email.
// Several components use this hook at once, so share one sign-in between them.
let visitorSignIn: Promise<void> | null = null;

function ensureVisitorSession(): Promise<void> {
    if (!visitorSignIn) {
        visitorSignIn = supabase.auth
            .signInAnonymously()
            .then(({ error }) => {
                if (error) console.error('Could not start a visitor session:', error.message);
            })
            .finally(() => {
                visitorSignIn = null;
            });
    }
    return visitorSignIn;
}

export function useAuth() {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const userRef = useRef<User | null>(null);

    useEffect(() => {
        const applyUser = (newUser: User | null) => {
            // Only update if user actually changed
            if (userRef.current?.id !== newUser?.id) {
                userRef.current = newUser;
                setUser(newUser);
            }
        };

        const getSession = async () => {
            let { data } = await supabase.auth.getSession();
            // A visitor saved in this browser may since have been removed on the server:
            // drop that session (locally) and start a fresh one.
            if (data.session?.user.is_anonymous) {
                const { error } = await supabase.auth.getUser();
                if (error) {
                    await supabase.auth.signOut({ scope: 'local' });
                    ({ data } = await supabase.auth.getSession());
                }
            }
            if (!data.session) {
                await ensureVisitorSession();
                const { data: after } = await supabase.auth.getSession();
                applyUser(after.session?.user ?? null);
            } else {
                applyUser(data.session.user);
            }
            setLoading(false);
        };
        getSession();

        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
            applyUser(session?.user ?? null);
            // After an admin signs out, carry on as a visitor
            if (event === 'SIGNED_OUT') ensureVisitorSession();
        });

        return () => {
            listener.subscription.unsubscribe();
        };
    }, []);

    // A visitor is anyone without a real (email) account
    const isVisitor = !user || Boolean(user.is_anonymous);
    return { user, loading, isVisitor };
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { psbService, type AuthResponse } from '../services/psbService';
import type { ParentProfile, RegistrationStatus, UserProfile, UserRole } from '../types/psb';
import { evaluateParentLoginAccess } from '../utils/psbLogic';

interface AuthContextValue {
  user: UserProfile | null;
  parentProfile: ParentProfile | null;
  token: string | null;
  isLoading: boolean;
  setSession: (auth: AuthResponse) => void;
  setParentProfile: (profile: ParentProfile | null) => void;
  login: (
    identifier: string,
    password: string,
    rememberMe: boolean,
    expectedRole?: UserRole
  ) => Promise<AuthResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Keep Bearer token strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [parentProfile, setParentProfile] = useState<ParentProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(supabase));

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let active = true;
    const syncSupabaseSession = async () => {
      try {
        const { data } = await supabase!.auth.getSession();
        if (!active) return;
        const session = data.session;
        if (session?.user) {
          const [{ data: profile }, { data: pp }] = await Promise.all([
            supabase!.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
            supabase!.from('parent_profiles').select('*').eq('user_id', session.user.id).maybeSingle(),
          ]);
          if (active && profile) {
            const typedProfile = profile as UserProfile;
            if (typedProfile.role === 'parent') {
              const { data: parentRegs } = await supabase!
                .from('registrations')
                .select('id, registration_status')
                .eq('parent_user_id', session.user.id);
              const regIds = (parentRegs || []).map((r) => String(r.id));
              const payMap = new Map<string, { payment_status: string }>();
              if (regIds.length > 0) {
                const { data: payRows } = await supabase!
                  .from('payments')
                  .select('registration_id, payment_status')
                  .in('registration_id', regIds);
                for (const p of payRows || []) {
                  payMap.set(String(p.registration_id), {
                    payment_status: String(p.payment_status),
                  });
                }
              }
              const normalizedRegs = (parentRegs || []).map((row) => ({
                registration_status: row.registration_status as RegistrationStatus,
                payment: payMap.get(String(row.id)) || null,
              }));
              const access = evaluateParentLoginAccess(normalizedRegs, Boolean(typedProfile.is_active));
              if (!access.allowed) {
                await supabase!.auth.signOut();
                return;
              }
            }
            setToken(session.access_token);
            setUser(typedProfile);
            setParentProfile((pp as ParentProfile) || null);
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    syncSupabaseSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setToken(null);
        setUser(null);
        setParentProfile(null);
      } else {
        setToken(session.access_token);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const setSession = useCallback((auth: AuthResponse) => {
    setToken(auth.token);
    setUser(auth.user);
    setParentProfile(auth.parentProfile);
  }, []);

  const login = useCallback(
    async (
      identifier: string,
      password: string,
      rememberMe: boolean,
      expectedRole?: UserRole
    ) => {
      const res = await psbService.login(identifier, password, rememberMe, expectedRole);
      setSession(res);
      return res;
    },
    [setSession]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setToken(null);
    setUser(null);
    setParentProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        parentProfile,
        token,
        isLoading,
        setSession,
        setParentProfile,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

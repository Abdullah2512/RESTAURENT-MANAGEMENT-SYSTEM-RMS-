import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Company = Database["public"]["Tables"]["companies"]["Row"];
export type Branch = Database["public"]["Tables"]["branches"]["Row"];

export const ROLE_LABELS: Record<AppRole, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  MANAGER: "Branch Manager",
  CASHIER: "Cashier",
  WAITER: "Waiter",
  CHEF: "Kitchen Staff",
  INVENTORY_MANAGER: "Inventory Manager",
  PURCHASE_OFFICER: "Purchase Officer",
  ACCOUNTANT: "Accountant",
  HR_MANAGER: "HR Manager",
  DELIVERY_RIDER: "Delivery Rider",
  AUDITOR: "Auditor",
};

interface AuthState {
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  company: Company | null;
  branches: Branch[];
  roles: AppRole[];
  permissions: Set<string>;
  hasRole: (...roles: AppRole[]) => boolean;
  can: (permission: string) => boolean;
  isAdmin: boolean;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const EMPTY_PERMISSIONS = new Set<string>();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [permissions, setPermissions] = useState<Set<string>>(EMPTY_PERMISSIONS);

  const loadContext = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setProfile(null);
      setCompany(null);
      setBranches([]);
      setRoles([]);
      setPermissions(EMPTY_PERMISSIONS);
      return;
    }

    const [profileResult, rolesResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", activeSession.user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", activeSession.user.id),
    ]);

    const nextProfile = profileResult.data ?? null;
    setProfile(nextProfile);

    const nextRoles = (rolesResult.data ?? []).map((row) => row.role as AppRole);
    setRoles(nextRoles);

    if (nextRoles.length > 0) {
      const { data: grants } = await supabase
        .from("role_permissions")
        .select("permission_code")
        .in("role", nextRoles);
      setPermissions(new Set((grants ?? []).map((row) => row.permission_code)));
    } else {
      setPermissions(EMPTY_PERMISSIONS);
    }

    if (nextProfile?.company_id) {
      const [companyResult, branchesResult] = await Promise.all([
        supabase.from("companies").select("*").eq("id", nextProfile.company_id).maybeSingle(),
        supabase
          .from("branches")
          .select("*")
          .eq("company_id", nextProfile.company_id)
          .order("created_at", { ascending: true }),
      ]);
      setCompany(companyResult.data ?? null);
      setBranches(branchesResult.data ?? []);
    } else {
      setCompany(null);
      setBranches([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (cancelled) return;
      setSession(nextSession);
      void loadContext(nextSession).finally(() => {
        if (!cancelled) setLoading(false);
      });
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      void loadContext(data.session).finally(() => {
        if (!cancelled) setLoading(false);
      });
    });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [loadContext]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await loadContext(data.session);
  }, [loadContext]);

  const value = useMemo<AuthState>(() => {
    const roleSet = new Set(roles);
    return {
      loading,
      session,
      user: session?.user ?? null,
      profile,
      company,
      branches,
      roles,
      permissions,
      hasRole: (...wanted: AppRole[]) => wanted.some((role) => roleSet.has(role)),
      can: (permission: string) => permissions.has(permission),
      isAdmin: roleSet.has("OWNER") || roleSet.has("ADMIN"),
      refresh,
    };
  }, [loading, session, profile, company, branches, roles, permissions, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}

import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { LogOut, PanelsTopLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_LABELS, useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function initials(name: string | null | undefined, email: string | null | undefined) {
  const source = name?.trim() || email?.split("@")[0] || "U";
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function AuthenticatedLayout() {
  const { profile, roles, loading, user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-3 backdrop-blur-xl sm:px-5">
            <SidebarTrigger aria-label="Toggle navigation">
              <PanelsTopLeft className="size-4" />
            </SidebarTrigger>

            <div className="min-w-0 flex-1">
              {loading ? (
                <Skeleton className="h-4 w-40" />
              ) : (
                <p className="truncate text-sm font-medium">
                  {profile?.full_name || user?.email}
                </p>
              )}
            </div>

            <div className="hidden items-center gap-1.5 sm:flex">
              {roles.length > 0 ? (
                roles.map((role) => (
                  <Badge key={role} variant="secondary" className="font-medium">
                    {ROLE_LABELS[role]}
                  </Badge>
                ))
              ) : loading ? null : (
                <Badge variant="outline" className="text-muted-foreground">
                  No role assigned
                </Badge>
              )}
            </div>

            <ThemeToggle />

            <Avatar className="size-8">
              <AvatarFallback className="bg-gradient-brand text-xs font-semibold text-primary-foreground">
                {initials(profile?.full_name, user?.email)}
              </AvatarFallback>
            </Avatar>

            <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out">
              <LogOut className="size-4" />
            </Button>
          </header>

          <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

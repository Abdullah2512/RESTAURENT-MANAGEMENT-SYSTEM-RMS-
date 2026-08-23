import { Link, useRouterState } from "@tanstack/react-router";
import { ChefHat } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { NAV_GROUPS, navItemPath } from "@/lib/navigation";
import { useAuth } from "@/lib/auth-context";

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const currentPath = useRouterState({ select: (router) => router.location.pathname });
  const { can, company } = useAuth();

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => can(item.permission)),
  })).filter((group) => group.items.length > 0);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2.5 px-1 py-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-brand shadow-soft">
            <ChefHat className="size-5 text-primary-foreground" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate font-display text-sm font-bold leading-tight">
                Synexus RMS
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {company?.name ?? "Restaurant"}
              </span>
            </span>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const path = navItemPath(item);
                  const active = currentPath === path;
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <Link to={path} className="flex items-center gap-2.5">
                          <item.icon className="size-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.title}</span>}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        {groups.length === 0 && !collapsed && (
          <p className="px-4 py-6 text-xs leading-relaxed text-muted-foreground">
            No modules are available yet. An Owner or Administrator needs to assign you a role.
          </p>
        )}
      </SidebarContent>
    </Sidebar>
  );
}

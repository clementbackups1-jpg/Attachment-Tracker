import { Link, useLocation } from "wouter";
import { useAuth } from "@/lib/auth-context";
import { LogOut, LayoutDashboard, Users, Store, Settings, FileText, ClipboardList, Activity } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, role, logout } = useAuth();
  const [location] = useLocation();

  const navItems = [
    ...(role === "superadmin" || role === "admin"
      ? [
          { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
          { href: "/admin/users", label: "Users", icon: Users },
          { href: "/admin/vendors", label: "Vendors", icon: Store },
          { href: "/admin/stage-master", label: "Stages", icon: Settings },
          { href: "/admin/logs", label: "Logs", icon: Activity },
          { href: "/bills", label: "All Bills", icon: FileText },
        ]
      : []),
    ...(role === "alampatti"
      ? [
          { href: "/alampatti", label: "My Bills", icon: FileText },
          { href: "/alampatti/bills/new", label: "New Bill", icon: ClipboardList },
        ]
      : []),
    ...(role === "tmills"
      ? [
          { href: "/tmills", label: "Pending Bills", icon: ClipboardList },
          { href: "/bills", label: "All Bills", icon: FileText },
        ]
      : []),
    ...(role === "chairman"
      ? [
          { href: "/chairman", label: "Dashboard", icon: LayoutDashboard },
          { href: "/bills", label: "All Bills", icon: FileText },
        ]
      : []),
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-muted/30">
      <aside className="w-full md:w-64 bg-sidebar border-r border-sidebar-border flex flex-col">
        <div className="p-4 border-b border-sidebar-border">
          <h1 className="text-xl font-bold text-sidebar-primary">TMills</h1>
          <p className="text-xs text-sidebar-foreground/70">{user?.name} ({role})</p>
        </div>
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = location === item.href;
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium' : 'text-sidebar-foreground hover:bg-sidebar-accent/50'}`}>
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-sidebar-border">
          <Button variant="ghost" className="w-full justify-start gap-2 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => logout()}>
            <LogOut className="w-4 h-4" />
            Sign out
          </Button>
        </div>
      </aside>
      <main className="flex-1 p-6 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}

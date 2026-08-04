import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  Package,
  Receipt,
  MessagesSquare,
  Megaphone,
  LifeBuoy,
  Settings,
  MousePointerClick,
  Menu,
  LogOut,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lockSite } from "@/lib/gate.functions";
import { ThemeToggle } from "@/components/theme-toggle";

function LockButton() {
  const router = useRouter();
  const lock = useServerFn(lockSite);
  return (
    <button
      type="button"
      aria-label="Lock console"
      onClick={async () => {
        await lock({});
        await router.invalidate();
        await router.navigate({ to: "/unlock" });
      }}
      className="grid size-10 shrink-0 place-items-center rounded-lg border border-sidebar-border text-sidebar-foreground/80 hover:text-sidebar-foreground"
    >
      <LogOut className="size-4" />
    </button>
  );
}

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/users", label: "Users", icon: Users },
  { to: "/products", label: "Products", icon: Package },
  { to: "/orders", label: "Orders", icon: Receipt },
  { to: "/chats", label: "Chats", icon: MessagesSquare },
  { to: "/broadcast", label: "Broadcast", icon: Megaphone },
  { to: "/support", label: "Support", icon: LifeBuoy },
  { to: "/buttons", label: "Buttons", icon: MousePointerClick },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

const BOTTOM = NAV.filter((item) =>
  ["/", "/products", "/support", "/broadcast", "/settings"].includes(item.to),
);

function Brand() {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary font-display text-sm font-bold text-primary-foreground">
        TS
      </span>
      <div className="min-w-0 leading-tight">
        <p className="truncate font-display text-sm font-semibold">Store Console</p>
        <p className="truncate text-xs text-muted-foreground">@Digital_ShopPro_bot</p>
      </div>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-col gap-1 px-3 pb-4">
      {NAV.map((item) => {
        const active = pathname === item.to;
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm whitespace-nowrap transition-colors lg:py-2 ${
              active
                ? "bg-sidebar-accent text-sidebar-primary"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
            }`}
          >
            <Icon className="size-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen lg:flex">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-sidebar-border bg-sidebar/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-sidebar/80 lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            aria-label="Open menu"
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-sidebar-border text-sidebar-foreground"
          >
            <Menu className="size-5" />
          </SheetTrigger>
          <SheetContent side="left" className="w-[17rem] bg-sidebar p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <div className="px-5 py-5">
              <Brand />
            </div>
            <NavList onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
        <Brand />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <LockButton />
        </div>
      </header>

      {/* Desktop sidebar */}
      <aside className="hidden border-sidebar-border bg-sidebar lg:block lg:min-h-screen lg:w-60 lg:shrink-0 lg:border-r">
        <div className="flex items-center gap-2 px-5 py-5">
          <Brand />
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <LockButton />
          </div>
        </div>
        <NavList />
      </aside>

      <main className="flex-1 px-4 pt-5 pb-24 lg:px-8 lg:py-8 lg:pb-8">
        <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 lg:mb-6 lg:flex lg:flex-wrap lg:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold sm:text-2xl lg:text-3xl">{title}</h1>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="shrink-0">{actions}</div> : null}
        </header>
        {children}
      </main>

      {/* Mobile bottom bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-sidebar-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {BOTTOM.map((item) => {
          const active = pathname === item.to;
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`min-w-0 flex flex-col items-center gap-1 px-0.5 py-2.5 text-[10px] transition-colors ${
                active ? "text-sidebar-primary" : "text-sidebar-foreground/65"
              }`}
            >
              <Icon className="size-5" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

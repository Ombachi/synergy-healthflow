import { Link } from "@tanstack/react-router";
import { ChevronsUpDown, LogOut, type LucideIcon } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRoleLabel } from "@/lib/message-display";

export interface AccountLink { title: string; url: string; icon: LucideIcon }

/** Account button at the foot of the sidebar: who is signed in, their personal HR pages and sign out. */
export function AccountMenu({ email, roles, links, activeUrl, onSignOut }: {
  email: string;
  roles: string[];
  links: AccountLink[];
  activeUrl: string | null;
  onSignOut: () => void;
}) {
  const initial = (email[0] ?? "?").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Account menu" className="flex w-full items-center gap-2 rounded-md p-2 text-left text-sm hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initial}</span>
          <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-xs font-medium">{email}</span>
            <span className="block truncate text-[11px] text-muted-foreground">{roles.length === 0 ? "No role" : roles.map(formatRoleLabel).join(", ")}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email}</DropdownMenuLabel>
        {links.length > 0 && <DropdownMenuSeparator />}
        {links.map((link) => (
          <DropdownMenuItem key={link.url} asChild className={activeUrl === link.url ? "bg-accent" : ""}>
            <Link to={link.url as string}><link.icon className="h-4 w-4" /> {link.title}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSignOut}><LogOut className="h-4 w-4" /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

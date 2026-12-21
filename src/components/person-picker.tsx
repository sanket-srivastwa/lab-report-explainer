import { Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setActivePerson, useActiveScope } from "@/lib/active-person";
import { RELATIONSHIP_LABEL, type PersonId } from "@/lib/family";
import { familyQuery } from "@/lib/family-client";

/** "Showing reports for": switches every screen between the account holder and family members. */
export function PersonPicker({ userId, myName }: { userId: string; myName: string }) {
  const router = useRouter();
  const { personId } = useActiveScope();
  const { data: family = [] } = useQuery(familyQuery(userId));
  const current = personId ? family.find(m => m.id === personId) : null;
  const label = current ? current.name : "Me";
  const choose = (id: PersonId) => {
    if (id === personId) return;
    setActivePerson(id);
    void router.invalidate();
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-10 max-w-48 gap-2 rounded-full px-3" aria-label={`Showing reports for ${label}. Change person`}>
          <UsersRound className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
          <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Showing reports for</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => choose(null)} className="justify-between text-base">
          <span className="truncate">Me{myName ? ` (${myName})` : ""}</span>{!personId && <Check className="size-4" aria-label="Selected" />}
        </DropdownMenuItem>
        {family.map(m => (
          <DropdownMenuItem key={m.id} onSelect={() => choose(m.id)} className="justify-between text-base">
            <span className="min-w-0 truncate">{m.name} <span className="text-muted-foreground">· {RELATIONSHIP_LABEL[m.relationship]}</span></span>
            {personId === m.id && <Check className="size-4 shrink-0" aria-label="Selected" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="text-base"><Link to="/family">Manage family</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The chosen family member's name (looked up only when a family member is chosen). */
function useMemberName(userId: string, personId: string): string {
  const { data: family = [] } = useQuery(familyQuery(userId));
  return family.find(m => m.id === personId)?.name ?? "Family member";
}

function MemberNote({ userId, personId }: { userId: string; personId: string }) {
  const name = useMemberName(userId, personId);
  return <p className="mt-1 flex items-center gap-2 text-base font-medium text-primary"><UsersRound className="size-4" aria-hidden />Showing {name}'s reports</p>;
}

/** A small line under page titles: whose reports are shown (only when a family member is chosen). */
export function PersonNote() {
  const { userId, personId } = useActiveScope();
  if (!userId || !personId) return null;
  return <MemberNote userId={userId} personId={personId} />;
}

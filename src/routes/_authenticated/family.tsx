import { useState } from "react";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Pencil, Trash2, UserPlus, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { HealthProfileForm } from "@/components/about-you-form";
import { activeScope, setActivePerson } from "@/lib/active-person";
import {
  canAddMember, FAMILY_LIMIT_MESSAGE, familyMemberInputSchema, MAX_PEOPLE, RELATIONSHIP_LABEL, RELATIONSHIPS,
  type FamilyMember, type FamilyMemberInput,
} from "@/lib/family";
import { addFamilyMember, familyQuery, removeFamilyMember, updateFamilyMember } from "@/lib/family-client";
import { displayName } from "@/lib/profile";
import { ageYears } from "@/lib/patient-profile";

export const Route = createFileRoute("/_authenticated/family")({
  head: () => ({ meta: [{ title: "Family · AI Lab Report Explainer" }, { name: "description", content: "Keep reports for up to six people in your family, each with their own trends and insights." }] }),
  component: FamilyPage,
});

type View = { kind: "list" } | { kind: "add" } | { kind: "edit"; id: string };

function FamilyPage() {
  const { user } = Route.useRouteContext();
  const { data: family = [], isLoading } = useQuery(familyQuery(user.id));
  const [view, setView] = useState<View>({ kind: "list" });
  const editing = view.kind === "edit" ? family.find(m => m.id === view.id) : undefined;

  if (view.kind === "add") return <MemberDetails userId={user.id} count={family.length} onDone={id => setView(id ? { kind: "edit", id } : { kind: "list" })} />;
  if (view.kind === "edit" && editing) return <MemberDetails userId={user.id} count={family.length} member={editing} onDone={() => setView({ kind: "list" })} />;

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-2">
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight"><UsersRound className="size-7 text-primary" aria-hidden />Family</h1>
        <p className="text-lg text-muted-foreground">Keep reports for up to {MAX_PEOPLE} people, including you. Each person has their own reports, trends, insights and symptom checks, and nothing is mixed between them.</p>
      </div>
      <ul className="space-y-3">
        <li className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
          <div className="min-w-0"><p className="truncate text-lg font-medium">Me{displayName(user.user_metadata) ? ` (${displayName(user.user_metadata)})` : ""}</p><p className="text-muted-foreground">Account holder</p></div>
          <Button asChild variant="outline"><Link to="/profile">Edit my profile</Link></Button>
        </li>
        {isLoading && <li className="flex items-center gap-2 p-4 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading your family…</li>}
        {family.map(m => <MemberRow key={m.id} member={m} onEdit={() => setView({ kind: "edit", id: m.id })} />)}
      </ul>
      {canAddMember(family.length)
        ? <Button size="lg" onClick={() => setView({ kind: "add" })}><UserPlus className="size-5" aria-hidden />Add a family member</Button>
        : <p className="rounded-xl bg-muted p-4 text-base">{FAMILY_LIMIT_MESSAGE}</p>}
      <p className="text-sm text-muted-foreground">Only add someone if you look after their health or they have agreed. A parent or guardian manages a child's reports.</p>
    </div>
  );
}

function MemberRow({ member, onEdit }: { member: FamilyMember; onEdit: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const age = member.profile ? ageYears(member.profile.dob) : null;
  const remove = useMutation({
    mutationFn: () => removeFamilyMember(member.id),
    onSuccess: async () => {
      setOpen(false);
      if (activeScope().personId === member.id) setActivePerson(null);
      await qc.invalidateQueries({ queryKey: ["family"] });
      await qc.invalidateQueries();
      await router.invalidate();
    },
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="min-w-0">
        <p className="truncate text-lg font-medium">{member.name}</p>
        <p className="text-muted-foreground">{RELATIONSHIP_LABEL[member.relationship]}{age != null ? ` · ${age} years` : ""}{!member.profile && " · health details not added yet"}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => { setActivePerson(member.id); void router.invalidate(); void navigate({ to: "/my-reports" }); }}>View reports</Button>
        <Button variant="ghost" size="icon" aria-label={`Edit ${member.name}`} onClick={onEdit}><Pencil className="size-4" aria-hidden /></Button>
        <AlertDialog open={open} onOpenChange={o => { setOpen(o); if (!o) remove.reset(); }}>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Remove ${member.name}`} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" aria-hidden /></Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {member.name}?</AlertDialogTitle>
              <AlertDialogDescription>This deletes {member.name}'s profile and all of their reports and files, and stops any sharing with their doctors. This can't be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            {remove.error && <p role="alert" className="text-destructive">{remove.error.message}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={remove.isPending} className="bg-destructive text-white hover:bg-destructive/90" onClick={e => { e.preventDefault(); remove.mutate(); }}>
                {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  );
}

/** Name and relationship first (enough to start uploading), then the same About-you form as the account holder. */
function MemberDetails({ userId, count, member, onDone }: { userId: string; count: number; member?: FamilyMember; onDone: (createdId?: string) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [draft, setDraft] = useState<FamilyMemberInput>({ name: member?.name ?? "", relationship: member?.relationship ?? "parent" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["family"] }); await router.invalidate(); };

  async function saveBasics(e: React.FormEvent) {
    e.preventDefault();
    const parsed = familyMemberInputSchema.safeParse(draft);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the details."); return; }
    setSaving(true); setError(null); setSaved(false);
    try {
      if (member) { await updateFamilyMember(member.id, parsed.data, member.profile); setSaved(true); await refresh(); }
      else { const created = await addFamilyMember(userId, count, parsed.data, null); await refresh(); onDone(created.id); }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save."); }
    finally { setSaving(false); }
  }

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <Button variant="ghost" onClick={() => onDone()} className="-ml-3"><ArrowLeft className="size-4" aria-hidden />Back to family</Button>
      <form onSubmit={saveBasics} className="space-y-5" noValidate>
        <h1 className="text-3xl font-semibold tracking-tight">{member ? member.name : "Add a family member"}</h1>
        <label className="block space-y-2">
          <span className="text-base font-medium">Name, as printed on their reports</span>
          <Input value={draft.name} maxLength={120} autoComplete="off" onChange={e => { setDraft(d => ({ ...d, name: e.target.value })); setSaved(false); }} className="h-12 text-base" />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-base font-medium">Relationship to you</legend>
          <div className="flex flex-wrap gap-2">
            {RELATIONSHIPS.map(r => (
              <label key={r.id} className={`cursor-pointer rounded-full border px-4 py-2 text-base ${draft.relationship === r.id ? "border-primary bg-accent text-accent-foreground" : "border-border"}`}>
                <input type="radio" name="relationship" value={r.id} checked={draft.relationship === r.id} onChange={() => { setDraft(d => ({ ...d, relationship: r.id })); setSaved(false); }} className="sr-only" />{r.label}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {saved && <p role="status" className="text-primary">Saved.</p>}
        <Button type="submit" size="lg" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" aria-hidden />}{member ? "Save name and relationship" : "Add and continue"}</Button>
      </form>
      {member && (
        <section aria-labelledby="member-health" className="space-y-4 border-t border-border pt-8">
          <div>
            <h2 id="member-health" className="text-2xl font-semibold">{member.name}'s health profile</h2>
            <p className="text-muted-foreground">The same questions as your own About you, so explanations fit their age, sex and health. You can fill this in later.</p>
          </div>
          <HealthProfileForm initial={member.profile} submitLabel="Save health profile" onSave={async p => { await updateFamilyMember(member.id, { name: member.name, relationship: member.relationship }, p); await refresh(); }} />
        </section>
      )}
    </div>
  );
}

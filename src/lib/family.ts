import { z } from "zod";
import { healthProfileSchema, profilePayload, type HealthProfile } from "@/lib/patient-profile";
import type { Holder, Person } from "@/lib/same-person";

/** Six people per account: the account holder plus up to five family members. */
export const MAX_PEOPLE = 6;
export const MAX_FAMILY_MEMBERS = MAX_PEOPLE - 1;

export const RELATIONSHIPS = [
  { id: "parent", label: "Parent" },
  { id: "spouse", label: "Spouse or partner" },
  { id: "child", label: "Child" },
  { id: "sibling", label: "Brother or sister" },
  { id: "grandparent", label: "Grandparent" },
  { id: "other", label: "Other" },
] as const;
export type Relationship = (typeof RELATIONSHIPS)[number]["id"];
export const RELATIONSHIP_LABEL = Object.fromEntries(RELATIONSHIPS.map(r => [r.id, r.label])) as Record<Relationship, string>;

/** A row of family_members (added through Lovable). The account holder is never a row: member id null means "me". */
export type FamilyMemberRow = {
  id: string;
  user_id: string;
  name: string;
  relationship: string;
  health_profile: unknown;
  report_names: string[];
  created_at: string | null;
  updated_at: string | null;
};

export const familyMemberInputSchema = z.object({
  name: z.string().trim().min(1, "Enter their name.").max(120),
  relationship: z.enum(RELATIONSHIPS.map(r => r.id) as [Relationship, ...Relationship[]]),
});
export type FamilyMemberInput = z.infer<typeof familyMemberInputSchema>;

/** A family member as the app uses it; the profile is null until their About-you is filled in. */
export type FamilyMember = { id: string; name: string; relationship: Relationship; profile: HealthProfile | null; report_names: string[] };

export function toFamilyMember(row: FamilyMemberRow): FamilyMember {
  const rel = RELATIONSHIPS.some(r => r.id === row.relationship) ? row.relationship as Relationship : "other";
  const parsed = healthProfileSchema.safeParse(row.health_profile);
  return { id: row.id, name: row.name, relationship: rel, profile: parsed.success ? parsed.data : null, report_names: row.report_names ?? [] };
}

export const canAddMember = (count: number) => count < MAX_FAMILY_MEMBERS;
export const FAMILY_LIMIT_MESSAGE = `You can keep reports for up to ${MAX_PEOPLE} people: you and ${MAX_FAMILY_MEMBERS} family members.`;

/** The person the screens are showing: null is the account holder. */
export type PersonId = string | null;
export const personKey = (id: PersonId) => id ?? "me";

/** For the same-person check: everyone on the account, with what is known about them. */
export function holderOf(names: (string | null | undefined)[], profile: HealthProfile | null): Holder {
  const p = profilePayload(profile);
  return {
    names: names.filter((n): n is string => !!n && !!n.trim()),
    sex: p?.sex === "male" || p?.sex === "female" ? p.sex : null,
    age_years: p?.age_years ?? null,
  };
}

/** Everyone on the account as matchPerson() candidates; "me" is the account holder. */
export function peopleOf(me: { names: (string | null | undefined)[]; profile: HealthProfile | null }, family: FamilyMember[]): Person[] {
  return [
    { id: "me", ...holderOf(me.names, me.profile) },
    ...family.map(m => ({ id: m.id, ...holderOf([m.name, ...m.report_names], m.profile) })),
  ];
}

export const fromPersonKey = (key: string): PersonId => key === "me" ? null : key;

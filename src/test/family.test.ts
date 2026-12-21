import { describe, expect, it } from "vitest";
import { canAddMember, fromPersonKey, MAX_FAMILY_MEMBERS, MAX_PEOPLE, peopleOf, personKey, toFamilyMember, type FamilyMemberRow } from "@/lib/family";
import { matchPerson } from "@/lib/same-person";

const row = (over: Partial<FamilyMemberRow> = {}): FamilyMemberRow => ({
  id: "m1", user_id: "u1", name: "Ramesh Choudhary", relationship: "parent", health_profile: null,
  report_names: [], created_at: null, updated_at: null, ...over,
});
const profile = (sex: "male" | "female", dob: string) => ({ sex, dob, height_cm: 170, weight_kg: 70 });

describe("Family profiles: limits and rows", () => {
  it("allows six people in total: the holder and five family members", () => {
    expect(MAX_PEOPLE).toBe(6);
    expect(MAX_FAMILY_MEMBERS).toBe(5);
    expect(canAddMember(4)).toBe(true);
    expect(canAddMember(5)).toBe(false);
  });

  it("reads a member row, with no profile until About-you is filled in", () => {
    const m = toFamilyMember(row());
    expect(m).toMatchObject({ id: "m1", name: "Ramesh Choudhary", relationship: "parent", profile: null });
    expect(toFamilyMember(row({ relationship: "cousin" })).relationship).toBe("other");
    expect(toFamilyMember(row({ health_profile: profile("male", "1962-04-01") })).profile?.sex).toBe("male");
  });

  it("uses 'me' for the account holder in cache keys and matching", () => {
    expect(personKey(null)).toBe("me");
    expect(fromPersonKey("me")).toBeNull();
    expect(fromPersonKey("m1")).toBe("m1");
  });
});

describe("Family profiles: filing an upload under the right person", () => {
  const me = { names: ["Vikram Choudhary"], profile: { ...profile("male", "1991-02-01"), pregnancy: null, conditions: [], conditions_other: "", no_conditions: false, allergies: "", no_allergies: false, medicines: "", no_medicines: false, smoking: null, alcohol: null, family_history: [] } };
  const father = toFamilyMember(row({ health_profile: profile("male", "1962-04-01") }));
  const mother = toFamilyMember(row({ id: "m2", name: "Sunita Choudhary", health_profile: profile("female", "1966-08-10") }));
  const people = peopleOf(me, [father, mother]);

  it("moves the father's report to him when it was uploaded under me", () => {
    expect(matchPerson({ name: "Ramesh Choudhary", sex: "male", age_years: 64 }, people, "me")).toEqual({ kind: "other", personId: "m1" });
  });

  it("keeps the mother's report with her when she was chosen", () => {
    expect(matchPerson({ name: "Mrs Sunita Choudhary", sex: "female", age_years: 60 }, people, "m2")).toEqual({ kind: "chosen", personId: "m2" });
  });

  it("finds nobody for a stranger's report, so it is removed", () => {
    expect(matchPerson({ name: "Anjali Mehta", sex: "female", age_years: 29 }, people, "me")).toEqual({ kind: "none" });
  });
});

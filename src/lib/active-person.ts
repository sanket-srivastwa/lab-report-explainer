import { useSyncExternalStore } from "react";
import { personKey, type PersonId } from "@/lib/family";

/**
 * Which person on the account the screens show (null = the account holder). Kept outside React so
 * route loaders and query options can read it; remembered per account in localStorage.
 */
export type Scope = { userId: string | null; personId: PersonId };

let state: Scope = { userId: null, personId: null };
const listeners = new Set<() => void>();
const storageKey = (userId: string) => `active-person:${userId}`;
const emit = () => listeners.forEach(l => l());

export const activeScope = (): Scope => state;

/** Called once the signed-in user is known; restores the person they last looked at. */
export function setActiveUser(userId: string | null) {
  if (state.userId === userId) return;
  let personId: PersonId = null;
  if (userId && typeof localStorage !== "undefined") {
    const saved = localStorage.getItem(storageKey(userId));
    personId = saved && saved !== "me" ? saved : null;
  }
  state = { userId, personId };
  emit();
}

export function setActivePerson(personId: PersonId) {
  if (state.personId === personId) return;
  state = { ...state, personId };
  if (state.userId && typeof localStorage !== "undefined") localStorage.setItem(storageKey(state.userId), personKey(personId));
  emit();
}

export function useActiveScope(): Scope {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, activeScope, activeScope);
}

/** Extra server-call field for the chosen family member; nothing for the account holder. */
export const memberArg = (): { member_id?: string } => state.personId ? { member_id: state.personId } : {};

/** Supabase filter operator for one person: member_id = id, or member_id IS NULL for the holder. */
export const memberOp = (personId: PersonId) => personId ? "eq" as const : "is" as const;

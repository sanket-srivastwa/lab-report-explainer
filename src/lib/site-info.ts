/** Facts shown on the public pages (About, Contact, Privacy, Terms). Change them here only. */
export const APP_NAME = "AI Lab Report Explainer";
export const OWNER_NAME = "Sanket Srivastwa";
export const CONTACT_EMAIL = "sanket.srivastwa.work@gmail.com";
export const COUNTRY = "India";
/** Bump when the Privacy policy, Terms or Disclaimer change. */
export const LAST_UPDATED = "12 December 2026";

export const mailto = (subject: string) => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;

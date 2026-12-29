/** Optional, and set when the site is built. Real addresses do not belong in the repository. */
export const CONTACT_EMAIL: string | undefined = import.meta.env.VITE_CONTACT_EMAIL;

/** A place to write to. The site must not go live without an address, see docs/DEPLOY.md. */
export function Contact() {
  if (!CONTACT_EMAIL) return <strong>[contact address missing]</strong>;
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

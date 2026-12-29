import { Globe } from "lucide-react";
import { isSafeHttpUrl } from "@/lib/validators/content";

function isSafeSocialHref(link: SocialLinkEntry): boolean {
  if (link.kind === "email") {
    return /^mailto:[^\s\x00-\x1f\x7f@?&#,;]+@[^\s\x00-\x1f\x7f@?&#,;]+\.[^\s\x00-\x1f\x7f@?&#,;]+$/i.test(
      link.href.trim()
    );
  }
  return isSafeHttpUrl(link.href);
}

export function GmailLogo({ className = "h-4.5 w-4.5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M3 7.5V18a1.5 1.5 0 0 0 1.5 1.5H6V11.2L12 15.6l6-4.4v8.3h1.5A1.5 1.5 0 0 0 21 18V7.5l-9 6.6-9-6.6Z"
      />
      <path
        fill="#EA4335"
        d="M19.5 4.5H18l-6 4.5-6-4.5H4.5A1.5 1.5 0 0 0 3 6v1.5l9 6.6 9-6.6V6a1.5 1.5 0 0 0-1.5-1.5Z"
      />
      <path fill="#34A853" d="M18 19.5h1.5A1.5 1.5 0 0 0 21 18V7.5l-3 2.2v9.8Z" />
      <path fill="#FBBC05" d="M3 7.5V18a1.5 1.5 0 0 0 1.5 1.5H6V9.7L3 7.5Z" />
    </svg>
  );
}

export function GitHubLogo({ className = "h-4.5 w-4.5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

export function LinkedInLogo({ className = "h-4.5 w-4.5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="#0A66C2"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.5 3h-15A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 19.5 3ZM8.339 18.337H5.667v-8.59h2.672v8.59ZM7.003 8.574a1.548 1.548 0 1 1 0-3.096 1.548 1.548 0 0 1 0 3.096Zm11.335 9.763h-2.669v-4.177c0-.996-.018-2.278-1.388-2.278-1.39 0-1.601 1.086-1.601 2.207v4.248h-2.667v-8.59h2.56v1.174h.037c.355-.675 1.227-1.387 2.524-1.387 2.704 0 3.204 1.778 3.204 4.092v4.711Z" />
    </svg>
  );
}

export function InstagramLogo({ className = "h-4.5 w-4.5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#E1306C"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5.25" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.25" cy="6.75" r="0.9" fill="#E1306C" stroke="none" />
    </svg>
  );
}

export interface SocialLinkEntry {
  kind: "email" | "github" | "linkedin" | "instagram" | "website";
  href: string;
  label: string;
}

export function SocialIconLinks({
  links,
  className = "",
}: {
  links: SocialLinkEntry[];
  className?: string;
}) {
  const safeLinks = links.filter(isSafeSocialHref);
  if (safeLinks.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {safeLinks.map((link) => {
        const external = link.kind !== "email";
        return (
          <a
            key={`${link.kind}-${link.href}`}
            href={link.href}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            aria-label={link.label}
            title={link.label}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-all duration-150 hover:-translate-y-0.5 hover:bg-[var(--surface-muted)] hover:shadow-xs"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--fg)",
            }}
          >
            {link.kind === "email" && <GmailLogo className="h-4.5 w-4.5" />}
            {link.kind === "github" && <GitHubLogo className="h-4.5 w-4.5" />}
            {link.kind === "linkedin" && <LinkedInLogo className="h-4.5 w-4.5" />}
            {link.kind === "instagram" && <InstagramLogo className="h-4.5 w-4.5" />}
            {link.kind === "website" && (
              <Globe className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
            )}
          </a>
        );
      })}
    </div>
  );
}

import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { Badge } from "@/components/ui/badge";
import { ArchitecturalBackground } from "@/components/ui/architectural-background";
import { TiltCard } from "@/components/ui/tilt-card";
import { getPublicTeamMembers, getSiteSettings } from "@/lib/queries/site";
import type { TeamMember } from "@/types/database";

export const dynamic = "force-dynamic";

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function MemberSocialLinks({ member }: { member: TeamMember }) {
  const links = [
    member.email ? { label: "Email", href: `mailto:${member.email}`, external: false } : null,
    member.github_url ? { label: "GitHub", href: member.github_url, external: true } : null,
    member.linkedin_url ? { label: "LinkedIn", href: member.linkedin_url, external: true } : null,
    member.instagram_url ? { label: "Instagram", href: member.instagram_url, external: true } : null,
  ].filter(Boolean) as { label: string; href: string; external: boolean }[];

  if (links.length === 0) return null;

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target={link.external ? "_blank" : undefined}
          rel={link.external ? "noopener noreferrer" : undefined}
          className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
          style={{ borderColor: "var(--border)", color: "var(--fg)" }}
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

function MemberAvatar({
  member,
  sizeClass,
}: {
  member: TeamMember;
  sizeClass: string;
}) {
  if (member.photo_url) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={member.photo_url}
        alt={member.full_name}
        className={`${sizeClass} shrink-0 rounded-xl border object-cover object-top`}
        style={{ borderColor: "var(--border)" }}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-xl border font-serif text-3xl font-semibold`}
      style={{
        backgroundColor: "var(--accent-soft)",
        borderColor: "var(--accent-border)",
        color: "var(--accent)",
      }}
      aria-hidden="true"
    >
      {getInitials(member.full_name) || "A"}
    </div>
  );
}

export default async function AboutPage() {
  const [settings, team] = await Promise.all([
    getSiteSettings(),
    getPublicTeamMembers(),
  ]);

  const creators = team.filter((m) => m.is_creator);
  const others = team.filter((m) => !m.is_creator);

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-x-clip"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <ArchitecturalBackground subtle />
      <div className="relative z-10 flex min-h-screen flex-col">
        <PublicSiteHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="page-enter">
          <div className="max-w-2xl">
            <p
              className="font-mono text-xs font-medium tracking-wider uppercase"
              style={{ color: "var(--accent)" }}
            >
              About
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              {settings.about_tagline}
            </h1>
            <div
              className="mt-4 space-y-3 text-base leading-relaxed whitespace-pre-line"
              style={{ color: "var(--fg-muted)" }}
            >
              {settings.about_story}
            </div>
          </div>

          {/* Creator / Lead section */}
          {creators.length > 0 && (
            <section className="mt-10" aria-labelledby="creator-heading">
              <h2 id="creator-heading" className="text-xl font-semibold">
                {creators.length === 1 ? "Meet the Creator" : "Project Leads"}
              </h2>
              <div className="mt-4 space-y-4">
                {creators.map((member) => (
                  <TiltCard key={member.id} maxTilt={3} className="rounded-lg">
                    <article
                      className="surface-card flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:p-8"
                    >
                      <MemberAvatar
                        member={member}
                        sizeClass="h-36 w-36 sm:h-44 sm:w-44"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-2xl font-semibold tracking-tight">
                            {member.full_name}
                          </h3>
                          <Badge tone="accent">{member.role_title}</Badge>
                          {member.branch_label && (
                            <Badge tone="neutral" className="font-mono">
                              {member.branch_label}
                            </Badge>
                          )}
                        </div>
                        {member.bio && (
                          <p
                            className="mt-3 text-sm leading-relaxed whitespace-pre-line sm:text-[15px]"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {member.bio}
                          </p>
                        )}
                        <MemberSocialLinks member={member} />
                      </div>
                    </article>
                  </TiltCard>
                ))}
              </div>
            </section>
          )}

          {/* Other contributors / team */}
          {others.length > 0 && (
            <section className="mt-10" aria-labelledby="team-heading">
              <h2 id="team-heading" className="text-xl font-semibold">
                Contributors &amp; Team
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((member) => (
                  <TiltCard key={member.id} maxTilt={4.5} className="h-full rounded-lg">
                    <article className="surface-card flex h-full flex-col p-5">
                      <MemberAvatar
                        member={member}
                        sizeClass="h-44 w-full"
                      />
                      <div className="mt-4 flex flex-wrap items-center gap-1.5">
                        <h3 className="font-serif text-lg font-semibold leading-tight">
                          {member.full_name}
                        </h3>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{member.role_title}</Badge>
                        {member.branch_label && (
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {member.branch_label}
                          </span>
                        )}
                      </div>
                      {member.bio && (
                        <p
                          className="mt-2.5 flex-1 text-xs leading-relaxed whitespace-pre-line"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {member.bio}
                        </p>
                      )}
                      <MemberSocialLinks member={member} />
                    </article>
                  </TiltCard>
                ))}
              </div>
            </section>
          )}

          {/* Contact CTA */}
          <section
            className="surface-card mt-10 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <span
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <Mail className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">Want to share feedback or contribute?</p>
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  Report missing notes, suggest features, or ask to join as a branch contributor.
                </p>
              </div>
            </div>
            <Link href="/contact" className="btn-primary shrink-0 text-xs">
              Contact us
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </div>
      </main>

      <PublicSiteFooter />
      </div>
    </div>
  );
}

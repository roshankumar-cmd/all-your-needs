import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { Badge } from "@/components/ui/badge";
import { SocialIconLinks, type SocialLinkEntry } from "@/components/ui/social-icons";
import {
  getPublicHomepageUpdates,
  getPublicTeamMembers,
  getSiteSettings,
} from "@/lib/queries/site";
import { buildPublicPageMetadata } from "@/lib/seo";
import type { TeamMember } from "@/types/database";

export const revalidate = 300;

export const metadata: Metadata = buildPublicPageMetadata({
  title: "About — All Your Needs",
  description:
    "Learn about All Your Needs, the academic hub built for UCET students, and meet the contributors behind it.",
  path: "/about",
});

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function MemberSocialLinks({ member }: { member: TeamMember }) {
  const links: SocialLinkEntry[] = [
    member.email
      ? { kind: "email", label: `Email ${member.full_name}`, href: `mailto:${member.email}` }
      : null,
    member.github_url
      ? { kind: "github", label: `${member.full_name} on GitHub`, href: member.github_url }
      : null,
    member.linkedin_url
      ? { kind: "linkedin", label: `${member.full_name} on LinkedIn`, href: member.linkedin_url }
      : null,
    member.instagram_url
      ? { kind: "instagram", label: `${member.full_name} on Instagram`, href: member.instagram_url }
      : null,
  ].filter(Boolean) as SocialLinkEntry[];

  return <SocialIconLinks links={links} className="mt-4" />;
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
  const [settings, team, homepageUpdates] = await Promise.all([
    getSiteSettings(),
    getPublicTeamMembers(),
    getPublicHomepageUpdates(10),
  ]);

  const creators = team.filter((m) => m.is_creator);
  const others = team.filter((m) => !m.is_creator);

  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader
        supportEnabled={settings.support_enabled}
        updates={homepageUpdates}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-4 sm:px-6 sm:py-12">
        <div className="page-enter">
          <div className="max-w-2xl">
            <p
              className="font-mono text-[11px] font-medium tracking-wider uppercase sm:text-xs"
              style={{ color: "var(--accent)" }}
            >
              About
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:mt-3 sm:text-4xl">
              {settings.about_tagline}
            </h1>
            <div
              className="mt-1.5 space-y-2 text-xs leading-snug whitespace-pre-line sm:mt-3 sm:space-y-3 sm:text-base sm:leading-relaxed"
              style={{ color: "var(--fg-muted)" }}
            >
              {settings.about_story}
            </div>
          </div>

          {/* Creator / Lead section */}
          {creators.length > 0 && (
            <section className="mt-6 sm:mt-10" aria-labelledby="creator-heading">
              <h2 id="creator-heading" className="text-xl font-semibold">
                {creators.length === 1 ? "Meet the Creator" : "Project Leads"}
              </h2>
              <div className="mt-4 space-y-4">
                {creators.map((member) => (
                  <article
                    key={member.id}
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
              <div
                className={
                  others.length === 1
                    ? "mt-4 grid max-w-md gap-4"
                    : others.length === 2
                      ? "mt-4 grid max-w-2xl gap-4 sm:grid-cols-2"
                      : "mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                }
              >
                {others.map((member) => (
                  <article key={member.id} className="surface-card flex flex-col p-5">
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
  );
}

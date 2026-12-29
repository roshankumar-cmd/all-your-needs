import type { Metadata } from "next";
import { Clock, Globe, MapPin, Phone } from "lucide-react";
import { ContactForm } from "@/components/student/contact-form";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import {
  GmailLogo,
  SocialIconLinks,
  type SocialLinkEntry,
} from "@/components/ui/social-icons";
import { getSiteSettings } from "@/lib/queries/site";
import { buildPublicPageMetadata } from "@/lib/seo";
import { isSafeHttpUrl } from "@/lib/validators/content";

export const revalidate = 300;

export const metadata: Metadata = buildPublicPageMetadata({
  title: "Contact — All Your Needs",
  description:
    "Send feedback, report missing notes, or get in touch with the All Your Needs team.",
  path: "/contact",
});

export default async function ContactPage() {
  const settings = await getSiteSettings();
  const safeTelHref =
    settings.contact_phone &&
    /^\+?(?=(?:\D*\d){7,15}\D*$)[0-9\s().-]{7,25}$/.test(settings.contact_phone.trim())
      ? `tel:${settings.contact_phone.replace(/[^\d+]/g, "")}`
      : null;
  const safeEmail =
    settings.contact_email &&
    /^[^\s\x00-\x1f\x7f@?&#,;]+@[^\s\x00-\x1f\x7f@?&#,;]+\.[^\s\x00-\x1f\x7f@?&#,;]+$/.test(
      settings.contact_email.trim()
    )
      ? settings.contact_email.trim()
      : null;

  const socialLinks: SocialLinkEntry[] = [
    safeEmail
      ? { kind: "email", label: "Send email via Gmail / Mail", href: `mailto:${safeEmail}` }
      : null,
    settings.github_url && isSafeHttpUrl(settings.github_url)
      ? { kind: "github", label: "GitHub", href: settings.github_url }
      : null,
    settings.linkedin_url && isSafeHttpUrl(settings.linkedin_url)
      ? { kind: "linkedin", label: "LinkedIn", href: settings.linkedin_url }
      : null,
    settings.instagram_url && isSafeHttpUrl(settings.instagram_url)
      ? { kind: "instagram", label: "Instagram", href: settings.instagram_url }
      : null,
    settings.website_url && isSafeHttpUrl(settings.website_url)
      ? { kind: "website", label: "Website", href: settings.website_url }
      : null,
  ].filter(Boolean) as SocialLinkEntry[];

  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader supportEnabled={settings.support_enabled} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="page-enter">
          <div className="max-w-2xl">
            <p
              className="font-mono text-xs font-medium tracking-wider uppercase"
              style={{ color: "var(--accent)" }}
            >
              Contact
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Get in touch.
            </h1>
            <p className="mt-3 text-base leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              Questions about notes, syllabus updates, hackathons, or contributing to All Your Needs? Reach out anytime.
            </p>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-2">
              <div className="surface-card space-y-4 p-6">
                <h2 className="text-lg font-semibold">Contact details</h2>

                <div className="space-y-3 text-sm">
                  {settings.contact_email && (
                    <div className="flex items-start gap-3">
                      {safeEmail ? (
                        <a
                          href={`mailto:${safeEmail}`}
                          aria-label="Send email"
                          title="Send email"
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors hover:bg-[var(--surface-muted)]"
                          style={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <GmailLogo className="h-4.5 w-4.5" />
                        </a>
                      ) : (
                        <span
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                          style={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <GmailLogo className="h-4.5 w-4.5" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p
                          className="font-mono text-[10px] tracking-wider uppercase"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Email
                        </p>
                        {safeEmail ? (
                          <a
                            href={`mailto:${safeEmail}`}
                            className="break-all font-medium underline-offset-4 hover:underline"
                          >
                            {safeEmail}
                          </a>
                        ) : (
                          <span className="break-all font-medium">{settings.contact_email}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {settings.contact_phone && (
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Phone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className="font-mono text-[10px] tracking-wider uppercase"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Phone / WhatsApp
                        </p>
                        {safeTelHref ? (
                          <a
                            href={safeTelHref}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {settings.contact_phone}
                          </a>
                        ) : (
                          <span className="font-medium">{settings.contact_phone}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {settings.contact_location && (
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <MapPin className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className="font-mono text-[10px] tracking-wider uppercase"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Campus / Location
                        </p>
                        <p className="font-medium">{settings.contact_location}</p>
                      </div>
                    </div>
                  )}

                  {settings.response_hours && (
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Clock className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className="font-mono text-[10px] tracking-wider uppercase"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Response Time
                        </p>
                        <p className="font-medium">{settings.response_hours}</p>
                      </div>
                    </div>
                  )}
                </div>

                {socialLinks.length > 0 && (
                  <div className="border-t pt-4" style={{ borderColor: "var(--border)" }}>
                    <p
                      className="mb-2 flex items-center gap-1.5 font-mono text-[10px] tracking-wider uppercase"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <Globe className="h-3 w-3" />
                      Links
                    </p>
                    <SocialIconLinks links={socialLinks} />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-3">
              <ContactForm />
            </div>
          </div>
        </div>
      </main>

      <PublicSiteFooter />
    </div>
  );
}

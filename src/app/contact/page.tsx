import { Clock, Globe, Mail, MapPin, Phone } from "lucide-react";
import { ContactForm } from "@/components/student/contact-form";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { ArchitecturalBackground } from "@/components/ui/architectural-background";
import { getSiteSettings } from "@/lib/queries/site";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const settings = await getSiteSettings();

  const socialLinks = [
    settings.github_url ? { label: "GitHub", href: settings.github_url } : null,
    settings.linkedin_url ? { label: "LinkedIn", href: settings.linkedin_url } : null,
    settings.instagram_url ? { label: "Instagram", href: settings.instagram_url } : null,
    settings.website_url ? { label: "Website", href: settings.website_url } : null,
  ].filter(Boolean) as { label: string; href: string }[];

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
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Mail className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className="font-mono text-[10px] tracking-wider uppercase"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Email
                        </p>
                        <a
                          href={`mailto:${settings.contact_email}`}
                          className="break-all font-medium underline-offset-4 hover:underline"
                        >
                          {settings.contact_email}
                        </a>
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
                        <a
                          href={`tel:${settings.contact_phone.replace(/\s+/g, "")}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {settings.contact_phone}
                        </a>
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
                    <div className="flex flex-wrap gap-2">
                      {socialLinks.map((s) => (
                        <a
                          key={s.label}
                          href={s.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
                          style={{ borderColor: "var(--border)", color: "var(--fg)" }}
                        >
                          {s.label}
                        </a>
                      ))}
                    </div>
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
    </div>
  );
}

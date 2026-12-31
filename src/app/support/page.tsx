import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { SupportCard } from "@/components/student/support-card";
import { getPublicHomepageUpdates, getSiteSettings } from "@/lib/queries/site";
import { buildPublicPageMetadata } from "@/lib/seo";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return buildPublicPageMetadata({
    title: "Support — All Your Needs",
    description: "Support All Your Needs via UPI QR code or UPI ID.",
    path: "/support",
    noIndex: !settings.support_enabled,
  });
}

export default async function SupportPage() {
  const [settings, homepageUpdates] = await Promise.all([
    getSiteSettings(),
    getPublicHomepageUpdates(10),
  ]);
  if (!settings.support_enabled) notFound();

  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader
        supportEnabled={settings.support_enabled}
        updates={homepageUpdates}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="page-enter">
          <div className="mx-auto max-w-lg text-center">
            <p
              className="font-mono text-xs font-medium tracking-wider uppercase"
              style={{ color: "var(--accent)" }}
            >
              Support
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Support All Your Needs
            </h1>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              Scan the UPI QR code or copy the UPI ID below to contribute.
            </p>
          </div>

          <div className="mt-8">
            <SupportCard
              accountName={settings.support_account_name}
              upiId={settings.support_upi_id}
              qrUrl={settings.support_qr_url}
            />
          </div>
        </div>
      </main>

      <PublicSiteFooter />
    </div>
  );
}

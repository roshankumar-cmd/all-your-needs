import * as webpushNamespace from "web-push";

const webpush =
  (
    webpushNamespace as unknown as {
      default?: typeof webpushNamespace;
    }
  ).default ?? webpushNamespace;

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  branch_code: string | null;
  semester_number: number | null;
}

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}

function cleanEnvKey(raw: string | undefined): string | null {
  const cleaned = raw?.trim().replace(/^["']|["']$/g, "").trim();
  return cleaned && cleaned.length > 0 ? cleaned : null;
}

export function getVapidPublicKey(): string | null {
  return cleanEnvKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
}

export function isWebPushConfigured(): boolean {
  return Boolean(
    cleanEnvKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) &&
      cleanEnvKey(process.env.VAPID_PRIVATE_KEY)
  );
}

function getVapidSubject(): string {
  const configured = cleanEnvKey(process.env.VAPID_SUBJECT);
  if (configured && (configured.startsWith("mailto:") || configured.startsWith("https://"))) {
    return configured;
  }
  return "mailto:krroshan24122008@gmail.com";
}

export async function sendPushToSubscriptions(
  subscriptions: StoredPushSubscription[],
  payload: PushPayload
): Promise<{
  sent: number;
  failed: number;
  expiredEndpoints: string[];
  lastError: string | null;
}> {
  const pub = cleanEnvKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = cleanEnvKey(process.env.VAPID_PRIVATE_KEY);
  if (!pub || !priv) {
    throw new Error("Web Push VAPID keys are not configured.");
  }

  webpush.setVapidDetails(getVapidSubject(), pub, priv);

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body ?? "",
    url: payload.url ?? "/",
    tag: payload.tag ?? "ayn-notification",
  });

  let sent = 0;
  let failed = 0;
  let lastError: string | null = null;
  const expiredEndpoints: string[] = [];

  const BATCH_SIZE = 25;
  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const batch = subscriptions.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((sub) =>
        webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          body,
          { TTL: 60 * 60 * 24 }
        )
      )
    );

    results.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        sent += 1;
      } else {
        failed += 1;
        const err = res.reason as
          | { statusCode?: number; body?: string; message?: string }
          | undefined;
        const detail = [
          err?.statusCode ? `HTTP ${err.statusCode}` : null,
          err?.body?.trim() || err?.message?.trim() || "Unknown push error",
        ]
          .filter(Boolean)
          .join(": ");
        lastError = detail.slice(0, 180);
        console.error("[web-push] sendNotification failed:", detail);
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(batch[idx].endpoint);
        }
      }
    });
  }

  return { sent, failed, expiredEndpoints, lastError };
}

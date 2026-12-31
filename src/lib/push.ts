import webpush from "web-push";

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

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function isWebPushConfigured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  return Boolean(pub && priv);
}

function getVapidSubject(): string {
  const configured = process.env.VAPID_SUBJECT?.trim();
  if (configured && (configured.startsWith("mailto:") || configured.startsWith("https://"))) {
    return configured;
  }
  return "mailto:krroshan24122008@gmail.com";
}

export async function sendPushToSubscriptions(
  subscriptions: StoredPushSubscription[],
  payload: PushPayload
): Promise<{ sent: number; failed: number; expiredEndpoints: string[] }> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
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
        const err = res.reason as { statusCode?: number } | undefined;
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(batch[idx].endpoint);
        }
      }
    });
  }

  return { sent, failed, expiredEndpoints };
}

"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { submitContactMessageAction } from "@/lib/actions/site";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [batch, setBatch] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot anti-spam field
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await submitContactMessageAction({
        sender_name: name,
        sender_email: email,
        batch_label: batch,
        subject,
        message,
        website,
      });
      setFeedback(res);
      if (res.ok) {
        setName("");
        setEmail("");
        setBatch("");
        setSubject("");
        setMessage("");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="surface-card space-y-4 p-6">
      <div>
        <h2 className="text-xl font-semibold">Send a message</h2>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          Found a mistake in notes, want to request a feature, or need help? Drop a message directly to the admin inbox.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className="flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: feedback.ok
              ? "var(--status-success-bg)"
              : "var(--status-danger-bg)",
            borderColor: feedback.ok
              ? "color-mix(in srgb, var(--status-success) 30%, transparent)"
              : "color-mix(in srgb, var(--status-danger) 30%, transparent)",
            color: feedback.ok ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className="field-label">
            Your Name *
          </label>
          <input
            id="contact-name"
            type="text"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ananya Verma"
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="contact-email" className="field-label">
            Email (optional)
          </label>
          <input
            id="contact-email"
            type="email"
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@college.edu"
            className="field-input"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-batch" className="field-label">
            Branch &amp; Semester (optional)
          </label>
          <input
            id="contact-batch"
            type="text"
            maxLength={60}
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            placeholder="e.g. CSE · Sem 1"
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="contact-subject" className="field-label">
            Subject *
          </label>
          <input
            id="contact-subject"
            type="text"
            required
            maxLength={160}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Missing Physics notes"
            className="field-input"
          />
        </div>
      </div>

      <div>
        <label htmlFor="contact-message" className="field-label">
          Message *
        </label>
        <textarea
          id="contact-message"
          required
          minLength={5}
          maxLength={2500}
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write your question, suggestion, or feedback here..."
          className="field-input resize-y"
        />
      </div>

      {/* Invisible anti-spam honeypot field */}
      <div className="visually-hidden" aria-hidden="true">
        <label htmlFor="contact-website">Leave this field empty</label>
        <input
          id="contact-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="flex justify-end pt-1">
        <button type="submit" disabled={isPending} className="btn-primary">
          <Send className="h-3.5 w-3.5" />
          {isPending ? "Sending..." : "Send Message"}
        </button>
      </div>
    </form>
  );
}

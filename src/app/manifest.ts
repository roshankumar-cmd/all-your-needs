import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "All Your Needs — Academic Hub",
    short_name: "All Your Needs",
    description:
      "Daily class overviews, notes, homework, assignments, syllabus progress, important questions, exams, opportunities, and announcements.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4efe6",
    theme_color: "#1e3a5f",
    icons: [
      {
        src: "/icon-192.png?v=2",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon-maskable-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg?v=2",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}

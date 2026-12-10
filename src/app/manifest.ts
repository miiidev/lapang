import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lapang — University Schedule & Assignment Planner",
    short_name: "Lapang",
    description:
      "Turn the open gaps between university classes into calm, realistic assignment progress.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F4F7F8",
    theme_color: "#0D7482",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon-maskable.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}

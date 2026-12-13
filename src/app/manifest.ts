import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lapang — University Schedule & Assignment Planner",
    short_name: "Lapang",
    description:
      "Turn the open gaps between university classes into calm, realistic assignment progress.",
    id: "/",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F5FBF7",
    theme_color: "#12B886",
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
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "brief",
            accept: [
              "application/pdf",
              ".pdf",
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              ".docx",
              "text/plain",
              ".txt",
            ],
          },
        ],
      },
    },
  };
}

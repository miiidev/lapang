/* Lapang service worker — offline app shell, share target, notification clicks.
 * Never caches /api/* (briefs and timetables are never stored, on server or here). */
// Build id comes from the registration URL (/sw.js?v=<build>), so every deploy installs a fresh worker.
const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const VERSION = `lapang-v-${BUILD}`;
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHARE_CACHE = "lapang-share";
const MAX_SHARE_BYTES = 10 * 1024 * 1024;
const STATIC_ASSET = /\.(?:svg|png|ico|webmanifest|mjs|woff2?)$/;
const MIME_EXT = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/plain": ".txt",
};
const SHELL_ROUTES = [
  "/",
  "/week",
  "/plans",
  "/timetable",
  "/start",
  "/review",
  "/focus",
  "/settings",
  "/settings/ai",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-maskable.svg",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.all(
          SHELL_ROUTES.map((url) =>
            cache.add(new Request(url, { cache: "reload" })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            // Old build caches, plus any shared brief that was never picked up
            .filter((k) => (k.startsWith("lapang-v") && !k.startsWith(VERSION)) || k === SHARE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function sharedFileName(file) {
  const name = file.name || "shared-brief";
  if (/\.(pdf|docx|txt|md)$/i.test(name)) return name;
  return name + (MIME_EXT[file.type] || "");
}

async function handleShareTarget(request) {
  // Only accept real OS share-sheet launches, never cross-site form posts
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "none" && site !== "same-origin") {
    return Response.redirect("/start?shared=error", 303);
  }
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    await cache.delete("/__share__/file");
    await cache.delete("/__share__/text");
    const file = form.get("brief");
    if (file && typeof file !== "string" && file.size > MAX_SHARE_BYTES) {
      return Response.redirect("/start?shared=error", 303);
    }
    if (file && typeof file !== "string" && file.size > 0) {
      await cache.put(
        "/__share__/file",
        new Response(file, {
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(sharedFileName(file)),
          },
        })
      );
    }
    const text = [form.get("title"), form.get("text"), form.get("url")]
      .filter((v) => typeof v === "string" && v.trim())
      .join("\n")
      .slice(0, 12000);
    if (text) {
      await cache.put("/__share__/text", new Response(text));
    }
    return Response.redirect("/start?shared=1", 303);
  } catch {
    return Response.redirect("/start?shared=error", 303);
  }
}

async function networkFirstPage(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    // Freshest copy first (runtime), then the install-time shell
    const url = new URL(request.url);
    const shell = await caches.open(SHELL_CACHE);
    return (
      (await cache.match(request, { ignoreSearch: true })) ||
      (await shell.match(url.pathname)) ||
      (await cache.match("/")) ||
      (await shell.match("/")) ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(handleShareTarget(request));
    return;
  }
  if (request.method !== "GET") return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/__share__/")) return;
  // Never cache RSC flight data: it is build-specific and unique per URL
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  } else if (STATIC_ASSET.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

function safeSameOriginUrl(raw) {
  try {
    const resolved = new URL(typeof raw === "string" ? raw : "/", self.location.origin);
    return resolved.origin === self.location.origin ? resolved.href : `${self.location.origin}/`;
  } catch {
    return `${self.location.origin}/`;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = safeSameOriginUrl(data.url);

  if (event.action === "snooze") {
    // The page persists the snooze; the full reminder travels in the message
    const reminder = data.reminder;
    event.waitUntil(
      self.clients.matchAll({ type: "window" }).then((clients) => {
        if (clients.length === 0 || !reminder) return self.clients.openWindow(target);
        clients.forEach((c) => c.postMessage({ type: "lapang:snooze", reminder }));
      })
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      const targetPath = new URL(target).pathname;
      const client = clients.find((c) => new URL(c.url).pathname === targetPath) || clients[0];
      if (!client) return self.clients.openWindow(target);
      return client
        .focus()
        .then((c) => c.navigate(target))
        .catch(() => self.clients.openWindow(target));
    })
  );
});

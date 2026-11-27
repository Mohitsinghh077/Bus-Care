const CACHE_NAME = "buscare-shell-v6";
const PRECACHE_URLS = [
  "/",
  "/report",
  "/login",
  "/register",
  "/offline.html",
  "/icon.svg",
  "/icon-192x192.png",
  "/icon-512x512.png",
  "/images/hero-ecitaro.jpg",
  "/images/hero-volvo.jpg",
  "/images/hero-wiesbaden.jpg",
  "/images/frota-azul.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: "reload" }))
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only cache genuine non-redirected HTML responses (never cache auth 307 redirects)
          if (response.ok && !response.redirected && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cachedExact = await caches.match(request);
          if (cachedExact) return cachedExact;
          const cachedByPath = await caches.match(url.pathname);
          if (cachedByPath) return cachedByPath;
          const offlineFallback = await caches.match("/offline.html");
          return offlineFallback || new Response("Offline", { status: 503 });
        })
    );
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.searchParams.has("_rsc") ||
    request.headers.get("RSC") === "1" ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".jpg") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js")
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response("", { status: 503 });
        })
    );
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "buscare-sos-sync") {
    event.waitUntil(syncPendingFromIndexedDB());
  }
});

function openOfflineDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("BusCareOfflineDB");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

function getPendingFromDB(db) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction("offlineIncidents", "readonly");
      const store = tx.objectStore("offlineIncidents");
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        resolve(all.filter((item) => item && item.syncStatus !== "SYNCED"));
      };
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

function markSyncedInDB(db, serverIncidents) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction("offlineIncidents", "readwrite");
      const store = tx.objectStore("offlineIncidents");
      const now = new Date().toISOString();
      for (const entry of serverIncidents) {
        const inc = entry.incident;
        if (!inc || !inc.id) continue;
        const getReq = store.get(inc.incidentCode);
        getReq.onsuccess = () => {
          const existing = getReq.result;
          if (existing) {
            store.put({
              ...existing,
              serverId: inc.id,
              status: inc.status,
              syncStatus: "SYNCED",
              nextRetryAt: null,
              authRequired: false,
              lastError: null,
              receivedAt: inc.receivedAt || inc.createdAt,
              syncedAt: now,
              updatedAt: inc.updatedAt || now,
            });
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function resolvePlaceholderPlace(item) {
  const loc = String(item.location || "");
  if (
    typeof item.latitude !== "number" ||
    typeof item.longitude !== "number" ||
    (!loc.startsWith("Place name unavailable") &&
      !loc.startsWith("GPS Coordinates:"))
  ) {
    return item.location;
  }
  try {
    const res = await fetch(
      `/api/geocode/reverse?lat=${encodeURIComponent(
        item.latitude.toFixed(6)
      )}&lng=${encodeURIComponent(item.longitude.toFixed(6))}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.placeName) return data.placeName;
    }
  } catch {
    // Ignore optional reverse geocode failures during background sync
  }
  return item.location;
}

async function syncPendingFromIndexedDB() {
  let db;
  try {
    db = await openOfflineDB();
    const pending = await getPendingFromDB(db);
    if (!pending.length) return;

    const prepared = await Promise.all(
      pending.map(async (item) => ({
        incidentCode: item.incidentCode,
        userId: item.userId ?? null,
        clientCreatedAt: item.createdAt ?? null,
        busNumber: item.busNumber ?? null,
        routeNumber: item.routeNumber ?? null,
        location: await resolvePlaceholderPlace(item),
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
        locationAccuracy: item.locationAccuracy ?? null,
        locationCapturedAt: item.locationCapturedAt ?? null,
        emergencyType: item.emergencyType,
        description: item.description,
        passengerCount: item.passengerCount ?? null,
        contactNumber: item.contactNumber,
      }))
    );

    const response = await fetch("/api/incidents/sync", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ incidents: prepared }),
    });

    if (response.status === 401) {
      const allClients = await self.clients.matchAll({
        includeUncontrolled: true,
        type: "window",
      });
      for (const client of allClients) {
        client.postMessage({ type: "BUSCARE_SYNC_AUTH_REQUIRED" });
      }
      return;
    }

    if (!response.ok) {
      throw new Error("Sync endpoint returned " + response.status);
    }

    const result = await response.json();
    if (Array.isArray(result.synced) && result.synced.length > 0) {
      await markSyncedInDB(db, result.synced);
      const allClients = await self.clients.matchAll({
        includeUncontrolled: true,
        type: "window",
      });
      for (const client of allClients) {
        client.postMessage({
          type: "BUSCARE_SYNC_COMPLETE",
          syncedCount: result.synced.length,
        });
      }
    }
  } catch {
    // Throw so browser schedules another background sync retry
    throw new Error("BusCare background sync deferred");
  }
}

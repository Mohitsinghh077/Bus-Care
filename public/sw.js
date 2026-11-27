const CACHE_NAME = "buscare-shell-v5";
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
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offlineFallback = await caches.match("/offline.html");
          return offlineFallback || new Response("Offline", { status: 503 });
        })
    );
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js")
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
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
        resolve(all.filter((item) => item.syncStatus === "PENDING_SYNC"));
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
      for (const entry of serverIncidents) {
        const inc = entry.incident;
        if (!inc) continue;
        const getReq = store.get(inc.incidentCode);
        getReq.onsuccess = () => {
          const existing = getReq.result;
          if (existing) {
            store.put({
              ...existing,
              serverId: inc.id,
              status: inc.status,
              syncStatus: "SYNCED",
              lastError: null,
              updatedAt: inc.updatedAt,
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

async function syncPendingFromIndexedDB() {
  let db;
  try {
    db = await openOfflineDB();
    const pending = await getPendingFromDB(db);
    if (!pending.length) return;

    const response = await fetch("/api/incidents/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        incidents: pending.map((item) => ({
          incidentCode: item.incidentCode,
          busNumber: item.busNumber,
          routeNumber: item.routeNumber,
          location: item.location,
          latitude: item.latitude,
          longitude: item.longitude,
          emergencyType: item.emergencyType,
          description: item.description,
          passengerCount: item.passengerCount,
          contactNumber: item.contactNumber,
        })),
      }),
    });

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

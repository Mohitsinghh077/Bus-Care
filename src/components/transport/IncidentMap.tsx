"use client";

import React from "react";
import {
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  WifiOff,
} from "lucide-react";
import type { IncidentDTO } from "@/lib/types";
import { IncidentStatusBadge } from "@/components/ui/StatusBadge";

interface IncidentMapProps {
  incidents: IncidentDTO[];
  selectedId?: string | null;
  onSelectIncident?: (incident: IncidentDTO) => void;
  heightClass?: string;
}

export function IncidentMap({
  incidents,
  selectedId,
  onSelectIncident,
  heightClass = "h-[340px]",
}: IncidentMapProps) {
  const gpsIncidents = incidents.filter(
    (inc) =>
      typeof inc.latitude === "number" &&
      typeof inc.longitude === "number" &&
      Number.isFinite(inc.latitude) &&
      Number.isFinite(inc.longitude)
  );

  const selected =
    incidents.find((inc) => inc.id === selectedId) ||
    gpsIncidents[0] ||
    incidents[0] ||
    null;

  const hasCoords =
    selected !== null &&
    typeof selected.latitude === "number" &&
    typeof selected.longitude === "number" &&
    Number.isFinite(selected.latitude) &&
    Number.isFinite(selected.longitude);

  const lat = hasCoords ? (selected.latitude as number) : null;
  const lng = hasCoords ? (selected.longitude as number) : null;

  const osmEmbedUrl =
    lat !== null && lng !== null
      ? `https://www.openstreetmap.org/export/embed.html?bbox=${(
          lng - 0.015
        ).toFixed(6)}%2C${(lat - 0.015).toFixed(6)}%2C${(lng + 0.015).toFixed(
          6
        )}%2C${(lat + 0.015).toFixed(6)}&layer=mapnik&marker=${lat.toFixed(
          6
        )}%2C${lng.toFixed(6)}`
      : null;

  const osmLink =
    lat !== null && lng !== null
      ? `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(
          6
        )}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`
      : null;

  const googleMapsLink =
    lat !== null && lng !== null
      ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(
          6
        )},${lng.toFixed(6)}`
      : selected?.location
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          selected.location
        )}`
      : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F2442] text-white">
            <Compass className="h-4 w-4 text-[#FF6B35]" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#0F2442] truncate">
              {selected
                ? `GPS Location — ${selected.incidentCode}`
                : "Incident GPS Map"}
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {selected?.location || "Select an incident to inspect its GPS coordinates"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected ? <IncidentStatusBadge status={selected.status} /> : null}
          {osmLink ? (
            <a
              href={osmLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2442] hover:bg-slate-50 transition-colors"
            >
              OpenStreetMap
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
          {googleMapsLink ? (
            <a
              href={googleMapsLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B35] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#e55a28] transition-colors"
            >
              Navigate
              <Navigation className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      </div>

      <div className={`grid ${gpsIncidents.length > 1 ? "lg:grid-cols-[1fr_280px]" : ""}`}>
        <div className={`relative w-full bg-slate-100 ${heightClass}`}>
          {osmEmbedUrl && lat !== null && lng !== null ? (
            <>
              <iframe
                title={`OSM map for ${selected?.incidentCode}`}
                src={osmEmbedUrl}
                className="h-full w-full border-0"
                loading="lazy"
              />
              <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#0F2442]/92 px-3 py-2 text-xs text-white shadow-lg backdrop-blur-sm">
                <MapPin className="h-3.5 w-3.5 text-[#FF6B35]" />
                <span className="font-mono font-semibold">
                  {lat.toFixed(6)}, {lng.toFixed(6)}
                </span>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-slate-500">
              <WifiOff className="h-8 w-8 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700">
                Exact GPS coordinates unavailable for this report
              </p>
              <p className="max-w-md text-xs text-slate-500">
                {selected?.location
                  ? `Preserved manual location: "${selected.location}". Open external search if needed.`
                  : "No GPS-tagged incidents selected."}
              </p>
            </div>
          )}
        </div>

        {gpsIncidents.length > 1 ? (
          <div className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-white max-h-[340px] overflow-y-auto divide-y divide-slate-100">
            <div className="px-3.5 py-2.5 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              GPS-Tagged Reports ({gpsIncidents.length})
            </div>
            {gpsIncidents.map((inc) => {
              const isSelected = selected?.id === inc.id;
              return (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => onSelectIncident?.(inc)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors hover:bg-slate-50 ${
                    isSelected ? "bg-orange-50/70 border-l-4 border-[#FF6B35]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F2442]">
                      {inc.incidentCode}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {inc.emergencyType}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-1">
                    {inc.location}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {inc.latitude?.toFixed(4)}, {inc.longitude?.toFixed(4)}
                  </p>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

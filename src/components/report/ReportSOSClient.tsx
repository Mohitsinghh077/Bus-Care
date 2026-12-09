"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bus,
  CheckCircle2,
  Clock,
  Crosshair,
  HardDrive,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Siren,
  WifiOff,
} from "lucide-react";
import { useBusCare } from "@/components/providers/BusCareProvider";
import { SosSideIllustration } from "@/components/illustrations/SosSideIllustration";
import {
  detectDeviceLocation,
  getLastVerifiedBackup,
  type BackupLocationSnapshot,
} from "@/lib/device-location";
import {
  isCoordinatePlaceholder,
  reverseGeocodeNominatim,
} from "@/lib/geocoding";
import { getAllLocalIncidents, localRecordToDTO } from "@/lib/offline-db";
import { submitSOSReport } from "@/lib/sync-engine";
import {
  EMERGENCY_TYPES,
  formatRelativeTime,
  type IncidentDTO,
  type PublicUser,
} from "@/lib/types";

interface ReportSOSClientProps {
  user: PublicUser | null;
}

type DetectionStatus =
  | "idle"
  | "detecting-gps"
  | "geocoding"
  | "ready"
  | "low-accuracy"
  | "geocode-failed"
  | "stale"
  | "manual"
  | "error";

export function ReportSOSClient({ user }: ReportSOSClientProps) {
  const {
    isOnline,
    isSyncing,
    pendingCount,
    failedCount,
    authRequired,
    triggerSync,
    showToast,
    refreshQueueCount,
  } = useBusCare();

  const [emergencyType, setEmergencyType] = useState<string>(EMERGENCY_TYPES[0]);
  const [busNumber, setBusNumber] = useState("");
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [contactNumber, setContactNumber] = useState("");

  const [detectionStatus, setDetectionStatus] =
    useState<DetectionStatus>("idle");
  const [gpsMeta, setGpsMeta] = useState<{
    accuracyMeters: number | null;
    lowAccuracy: boolean;
    capturedAt: string;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [geocodeNotice, setGeocodeNotice] = useState<string | null>(null);
  const [backupSnapshot, setBackupSnapshot] =
    useState<BackupLocationSnapshot | null>(null);
  const [manualCoordsOpen, setManualCoordsOpen] = useState(false);
  const [manualLatInput, setManualLatInput] = useState("");
  const [manualLngInput, setManualLngInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    incident: IncidentDTO;
    mode: "online" | "offline";
    autoSynced?: boolean;
    authRequired?: boolean;
  } | null>(null);

  const locating =
    detectionStatus === "detecting-gps" || detectionStatus === "geocoding";

  const requestSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const userEditedLocationRef = useRef(false);

  const handleRefreshLocation = useCallback(
    async (opts?: { silent?: boolean }) => {
      // Cancel any earlier detection or in-flight reverse-geocode so stale API
      // responses can never overwrite a newer GPS click.
      requestSeqRef.current += 1;
      const mySeq = requestSeqRef.current;
      activeAbortRef.current?.abort();
      const abortController = new AbortController();
      activeAbortRef.current = abortController;

      if (!opts?.silent) {
        userEditedLocationRef.current = false;
      }

      // Immediately clear previous location values from the active display BEFORE detection
      setLocation("");
      setLatitude(null);
      setLongitude(null);
      setGpsMeta(null);
      setBackupSnapshot(null);
      setManualCoordsOpen(false);
      setManualLatInput("");
      setManualLngInput("");
      setFormError(null);
      setGpsError(null);
      setGeocodeNotice(null);
      setDetectionStatus("detecting-gps");

      const result = await detectDeviceLocation({
        signal: abortController.signal,
        onStageChange: (stage) => {
          if (requestSeqRef.current !== mySeq) return;
          setDetectionStatus(stage === "gps" ? "detecting-gps" : "geocoding");
        },
        onCoordinatesCaptured: (coords) => {
          if (requestSeqRef.current !== mySeq) return;
          setLatitude(coords.latitude);
          setLongitude(coords.longitude);
          setGpsMeta({
            accuracyMeters: coords.accuracyMeters,
            lowAccuracy: coords.lowAccuracy,
            capturedAt: coords.capturedAt,
          });
        },
      });

      if (requestSeqRef.current !== mySeq) return;

      if (!result.ok) {
        if (result.code === "ABORTED") return;
        setLatitude(null);
        setLongitude(null);
        setGpsMeta(null);
        setLocation("");
        setDetectionStatus("error");
        setGpsError(result.message);
        setBackupSnapshot(getLastVerifiedBackup());
        if (!opts?.silent) {
          showToast({
            type: "warning",
            title: "Unable to detect current location",
            message: result.message,
          });
        }
        return;
      }

      setLatitude(result.latitude);
      setLongitude(result.longitude);
      setGpsMeta({
        accuracyMeters: result.accuracyMeters,
        lowAccuracy: result.lowAccuracy,
        capturedAt: result.capturedAt,
      });

      if (result.placeName) {
        setLocation(result.placeName);
        setDetectionStatus(result.lowAccuracy ? "low-accuracy" : "ready");
        setGeocodeNotice(
          result.lowAccuracy
            ? `Low GPS accuracy (±${result.accuracyMeters}m). Move near a window or outdoors and click "Refresh My Location" for tighter accuracy.`
            : null
        );
        if (!opts?.silent) {
          showToast({
            type: result.lowAccuracy ? "warning" : "success",
            title: result.lowAccuracy
              ? "Location Captured (Low Accuracy)"
              : "Current Location Detected",
            message: `${result.placeName} (${result.latitude.toFixed(
              6
            )}, ${result.longitude.toFixed(6)})`,
          });
        }
      } else {
        const offlinePlaceText = result.offline
          ? "Place name unavailable offline"
          : "Place name unavailable";
        setLocation(offlinePlaceText);
        setDetectionStatus(result.lowAccuracy ? "low-accuracy" : "geocode-failed");
        setGeocodeNotice(
          result.offline
            ? "Offline GPS fix captured: fresh coordinates are ready below. Place name unavailable offline — it will resolve automatically when internet returns, or enter a landmark manually."
            : "Place name unavailable (reverse geocoding failed), but fresh GPS coordinates are captured. You can type a landmark manually or tap Refresh My Location."
        );
        if (!opts?.silent) {
          showToast({
            type: result.offline ? "info" : "warning",
            title: result.offline
              ? "GPS Detected Offline"
              : "GPS Detected — Place Name Unavailable",
            message: `Lat ${result.latitude.toFixed(
              6
            )}, Lng ${result.longitude.toFixed(6)}. ${
              result.offline
                ? "Place name unavailable offline."
                : "Reverse geocoding was unavailable."
            }`,
          });
        }
      }
    },
    [showToast]
  );

  // Detect fresh location on initial page load (using getCurrentPosition maximumAge: 0)
  useEffect(() => {
    const timer = setTimeout(() => {
      void handleRefreshLocation({ silent: true });
    }, 80);

    return () => {
      clearTimeout(timer);
      activeAbortRef.current?.abort();
    };
  }, [handleRefreshLocation]);

  // If connectivity returns while open form holds fresh GPS coords & "Place name unavailable",
  // resolve the place name via Nominatim for those exact coordinates.
  useEffect(() => {
    if (!isOnline || latitude === null || longitude === null) return;
    if (!isCoordinatePlaceholder(location)) return;
    if (userEditedLocationRef.current) return;

    const mySeq = requestSeqRef.current;
    const controller = new AbortController();

    void reverseGeocodeNominatim(latitude, longitude, controller.signal).then(
      (resolved) => {
        if (!resolved || requestSeqRef.current !== mySeq) return;
        if (userEditedLocationRef.current) return;
        setLocation(resolved);
        setDetectionStatus(gpsMeta?.lowAccuracy ? "low-accuracy" : "ready");
        setGeocodeNotice(
          gpsMeta?.lowAccuracy
            ? `Low GPS accuracy (±${gpsMeta.accuracyMeters}m). Tap Refresh My Location outdoors if needed.`
            : null
        );
      }
    );

    return () => {
      controller.abort();
    };
  }, [
    isOnline,
    latitude,
    longitude,
    location,
    gpsMeta?.lowAccuracy,
    gpsMeta?.accuracyMeters,
  ]);

  // Live-update confirmation card when an offline-saved SOS syncs automatically
  useEffect(() => {
    const code = submittedResult?.incident.incidentCode;
    if (!code || submittedResult?.mode !== "offline") return;

    let active = true;
    const checkSynced = async () => {
      const records = await getAllLocalIncidents();
      if (!active) return;
      const match = records.find((r) => r.incidentCode === code);
      if (!match) return;
      const dto = localRecordToDTO(match);
      if (match.syncStatus === "SYNCED") {
        setSubmittedResult({
          incident: dto,
          mode: "online",
          autoSynced: true,
        });
      } else {
        setSubmittedResult((prev) =>
          prev && prev.incident.incidentCode === code
            ? {
                incident: dto,
                mode: "offline",
                authRequired: match.authRequired,
              }
            : prev
        );
      }
    };

    void checkSynced();

    if (isOnline && !authRequired) {
      void triggerSync(true).then(() => checkSynced());
    }

    const pollId = setInterval(() => {
      void checkSynced();
    }, 1000);

    const handleQueue = () => {
      void checkSynced();
    };
    const handleSw = (event: MessageEvent) => {
      if (event.data?.type === "BUSCARE_SYNC_COMPLETE") {
        void checkSynced();
      }
    };

    window.addEventListener("buscare:queue-updated", handleQueue);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSw);
    }

    return () => {
      active = false;
      clearInterval(pollId);
      window.removeEventListener("buscare:queue-updated", handleQueue);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSw);
      }
    };
  }, [
    submittedResult?.incident.incidentCode,
    submittedResult?.mode,
    pendingCount,
    isOnline,
    authRequired,
    triggerSync,
  ]);

  function validateForm(): string | null {
    const hasCoords = latitude !== null && longitude !== null;
    if (!hasCoords && location.trim().length < 3) {
      return "Please click 'Refresh My Location' to capture GPS coordinates or enter your location manually.";
    }
    if (location.trim().length < 3) {
      return "Place name or coordinates are required before submitting SOS.";
    }
    if (description.trim().length < 5) {
      return "Please describe the breakdown or emergency (at least 5 characters).";
    }
    if (contactNumber.replace(/\D/g, "").length < 7) {
      return "Please enter a valid contact phone number.";
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (locating) {
      setFormError(
        "Detecting your current location... Please wait a moment or enter location manually."
      );
      return;
    }

    const validationErr = validateForm();
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const result = await submitSOSReport(
        {
          busNumber: busNumber.trim() ? busNumber.trim().toUpperCase() : null,
          location: location.trim(),
          latitude,
          longitude,
          locationAccuracy: gpsMeta?.accuracyMeters ?? null,
          locationCapturedAt: gpsMeta?.capturedAt ?? null,
          emergencyType,
          description,
          contactNumber,
        },
        user?.id ?? null
      );

      setSubmittedResult({
        incident: result.incident,
        mode: result.mode,
        authRequired: result.authRequired,
      });
      await refreshQueueCount();

      if (result.mode === "offline") {
        showToast({
          type: "warning",
          title: result.authRequired
            ? "Sign In Required — Saved on Device"
            : "Saved on Device (Pending Sync)",
          message: result.authRequired
            ? `Incident ${result.incident.incidentCode} saved in IndexedDB. Sign in to send to the Transport Department.`
            : `Incident ${result.incident.incidentCode} saved locally. It has NOT reached the Transport Department yet.`,
        });
      } else {
        showToast({
          type: "success",
          title: "Received by Transport Department",
          message: `Incident ${result.incident.incidentCode} received by Transport Department Portal.`,
        });
      }
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to submit SOS report. Please check your inputs."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForNew() {
    userEditedLocationRef.current = false;
    setSubmittedResult(null);
    setDescription("");
    void handleRefreshLocation({ silent: true });
  }

  function renderStatusBadge() {
    switch (detectionStatus) {
      case "detecting-gps":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            Detecting your current location...
          </span>
        );
      case "geocoding":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            Resolving place name...
          </span>
        );
      case "ready":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            GPS Detected
          </span>
        );
      case "low-accuracy":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            <AlertTriangle className="h-3 w-3 text-amber-600" />
            GPS Detected (Low Accuracy)
          </span>
        );
      case "geocode-failed":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            GPS Detected (Place Unavailable)
          </span>
        );
      case "manual":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-300 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            Manual Location Entry
          </span>
        );
      case "stale":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
            <AlertTriangle className="h-3 w-3 text-amber-700" />
            Stale / Previous Location
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
            GPS Unavailable
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            Waiting for GPS
          </span>
        );
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Action Strip */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href={user ? "/dashboard" : "/"}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#101C35] hover:bg-slate-50 shadow-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          <span>{user ? "Back to Dashboard" : "Back to Home"}</span>
        </Link>

        <button
          type="button"
          onClick={() => void handleRefreshLocation()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-2 text-xs font-semibold text-[#101C35] hover:bg-slate-50 shadow-xs cursor-pointer"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6B4A] shrink-0" />
          ) : (
            <Crosshair className="h-3.5 w-3.5 text-[#FF6B4A] shrink-0" />
          )}
          <span className="truncate">
            {detectionStatus === "detecting-gps"
              ? "Detecting your current location..."
              : detectionStatus === "geocoding"
              ? "Resolving place name..."
              : "Detect My Current Location"}
          </span>
        </button>
      </div>

      {/* Responsive SOS Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-6 items-stretch">
        {/* LEFT PANEL */}
        <div className="md:col-span-4 xl:col-span-3 rounded-2xl md:rounded-3xl bg-gradient-to-b from-[#FFF1F2] via-white to-[#FFF7ED] border border-rose-100 shadow-sm flex flex-col justify-between overflow-hidden">
          <div className="flex md:hidden items-center gap-3.5 p-4">
            <div className="h-12 w-12 shrink-0 rounded-xl bg-[#EF4444] text-white flex items-center justify-center shadow-md shadow-red-500/30 animate-sos-pulse">
              <Siren className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#101C35]">
                  Emergency SOS
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isOnline
                      ? "bg-amber-100 text-amber-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {isOnline ? "Offline-Ready" : "Offline Active"}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {isOnline
                  ? "Help is a tap away. Saved locally if offline."
                  : "Saved in IndexedDB and auto-synced when online."}
              </p>
            </div>
          </div>

          <div className="hidden md:block p-5 lg:p-6 space-y-5">
            <div className="text-center pt-2">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-[#EF4444] text-white flex items-center justify-center shadow-lg shadow-red-500/35 animate-sos-pulse">
                <Siren className="h-8 w-8" />
              </div>
              <h2 className="mt-4 text-xl font-extrabold text-[#101C35]">
                Emergency SOS
              </h2>
              <p className="mt-1 text-xs font-medium text-slate-600">
                Help is just a tap away.
              </p>
            </div>

            <div
              className={`rounded-2xl p-3.5 text-xs font-medium border text-center leading-relaxed ${
                isOnline
                  ? "bg-amber-50/90 border-amber-200 text-amber-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {isOnline
                ? "Your request will be saved locally if offline."
                : "Offline mode active — your request will be saved securely in IndexedDB and synced automatically."}
            </div>
          </div>

          <div className="hidden md:block">
            <SosSideIllustration />
          </div>
        </div>

        {/* CENTER PANEL: Main SOS Form */}
        <div className="md:col-span-8 xl:col-span-6 rounded-2xl sm:rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-7 shadow-sm">
          <div className="mb-5">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#101C35]">
              Report a Bus Emergency
            </h1>
          </div>

          {formError && (
            <div className="mb-5 flex items-start gap-2.5 rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs sm:text-sm font-medium text-red-700">
              <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="emergencyType"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Emergency Type *
                </label>
                <select
                  id="emergencyType"
                  value={emergencyType}
                  onChange={(e) => setEmergencyType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-base sm:text-sm font-medium text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                >
                  {EMERGENCY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="contactNumber"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Contact Number *
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="contactNumber"
                    type="tel"
                    required
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-3 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="busNumber"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Bus Registration Number
              </label>
              <div className="relative">
                <Bus className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="busNumber"
                  type="text"
                  value={busNumber}
                  onChange={(e) => setBusNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. PB-08-EX-4412 (optional)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-3 py-2.5 text-base sm:text-sm font-medium uppercase placeholder:normal-case text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                />
              </div>
            </div>

            {/* Current Location (Place Name + Latitude + Longitude + Accuracy + Timestamp + Status) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="location"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Current Location (Place Name &amp; GPS) *
                  </label>
                  {renderStatusBadge()}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRefreshLocation()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 transition-colors cursor-pointer"
                >
                  {locating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  {detectionStatus === "detecting-gps"
                    ? "Detecting your current location..."
                    : detectionStatus === "geocoding"
                    ? "Resolving place name..."
                    : "Refresh My Location"}
                </button>
              </div>

              {/* Prominent Place Name Input with MapPin Icon */}
              <div>
                <div className="relative">
                  <MapPin className="h-4.5 w-4.5 text-[#FF6B4A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="location"
                    type="text"
                    required
                    value={location}
                    onChange={(e) => {
                      userEditedLocationRef.current = true;
                      setLocation(e.target.value);
                      if (detectionStatus !== "detecting-gps") {
                        setDetectionStatus("manual");
                      }
                    }}
                    placeholder={
                      detectionStatus === "detecting-gps"
                        ? "Detecting your current location..."
                        : detectionStatus === "geocoding"
                        ? "Resolving place name from OpenStreetMap..."
                        : "Enter locality, city, district, state (or tap Refresh My Location)"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-base sm:text-sm font-medium text-[#101C35] focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
                  />
                </div>
              </div>

              {/* Latitude & Longitude in a clean 2-column layout (editable in manual fallback mode) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Latitude
                  </p>
                  {manualCoordsOpen ? (
                    <input
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      value={manualLatInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setManualLatInput(raw);
                        const num = Number(raw);
                        setLatitude(
                          raw.trim() !== "" &&
                            Number.isFinite(num) &&
                            num >= -90 &&
                            num <= 90
                            ? Number(num.toFixed(6))
                            : null
                        );
                        setDetectionStatus("manual");
                      }}
                      placeholder="e.g. 31.253023"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono font-bold text-[#101C35] focus:border-[#FF6B4A] focus:outline-none"
                    />
                  ) : (
                    <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#101C35]">
                      {detectionStatus === "detecting-gps"
                        ? "Detecting..."
                        : latitude !== null
                        ? latitude.toFixed(6)
                        : "Not detected"}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Longitude
                  </p>
                  {manualCoordsOpen ? (
                    <input
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      value={manualLngInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setManualLngInput(raw);
                        const num = Number(raw);
                        setLongitude(
                          raw.trim() !== "" &&
                            Number.isFinite(num) &&
                            num >= -180 &&
                            num <= 180
                            ? Number(num.toFixed(6))
                            : null
                        );
                        setDetectionStatus("manual");
                      }}
                      placeholder="e.g. 75.696402"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono font-bold text-[#101C35] focus:border-[#FF6B4A] focus:outline-none"
                    />
                  ) : (
                    <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#101C35]">
                      {detectionStatus === "detecting-gps"
                        ? "Detecting..."
                        : longitude !== null
                        ? longitude.toFixed(6)
                        : "Not detected"}
                    </p>
                  )}
                </div>
              </div>

              {/* Accuracy in meters & Last updated timestamp */}
              {gpsMeta && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-200/70 bg-white px-3.5 py-2 text-[11px]">
                  <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                    <span className="font-semibold text-slate-500">
                      GPS Accuracy:
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        gpsMeta.lowAccuracy
                          ? "text-amber-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {gpsMeta.accuracyMeters !== null
                        ? `±${gpsMeta.accuracyMeters} m${
                            gpsMeta.lowAccuracy ? " (Low)" : ""
                          }`
                        : "Unavailable"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end sm:gap-2">
                    <span className="font-semibold text-slate-500">
                      {detectionStatus === "stale" ? "Recorded (OLD):" : "Last Updated:"}
                    </span>
                    <span className="font-mono font-semibold text-[#101C35]">
                      {new Date(gpsMeta.capturedAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              {gpsError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-3 text-xs text-red-900 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">GPS Unavailable</p>
                      <p className="mt-0.5 text-red-800 leading-relaxed">
                        {gpsError}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRefreshLocation()}
                      className="shrink-0 inline-flex items-center justify-center gap-1 rounded-lg bg-[#EF4444] hover:bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Refresh My Location
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-red-200/70">
                    <button
                      type="button"
                      onClick={() => {
                        setManualCoordsOpen((prev) => !prev);
                        setDetectionStatus("manual");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#101C35] cursor-pointer"
                    >
                      {manualCoordsOpen
                        ? "Hide Manual Coordinates"
                        : "Enter Coordinates Manually"}
                    </button>

                    {backupSnapshot && (
                      <button
                        type="button"
                        onClick={() => {
                          userEditedLocationRef.current = true;
                          setLatitude(backupSnapshot.latitude);
                          setLongitude(backupSnapshot.longitude);
                          setLocation(
                            backupSnapshot.placeName ||
                              "Place name unavailable offline"
                          );
                          setGpsMeta({
                            accuracyMeters: backupSnapshot.accuracyMeters,
                            lowAccuracy: true,
                            capturedAt: backupSnapshot.capturedAt,
                          });
                          setDetectionStatus("stale");
                          setGpsError(null);
                          setManualCoordsOpen(false);
                          setGeocodeNotice(
                            `OLD / STALE location loaded from ${new Date(
                              backupSnapshot.capturedAt
                            ).toLocaleTimeString()} (${formatRelativeTime(
                              backupSnapshot.capturedAt
                            )}). Update the place name above if the bus has moved.`
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 cursor-pointer"
                      >
                        Use Last Verified Location (
                        {formatRelativeTime(backupSnapshot.capturedAt)} • OLD)
                      </button>
                    )}
                  </div>
                </div>
              )}

              {geocodeNotice && !gpsError && (
                <p className="text-[11px] font-medium text-amber-800 bg-amber-50/90 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {geocodeNotice}
                </p>
              )}
            </div>

            {/* Description of Incident */}
            <div>
              <label
                htmlFor="description"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Description of Incident *
              </label>
              <textarea
                id="description"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-base sm:text-sm text-[#101C35] focus:bg-white focus:border-[#FF6B4A] focus:outline-none focus:ring-2 focus:ring-[#FF6B4A]/20"
              />
            </div>

            {/* Submit SOS Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-14 inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#EF4444] hover:bg-red-600 active:scale-[0.99] disabled:opacity-60 px-6 py-4 text-base font-extrabold text-white shadow-xl shadow-red-500/25 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Securing &amp; Dispatching SOS...
                  </>
                ) : (
                  <>
                    <Siren className="h-5.5 w-5.5" />
                    Send SOS Report
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT PANEL: Confirmation / Readiness */}
        <div className="md:col-span-12 xl:col-span-3 flex">
          {submittedResult ? (
            <div
              className={`w-full rounded-3xl border p-6 shadow-sm flex flex-col justify-between text-center space-y-4 ${
                submittedResult.mode === "offline"
                  ? "bg-gradient-to-b from-[#FFFBEB] to-white border-amber-200"
                  : "bg-gradient-to-b from-[#ECFDF5] to-white border-emerald-200"
              }`}
            >
              <div
                className={`mx-auto h-14 w-14 rounded-full flex items-center justify-center text-white shadow-md ${
                  submittedResult.mode === "offline"
                    ? "bg-amber-500"
                    : "bg-[#10B981]"
                }`}
              >
                {submittedResult.mode === "offline" ? (
                  <WifiOff className="h-7 w-7" />
                ) : (
                  <CheckCircle2 className="h-7 w-7" />
                )}
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-[#101C35]">
                  {submittedResult.mode === "offline"
                    ? "Saved on Device"
                    : submittedResult.autoSynced
                    ? "Received by Transport Department"
                    : "Received by Transport Department"}
                </h2>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {submittedResult.mode === "online"
                    ? "Transport Dept & Incident UUID"
                    : "Local UUID Incident ID"}
                </p>
                <p className="mt-0.5 text-xs font-extrabold font-mono text-[#101C35] break-all">
                  {submittedResult.incident.incidentCode}
                </p>
                {submittedResult.mode === "online" &&
                  submittedResult.incident.id !==
                    submittedResult.incident.incidentCode && (
                    <p className="mt-0.5 text-[11px] font-mono text-slate-500">
                      Server Ref: {submittedResult.incident.id}
                    </p>
                  )}
              </div>

              <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-3 text-left space-y-2">
                {submittedResult.incident.busNumber && (
                  <p className="text-[11px] font-bold text-[#101C35] flex items-center gap-1.5">
                    <Bus className="h-3.5 w-3.5 text-[#FF6B4A]" />
                    Bus: {submittedResult.incident.busNumber}
                  </p>
                )}
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 text-[#FF6B4A] shrink-0 mt-0.5" />
                  <span className="text-xs font-semibold text-[#101C35] leading-snug">
                    {submittedResult.incident.location}
                  </span>
                </div>
                {submittedResult.incident.latitude !== null &&
                  submittedResult.incident.longitude !== null && (
                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-[11px] font-mono text-slate-600">
                      <span>Lat: {submittedResult.incident.latitude}</span>
                      <span>Lng: {submittedResult.incident.longitude}</span>
                    </div>
                  )}
                {(submittedResult.incident.locationAccuracy !== null ||
                  submittedResult.incident.locationCapturedAt) && (
                  <div className="pt-1 border-t border-slate-100 text-[10px] font-mono text-slate-500 flex flex-wrap justify-between gap-1">
                    {submittedResult.incident.locationAccuracy !== null &&
                      submittedResult.incident.locationAccuracy !==
                        undefined && (
                        <span>
                          Acc: ±{submittedResult.incident.locationAccuracy}m
                        </span>
                      )}
                    {submittedResult.incident.locationCapturedAt && (
                      <span>
                        GPS:{" "}
                        {new Date(
                          submittedResult.incident.locationCapturedAt
                        ).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                )}
                {submittedResult.mode === "online" &&
                  (submittedResult.incident.receivedAt ||
                    submittedResult.incident.createdAt) && (
                    <p className="pt-1 border-t border-slate-100 text-[10px] font-mono text-emerald-700">
                      Dept Received:{" "}
                      {new Date(
                        submittedResult.incident.receivedAt ||
                          submittedResult.incident.createdAt
                      ).toLocaleTimeString()}
                    </p>
                  )}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {submittedResult.mode === "offline"
                  ? submittedResult.authRequired || authRequired
                    ? "Your SOS has been saved on this device, but your session expired. Please sign in again so BusCare can upload it to the Transport Department."
                    : "Your SOS has been saved on this device. It has NOT reached the Transport Department yet. It will automatically be sent when internet connectivity returns."
                  : submittedResult.autoSynced
                  ? "Internet restored! Your queued offline SOS was automatically synced and received by the Transport Department Portal."
                  : "Your emergency SOS has been received by the Transport Department Portal."}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {submittedResult.mode === "offline" ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                      <HardDrive className="h-3 w-3" />
                      Saved on Device
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        isSyncing ||
                        submittedResult.incident.syncStatus === "UPLOADING"
                          ? "bg-sky-100 text-sky-800"
                          : submittedResult.incident.syncStatus === "FAILED" ||
                            failedCount > 0
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {isSyncing ||
                      submittedResult.incident.syncStatus === "UPLOADING" ? (
                        <>
                          <RefreshCw className="h-3 w-3 animate-spin" />
                          Uploading SOS
                        </>
                      ) : submittedResult.incident.syncStatus === "FAILED" ||
                        failedCount > 0 ? (
                        <>
                          <AlertTriangle className="h-3 w-3" />
                          Sync Failed – Retrying
                        </>
                      ) : (
                        <>
                          <Clock className="h-3 w-3" />
                          Pending Synchronization
                        </>
                      )}
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Received by Transport Department
                  </span>
                )}
              </div>

              <div className="pt-2 space-y-2">
                {(submittedResult.authRequired || authRequired) && (
                  <Link
                    href="/login?redirect=/dashboard"
                    className="block w-full rounded-xl bg-[#EF4444] hover:bg-red-600 py-2.5 text-xs font-bold text-white transition-colors"
                  >
                    Sign In to Upload Saved SOS
                  </Link>
                )}
                {submittedResult.mode === "offline" &&
                  isOnline &&
                  !(submittedResult.authRequired || authRequired) && (
                    <button
                      type="button"
                      onClick={() => void triggerSync(false)}
                      disabled={isSyncing}
                      className="block w-full rounded-xl bg-[#FF6B4A] hover:bg-[#f05635] disabled:opacity-60 py-2.5 text-xs font-bold text-white transition-colors"
                    >
                      {isSyncing ? "Uploading SOS..." : "Retry Sync Now"}
                    </button>
                  )}
                <Link
                  href={user ? "/dashboard" : "/login"}
                  className="block w-full rounded-xl bg-[#101C35] hover:bg-[#1a2c50] py-3 text-xs font-semibold text-white transition-colors"
                >
                  {user ? "Back to Dashboard" : "Sign In to Track"}
                </Link>
                <button
                  type="button"
                  onClick={handleResetForNew}
                  className="block w-full text-xs font-semibold text-[#FF6B4A] hover:underline pt-1"
                >
                  Submit Another SOS
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full rounded-3xl bg-gradient-to-b from-[#ECFDF5] to-white border border-emerald-100 p-6 shadow-sm flex flex-col justify-between space-y-5">
              <div className="text-center pt-2 space-y-3">
                <div className="mx-auto h-14 w-14 rounded-full bg-[#10B981] text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-[#101C35]">
                    {isOnline ? "Ready to Dispatch" : "Offline Vault Armed"}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Every SOS generates a unique Incident ID and saves locally
                    so it is never lost on refresh.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>IndexedDB offline persistence enabled</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Auto-syncs on internet recovery</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Idempotent duplicate protection</span>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-emerald-200/70 p-3.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Queued on device
                </span>
                <span className="rounded-full bg-[#101C35] px-2.5 py-0.5 text-xs font-bold text-white">
                  {pendingCount}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

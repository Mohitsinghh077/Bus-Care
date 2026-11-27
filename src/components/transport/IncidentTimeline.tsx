"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  formatStatusLabel,
  type IncidentActivityDTO,
  type IncidentStatus,
} from "@/lib/types";

const ORDERED_STAGES: IncidentStatus[] = [
  "RECEIVED",
  "UNDER_REVIEW",
  "VERIFIED",
  "ASSIGNED_TO_DEPOT",
  "TEAM_ASSIGNED",
  "ASSISTANCE_DISPATCHED",
  "RESOLVED",
];

export function IncidentWorkflowStepper({
  currentStatus,
}: {
  currentStatus: IncidentStatus;
}) {
  if (currentStatus === "REJECTED") {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center gap-3">
        <XCircle className="h-5 w-5 text-slate-600 shrink-0" />
        <div>
          <p className="text-sm font-bold text-slate-800">Incident Rejected</p>
          <p className="text-xs text-slate-500">
            Marked as invalid or duplicate by the Transport Officer.
          </p>
        </div>
      </div>
    );
  }

  const currentIdx = ORDERED_STAGES.indexOf(currentStatus);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Response Workflow Progress
        </h4>
        <span className="text-xs font-semibold text-[#0F2442]">
          Step {Math.max(1, currentIdx + 1)} of {ORDERED_STAGES.length}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {ORDERED_STAGES.map((stage, idx) => {
          const completed = idx < currentIdx || currentStatus === "RESOLVED";
          const active = idx === currentIdx && currentStatus !== "RESOLVED";
          return (
            <div
              key={stage}
              className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                completed
                  ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                  : active
                  ? "border-[#FF6B35] bg-orange-50 text-[#0F2442] ring-1 ring-[#FF6B35]/30"
                  : "border-slate-200 bg-slate-50/50 text-slate-400"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold">0{idx + 1}</span>
                {completed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : active ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-[#FF6B35]" />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-slate-300" />
                )}
              </div>
              <p className="mt-1 text-[11px] font-semibold leading-tight">
                {formatStatusLabel(stage)}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function IncidentTimeline({
  activities,
}: {
  activities?: IncidentActivityDTO[];
}) {
  const list = activities || [];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-[#0F2442]">
          Incident Activity Timeline
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
          {list.length} {list.length === 1 ? "event" : "events"}
        </span>
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-slate-500">No activity recorded yet.</p>
      ) : (
        <ol className="relative border-l border-slate-200 ml-3 space-y-5">
          {list.map((act, index) => (
            <li key={act.id || index} className="ml-5">
              <span
                className={`absolute -left-2.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-white ${
                  act.toStatus === "RESOLVED"
                    ? "bg-emerald-500 text-white"
                    : index === 0
                    ? "bg-[#FF6B35] text-white"
                    : "bg-[#0F2442] text-white"
                }`}
              >
                <UserCheck className="h-3 w-3" />
              </span>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F2442]">
                    {act.action}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {act.actorName}
                  </span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 border border-slate-200">
                    {act.actorRole.replaceAll("_", " ")}
                  </span>
                  {act.fromStatus ? (
                    <span className="text-slate-500">
                      {formatStatusLabel(act.fromStatus)} →{" "}
                      <strong className="text-[#0F2442]">
                        {formatStatusLabel(act.toStatus)}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      Status:{" "}
                      <strong className="text-[#0F2442]">
                        {formatStatusLabel(act.toStatus)}
                      </strong>
                    </span>
                  )}
                </div>
                {act.notes ? (
                  <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200/70">
                    {act.notes}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

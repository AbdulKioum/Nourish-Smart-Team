import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { getFarmers } from "../../services/farmerService";
import { useAuth } from "../../context/AuthContext";
import { canEditRecord } from "../../utils/accessControl";
import {
  MapContainer,
  Marker,
  Polyline,
  CircleMarker,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import MapLayers from "../../components/maps/MapLayers";
import {
  Search,
  Send,
  X,
  MapPin,
  Phone,
  RotateCcw,
  CheckCircle2,
  Plus,
  ChevronDown,
  Filter,
  User,
  Crosshair,
  AlertTriangle,
  Sprout,
  UserCheck,
  Pencil,
  Check,
  AtSign,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Geolocation } from "@capacitor/geolocation";
import { Capacitor } from "@capacitor/core";
import { UserAvatar, renderNoteWithMentions } from "../../utils/avatarHelper";

/* -------------------------------------------------------------------------- */
/*  Helpers & Status Tag Parser                                               */
/* -------------------------------------------------------------------------- */

const RISKY_PREFIX = "[RISKY]";
const WEAK_PREFIX = "[WEAK_TO_NOURISH]";
const RESOLVED_PREFIX = "[RESOLVED]";

const POULTRY_FIELDS = [
  "broiler",
  "layer",
  "sonali",
  "duck",
  "quail",
  "deshi_chicken",
];
const CATTLE_FIELDS = ["dairy_cow", "bull", "calf_heifer"];
const FISH_FIELDS = [
  "pangus",
  "tilapia",
  "koi",
  "shing",
  "pabda",
  "gulsha",
  "magur",
  "carp",
  "golda",
  "bagda",
  "tengra",
];

function isNourishFarmer(farmer: any): boolean {
  const compName = (
    farmer?.companies?.company_name ||
    farmer?.last_feed_company ||
    ""
  )
    .toString()
    .toLowerCase();
  return compName.includes("nourish");
}

function parseNoteMeta(rawNote?: string) {
  const text = String(rawNote || "").trim();
  if (text.startsWith(RISKY_PREFIX)) {
    return {
      type: "risky" as const,
      badgeText: "Marked Risky",
      cleanText: text.slice(RISKY_PREFIX.length).trim(),
    };
  }
  if (text.startsWith(WEAK_PREFIX)) {
    return {
      type: "weak" as const,
      badgeText: "Weak to Nourish",
      cleanText: text.slice(WEAK_PREFIX.length).trim(),
    };
  }
  if (text.startsWith(RESOLVED_PREFIX)) {
    return {
      type: "resolved" as const,
      badgeText: "Mark Cleared",
      cleanText: text.slice(RESOLVED_PREFIX.length).trim(),
    };
  }
  return {
    type: "normal" as const,
    badgeText: "",
    cleanText: text,
  };
}

function getFarmerSpecialStatus(notes: any[], farmer: any) {
  let isRisky = false;
  let riskyNote: any = null;
  let isWeak = false;
  let weakNote: any = null;

  for (const n of notes) {
    const meta = parseNoteMeta(n.note);
    if (meta.type === "resolved") break;
    if (meta.type === "risky" && !riskyNote) {
      isRisky = true;
      riskyNote = { ...n, cleanText: meta.cleanText };
    }
    if (meta.type === "weak" && !weakNote) {
      isWeak = true;
      weakNote = { ...n, cleanText: meta.cleanText };
    }
  }

  const nourish = isNourishFarmer(farmer);

  return {
    isRisky: nourish && isRisky,
    riskyNote,
    isWeak: !nourish && isWeak,
    weakNote,
  };
}

function parseList(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(String).filter(Boolean);
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function getFarmerBadgeInfo(farmer: any) {
  if (farmer.farm_category === "Poultry") {
    if (Number(farmer.layer || 0) > 0 && Number(farmer.broiler || 0) === 0) {
      return { emoji: "🥚", label: "Layer", border: "#b45309" };
    }
    if (Number(farmer.sonali || 0) > 0 && Number(farmer.broiler || 0) === 0) {
      return { emoji: "🐓", label: "Sonali", border: "#c2410c" };
    }
    if (Number(farmer.duck || 0) > 0 && Number(farmer.broiler || 0) === 0) {
      return { emoji: "🦆", label: "Duck", border: "#0f766e" };
    }
    return { emoji: "🐔", label: "Broiler", border: "#d97706" };
  }
  if (farmer.farm_category === "Cattle") {
    return { emoji: "🐄", label: "Cattle", border: "#15803d" };
  }
  if (farmer.farm_category === "Fish") {
    return { emoji: "🐟", label: "Fish", border: "#0369a1" };
  }
  return { emoji: "🏡", label: "Farm", border: "#334155" };
}

function getStockBreakdownList(farmer: any): { label: string; qty: number }[] {
  const list: { label: string; qty: number }[] = [];
  [...POULTRY_FIELDS, ...CATTLE_FIELDS, ...FISH_FIELDS].forEach((k) => {
    const val = Number(farmer?.[k] || 0);
    if (val > 0) {
      const label = k
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      list.push({ label, qty: val });
    }
  });
  return list;
}

function esc(s: string) {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildMarker(farmer: any, highlight = false, distText?: string) {
  const { emoji, border } = getFarmerBadgeInfo(farmer);
  const name = esc((farmer.farmer_name || "Farmer").slice(0, 16));
  const ring = highlight
    ? "box-shadow:0 0 0 4px rgba(16,185,129,0.35);"
    : "box-shadow:0 1px 2px rgba(0,0,0,0.15);";
  const distHtml = distText
    ? `<div style="margin-top:2px;background:#0f172a;color:#fff;font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;white-space:nowrap;">${esc(
        distText
      )}</div>`
    : "";
  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-10px);">
      <span style="font-size:${highlight ? 30 : 24}px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.35));">${emoji}</span>
      <div style="margin-top:2px;background:rgba(255,255,255,0.96);border:1px solid ${border};color:#0f172a;font-size:10px;font-weight:700;padding:0 5px;border-radius:4px;white-space:nowrap;${ring}">
        ${name}
      </div>
      ${distHtml}
    </div>`;
  return L.divIcon({
    className: "ft-div-icon",
    html,
    iconSize: [70, 56],
    iconAnchor: [35, 42],
  });
}

function toYmd(iso: string) {
  const d = new Date(iso);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const mon = Math.floor(day / 30);
  return mon < 12 ? `${mon}mo ago` : `${Math.floor(mon / 12)}y ago`;
}

function uniqSorted(list: string[]) {
  return Array.from(new Set(list.filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );
}

function calcDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(2)} km`;
}

function FlyToLocation({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) {
      map.flyTo(target, 15, { animate: true, duration: 0.8 });
    }
  }, [target, map]);
  return null;
}

function FitBounds({
  positions,
  flyTarget,
}: {
  positions: [number, number][];
  flyTarget?: { pos: [number, number]; zoom?: number; ts: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (flyTarget) {
      map.flyTo(flyTarget.pos, flyTarget.zoom || 15, { duration: 0.8 });
    }
  }, [flyTarget, map]);

  useEffect(() => {
    if (flyTarget) return;
    if (positions.length === 0) return;
    if (positions.length === 1) {
      map.setView(positions[0], 15);
      return;
    }
    map.fitBounds(positions, { padding: [45, 45] });
  }, [positions, map, flyTarget]);

  return null;
}

const selectCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500";
const labelCls = "block text-[11px] font-semibold text-slate-500 mb-0.5";

/* -------------------------------------------------------------------------- */
/*  Shared Components                                                          */
/* -------------------------------------------------------------------------- */

function NoteThread({
  notes,
  initialLimit = 10,
  currentUserId,
  currentUserName,
  isFullAccess,
  onEditNote,
  getUserAvatar,
  onTagUser,
}: {
  notes: any[];
  initialLimit?: number;
  currentUserId?: string;
  currentUserName?: string;
  isFullAccess?: boolean;
  onEditNote?: (noteObj: any, newCleanText: string) => Promise<boolean>;
  getUserAvatar?: (userId?: string, userName?: string) => string | null;
  onTagUser?: (userName: string) => void;
}) {
  const [limit, setLimit] = useState(initialLimit);
  const [editingId, setEditingId] = useState<any>(null);
  const [editValue, setEditValue] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  if (notes.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-400">
        No tracking messages yet.
      </div>
    );
  }

  const visibleNotes = notes.slice(0, limit);
  const remaining = notes.length - visibleNotes.length;

  function canEdit(n: any) {
    if (!onEditNote) return false;
    if (isFullAccess) return true;
    // Old data (rule 2): a note with no user_id has no creator, so
    // any officer of the assigned area may edit it — the save stamps
    // user_id = current user, so the next edit is creator-only.
    if (!n.user_id) return true;
    if (
      n.user_id &&
      currentUserId &&
      String(n.user_id) === String(currentUserId)
    ) {
      return true;
    }
    if (n.user_name && currentUserName && n.user_name === currentUserName) {
      return true;
    }
    return false;
  }

  async function handleSaveEdit(n: any) {
    if (!onEditNote || !editValue.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      const ok = await onEditNote(n, editValue.trim());
      if (ok) {
        setEditingId(null);
        setEditValue("");
      }
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-2">
      {visibleNotes.map((n, i) => {
        const meta = parseNoteMeta(n.note);
        const isRisky = meta.type === "risky";
        const isWeak = meta.type === "weak";
        const isResolved = meta.type === "resolved";
        const isEditing = editingId === n.id;

        const boxStyle = isRisky
          ? "border-red-300 bg-red-50/70"
          : isWeak
          ? "border-teal-300 bg-teal-50/70"
          : isResolved
          ? "border-emerald-300 bg-emerald-50/70"
          : i === 0
          ? "border-emerald-400 bg-emerald-50/80 shadow-2xs"
          : "border-slate-200 bg-white";

        const avatarUrl = getUserAvatar
          ? getUserAvatar(n.user_id, n.user_name)
          : null;

        return (
          <div
            key={n.id}
            id={`track-note-${n.id}`}
            className={`rounded-lg border px-3 py-2 transition ${boxStyle}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="flex items-center gap-1.5 font-bold text-slate-800 flex-wrap">
                <UserAvatar
                  name={n.user_name || "Officer"}
                  avatarUrl={avatarUrl}
                  size="w-5 h-5"
                  textSize="text-[9px]"
                />
                <span>{n.user_name || "Officer"}</span>

                {isRisky && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-px text-[9px] font-bold text-white uppercase tracking-wide">
                    ⚠️ Marked Risky
                  </span>
                )}
                {isWeak && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-teal-600 px-1.5 py-px text-[9px] font-bold text-white uppercase tracking-wide">
                    🌱 Weak to Nourish
                  </span>
                )}
                {isResolved && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-px text-[9px] font-bold text-white uppercase tracking-wide">
                    ✓ Mark Cleared
                  </span>
                )}
                {i === 0 && meta.type === "normal" && (
                  <span className="rounded bg-emerald-600 px-1.5 py-px text-[9px] font-bold text-white uppercase tracking-wide">
                    Latest
                  </span>
                )}
              </span>

              <div className="flex items-center gap-1.5">
                {onTagUser && (
                  <button
                    type="button"
                    onClick={() => onTagUser(n.user_name || "Officer")}
                    title={`Tag ${n.user_name || "Officer"}`}
                    className="cursor-pointer inline-flex items-center gap-0.5 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 transition"
                  >
                    @ Tag
                  </button>
                )}
                <span className="text-slate-500 font-medium">
                  {fmtDateTime(n.created_at)} ({timeAgo(n.created_at)})
                </span>
                {canEdit(n) && !isEditing && (
                  <button
                    type="button"
                    title="Edit message"
                    onClick={() => {
                      setEditingId(n.id);
                      setEditValue(meta.cleanText);
                    }}
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-emerald-700 transition"
                  >
                    <Pencil size={11} />
                  </button>
                )}
              </div>
            </div>

            {isEditing ? (
              <div className="mt-1.5 space-y-1.5">
                <textarea
                  rows={2}
                  autoFocus
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full resize-none rounded-lg border border-emerald-400 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setEditValue("");
                    }}
                    className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit || !editValue.trim()}
                    onClick={() => handleSaveEdit(n)}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                  >
                    <Check size={11} />
                    {savingEdit ? "Saving..." : "Update"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-1 whitespace-pre-wrap break-words text-[13px] sm:text-sm font-medium leading-snug text-slate-900">
                {renderNoteWithMentions(meta.cleanText)}
              </p>
            )}
          </div>
        );
      })}

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setLimit((prev) => prev + 10)}
          className="cursor-pointer w-full rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 py-1.5 text-center text-xs font-semibold text-emerald-700 transition"
        >
          Load more messages ({remaining} older)
        </button>
      )}
    </div>
  );
}

function FarmerInfoGrid({ farmer }: { farmer: any }) {
  const stock = getStockBreakdownList(farmer);
  const address = [
    farmer.village,
    farmer.union_name,
    farmer.upazila,
    farmer.district,
  ]
    .filter(Boolean)
    .join(", ");

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Company", value: farmer.companies?.company_name || "-" },
    { label: "Agent", value: farmer.agents?.agent_name || "-" },
    {
      label: "Mobile",
      value: farmer.mobile ? (
        <a
          href={`tel:${farmer.mobile}`}
          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
        >
          <Phone size={11} /> {farmer.mobile}
        </a>
      ) : (
        "-"
      ),
    },
    { label: "Address", value: address || "-" },
    {
      label: "Present Feed",
      value:
        farmer.last_feed_company ||
        farmer.feed_type ||
        farmer.companies?.company_name ||
        "-",
    },
    { label: "Status", value: farmer.status || "Active" },
  ];

  return (
    <div className="space-y-2 text-xs">
      <div className="grid grid-cols-[88px_1fr] gap-x-2 gap-y-1">
        {rows.map((r) => (
          <React.Fragment key={r.label}>
            <span className="text-slate-500">{r.label}</span>
            <span className="text-slate-900 font-medium">{r.value}</span>
          </React.Fragment>
        ))}
      </div>
      <div>
        <div className="mb-1 text-slate-500">
          {farmer.farm_category || "Farm"} stock
        </div>
        {stock.length === 0 ? (
          <span className="text-slate-400">No stock recorded</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {stock.map((s) => (
              <span
                key={s.label}
                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-800"
              >
                {s.label}: <span className="text-blue-700">{s.qty}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MapPickerModal({
  farmers,
  initDistrict,
  initUpazila,
  initAgent,
  onPick,
  onClose,
}: {
  farmers: any[];
  initDistrict: string;
  initUpazila: string;
  initAgent: string;
  onPick: (f: any) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(initDistrict);
  const [u, setU] = useState(initUpazila);
  const [a, setA] = useState(initAgent);
  const [myLoc, setMyLoc] = useState<[number, number] | null>(null);
  const [flyTarget, setFlyTarget] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);

  const districts = useMemo(
    () => uniqSorted(farmers.map((f) => f.district)),
    [farmers]
  );
  const upazilas = useMemo(
    () =>
      uniqSorted(
        farmers.filter((f) => !d || f.district === d).map((f) => f.upazila)
      ),
    [farmers, d]
  );
  const agentOptions = useMemo(() => {
    const map = new Map<string, string>();
    farmers
      .filter(
        (f) => (!d || f.district === d) && (!u || f.upazila === u) && f.agent_id
      )
      .forEach((f) =>
        map.set(String(f.agent_id), f.agents?.agent_name || "Unnamed agent")
      );
    return Array.from(map.entries()).sort((x, y) => x[1].localeCompare(y[1]));
  }, [farmers, d, u]);

  const shown = useMemo(
    () =>
      farmers.filter(
        (f) =>
          (!d || f.district === d) &&
          (!u || f.upazila === u) &&
          (!a || String(f.agent_id) === a)
      ),
    [farmers, d, u, a]
  );
  const withLoc = useMemo(
    () => shown.filter((f) => f.latitude && f.longitude),
    [shown]
  );
  const positions = useMemo(
    () =>
      withLoc.map(
        (f) => [Number(f.latitude), Number(f.longitude)] as [number, number]
      ),
    [withLoc]
  );

  async function handleLocateMe() {
    setLocating(true);
    try {
      if (Capacitor.isNativePlatform()) {
        let perm = await Geolocation.checkPermissions();
        if (perm.location !== "granted") {
          perm = await Geolocation.requestPermissions();
        }
        if (perm.location !== "granted") {
          alert(
            "Please turn on Location Permission for this app from your phone's Settings."
          );
          setLocating(false);
          return;
        }

        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 20000,
        });
        const coords: [number, number] = [
          pos.coords.latitude,
          pos.coords.longitude,
        ];
        setMyLoc(coords);
        setFlyTarget([...coords]);
      } else {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords: [number, number] = [
              pos.coords.latitude,
              pos.coords.longitude,
            ];
            setMyLoc(coords);
            setFlyTarget([...coords]);
          },
          () => alert("Could not get location from the browser."),
          { enableHighAccuracy: true }
        );
      }
    } catch (err: any) {
      alert("There was a problem getting your location: " + err.message);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-2 sm:p-4">
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-800">
              Pick a farmer from the map
            </h2>
            <p className="text-[11px] text-slate-500">
              {withLoc.length} on map
              {shown.length - withLoc.length > 0 &&
                `, ${shown.length - withLoc.length} without location`}
              . Tap a farmer to select.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="cursor-pointer flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm disabled:opacity-60"
            >
              <Crosshair size={13} />
              {locating ? "Locating..." : "Locate Me"}
            </button>
            <button
              onClick={onClose}
              className="cursor-pointer text-slate-500 hover:text-slate-800"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 border-b border-slate-200 px-4 py-2">
          <div>
            <label className={labelCls}>District</label>
            <select
              className={selectCls}
              value={d}
              onChange={(e) => {
                setD(e.target.value);
                setU("");
                setA("");
              }}
            >
              <option value="">All</option>
              {districts.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Upazila</label>
            <select
              className={selectCls}
              value={u}
              onChange={(e) => {
                setU(e.target.value);
                setA("");
              }}
            >
              <option value="">All</option>
              {upazilas.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Agent</label>
            <select
              className={selectCls}
              value={a}
              onChange={(e) => setA(e.target.value)}
            >
              <option value="">All</option>
              {agentOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="cursor-pointer absolute top-3 right-3 z-[1000] flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 hover:bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 shadow-lg backdrop-blur-xs"
          >
            <Crosshair size={14} className="text-blue-600" />
            {locating ? "Locating..." : "Locate Me"}
          </button>

          <MapContainer
            center={[24.7471, 90.4203]}
            zoom={8}
            style={{ height: "100%", width: "100%", zIndex: 1 }}
          >
            <MapLayers />
            <FitBounds positions={positions} />
            <FlyToLocation target={flyTarget} />
            {myLoc && (
              <CircleMarker
                center={myLoc}
                radius={9}
                pathOptions={{
                  color: "#ffffff",
                  weight: 3,
                  fillColor: "#2563eb",
                  fillOpacity: 1,
                }}
              />
            )}
            {withLoc.map((f) => {
              const distText = myLoc
                ? formatDistance(
                    calcDistanceKm(
                      myLoc[0],
                      myLoc[1],
                      Number(f.latitude),
                      Number(f.longitude)
                    )
                  )
                : undefined;
              return (
                <Marker
                  key={f.id}
                  position={[Number(f.latitude), Number(f.longitude)]}
                  icon={buildMarker(f, false, distText)}
                  eventHandlers={{ click: () => onPick(f) }}
                />
              );
            })}
          </MapContainer>
        </div>
      </div>
    </div>
  );
}

function FarmerMapModal({
  farmer,
  onClose,
  onDetails,
}: {
  farmer: any;
  onClose: () => void;
  onDetails: () => void;
}) {
  const pos: [number, number] = [
    Number(farmer.latitude),
    Number(farmer.longitude),
  ];
  const [myLoc, setMyLoc] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);

  const distanceKm = useMemo(() => {
    if (!myLoc) return null;
    return calcDistanceKm(myLoc[0], myLoc[1], pos[0], pos[1]);
  }, [myLoc, pos]);

  const boundsPositions = useMemo<[number, number][]>(
    () => (myLoc ? [myLoc, pos] : [pos]),
    [myLoc, pos]
  );

  async function handleLocateMe() {
    setLocating(true);
    try {
      if (Capacitor.isNativePlatform()) {
        let perm = await Geolocation.checkPermissions();
        if (perm.location !== "granted") {
          perm = await Geolocation.requestPermissions();
        }
        if (perm.location !== "granted") {
          alert(
            "Location permission is required. Please enable it in your phone settings."
          );
          setLocating(false);
          return;
        }

        const gpsPos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 20000,
        });
        setMyLoc([gpsPos.coords.latitude, gpsPos.coords.longitude]);
      } else {
        navigator.geolocation.getCurrentPosition(
          (p) => {
            setMyLoc([p.coords.latitude, p.coords.longitude]);
          },
          () => alert("Failed to get location from browser."),
          { enableHighAccuracy: true }
        );
      }
    } catch (err: any) {
      alert("Location error: " + err.message);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-2 sm:p-4">
      <div className="flex h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-800">
              {farmer.farmer_name}
            </h2>
            <p className="text-[11px] text-slate-500">
              {[
                farmer.village,
                farmer.union_name,
                farmer.upazila,
                farmer.district,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
            {distanceKm !== null && (
              <span className="mt-1 inline-block rounded-md bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                Distance from you: {formatDistance(distanceKm)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="cursor-pointer flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm disabled:opacity-60"
            >
              <Crosshair size={13} />
              {locating ? "Locating..." : "Locate Me"}
            </button>
            <button
              onClick={onDetails}
              className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View details
            </button>
            <button
              onClick={onClose}
              className="cursor-pointer text-slate-500 hover:text-slate-800"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <div className="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="cursor-pointer flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 hover:bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 shadow-lg backdrop-blur-xs"
            >
              <Crosshair size={14} className="text-blue-600" />
              {locating ? "Locating..." : "Locate Me"}
            </button>
            {distanceKm !== null && (
              <div className="rounded-lg bg-slate-900/90 px-2.5 py-1 text-xs font-bold text-white shadow-md">
                📍 {formatDistance(distanceKm)} away
              </div>
            )}
          </div>

          <MapContainer
            center={pos}
            zoom={16}
            style={{ height: "100%", width: "100%", zIndex: 1 }}
          >
            <MapLayers />
            <FitBounds positions={boundsPositions} />
            {myLoc && (
              <>
                <CircleMarker
                  center={myLoc}
                  radius={9}
                  pathOptions={{
                    color: "#ffffff",
                    weight: 3,
                    fillColor: "#2563eb",
                    fillOpacity: 1,
                  }}
                />
                <Polyline
                  positions={[myLoc, pos]}
                  pathOptions={{
                    color: "#2563eb",
                    weight: 3,
                    dashArray: "6 6",
                  }}
                />
              </>
            )}
            <Marker
              position={pos}
              icon={buildMarker(
                farmer,
                true,
                distanceKm !== null
                  ? `${formatDistance(distanceKm)} away`
                  : undefined
              )}
            />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}

function FarmerModal({
  farmer,
  notes,
  initialTab,
  initialTagUser,
  userId,
  userName,
  isFullAccess,
  allUsers,
  getUserAvatar,
  onSave,
  onEditNote,
  onViewMap,
  onClose,
}: {
  key?: string | number;
  farmer: any;
  notes: any[];
  initialTab: "track" | "details";
  initialTagUser?: string;
  userId: string;
  userName: string;
  isFullAccess: boolean;
  allUsers?: any[];
  getUserAvatar?: (userId?: string, userName?: string) => string | null;
  onSave: (farmer: any, text: string) => Promise<boolean>;
  onEditNote: (noteObj: any, newCleanText: string) => Promise<boolean>;
  onViewMap: (farmer: any) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"track" | "details">(initialTab);
  const [text, setText] = useState(() =>
    initialTagUser ? `@[${initialTagUser}] ` : ""
  );
  const [postMode, setPostMode] = useState<
    "normal" | "risky" | "weak" | "clear"
  >("normal");
  const [saving, setSaving] = useState(false);
  const [showMentionList, setShowMentionList] = useState(false);
  const modalTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const badge = getFarmerBadgeInfo(farmer);
  const nourish = isNourishFarmer(farmer);
  const statusInfo = getFarmerSpecialStatus(notes, farmer);

  function handleModalTagUser(targetName: string) {
    if (!targetName) return;
    const token = `@[${targetName.trim()}] `;
    setText((prev) =>
      prev.includes(token.trim()) ? prev : `${token}${prev}`
    );
    setShowMentionList(false);
    setTimeout(() => modalTextareaRef.current?.focus(), 40);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      const prefix =
        postMode === "risky"
          ? `${RISKY_PREFIX} `
          : postMode === "weak"
          ? `${WEAK_PREFIX} `
          : postMode === "clear"
          ? `${RESOLVED_PREFIX} `
          : "";
      const ok = await onSave(farmer, `${prefix}${text.trim()}`);
      if (ok) {
        setText("");
        setPostMode("normal");
      }
    } finally {
      setSaving(false);
    }
  }

  const tabBtn = (id: "track" | "details", label: string) => (
    <button
      onClick={() => setTab(id)}
      className={`cursor-pointer border-b-2 px-3 py-2 text-xs font-semibold ${
        tab === id
          ? "border-emerald-600 text-emerald-700"
          : "border-transparent text-slate-500 hover:text-slate-800"
      }`}
    >
      {label}
    </button>
  );

  const detailRows: [string, React.ReactNode][] = [
    ["Company", farmer.companies?.company_name || "-"],
    ["Agent", farmer.agents?.agent_name || "-"],
    ["Farmer name", farmer.farmer_name],
    ["Mobile", farmer.mobile || "-"],
    [
      "Address",
      [farmer.village, farmer.union_name, farmer.upazila, farmer.district]
        .filter(Boolean)
        .join(", ") || "-",
    ],
    ["Farm category", farmer.farm_category || "-"],
    [
      "Stock / capacity",
      getStockBreakdownList(farmer).length === 0
        ? "-"
        : getStockBreakdownList(farmer)
            .map((b) => `${b.label}: ${b.qty}`)
            .join(", "),
    ],
    [
      "Present Feed",
      farmer.last_feed_company ||
        farmer.feed_type ||
        farmer.companies?.company_name ||
        "-",
    ],
    ["Status", farmer.status || "Active"],
    [
      "Coordinates",
      farmer.latitude && farmer.longitude
        ? `${farmer.latitude}, ${farmer.longitude}`
        : "-",
    ],
    ["Remarks", farmer.remarks || "-"],
  ];

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-2 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-2xl leading-none">{badge.emoji}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-slate-800">
                  {farmer.farmer_name}
                </h2>
                {statusInfo.isRisky && (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    ⚠️ Risky
                  </span>
                )}
                {statusInfo.isWeak && (
                  <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    🌱 Weak to Nourish
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-slate-500">
                {farmer.mobile || "No mobile"}
                {farmer.upazila ? `, ${farmer.upazila}` : ""}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {farmer.latitude && farmer.longitude && (
              <button
                onClick={() => onViewMap(farmer)}
                className="cursor-pointer flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <MapPin size={12} /> Map
              </button>
            )}
            <button
              onClick={onClose}
              className="cursor-pointer text-slate-500 hover:text-slate-800"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex border-b border-slate-200 px-2">
          {tabBtn("track", `Tracking (${notes.length})`)}
          {tabBtn("details", "Details")}
        </div>

        <div className="overflow-y-auto p-4">
          {tab === "track" ? (
            <div className="space-y-3">
              {/* Smart Toggle + Tag User */}
              <div className="relative flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {nourish ? (
                    statusInfo.isRisky ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPostMode(postMode === "clear" ? "normal" : "clear")
                        }
                        className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          postMode === "clear"
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        <UserCheck size={11} /> Clear Risky Mark
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setPostMode(postMode === "risky" ? "normal" : "risky")
                        }
                        className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          postMode === "risky"
                            ? "border-red-600 bg-red-600 text-white"
                            : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                        }`}
                      >
                        <AlertTriangle size={11} /> Mark as Risky
                      </button>
                    )
                  ) : statusInfo.isWeak ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPostMode(postMode === "clear" ? "normal" : "clear")
                      }
                      className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        postMode === "clear"
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <UserCheck size={11} /> Clear Weak Mark
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setPostMode(postMode === "weak" ? "normal" : "weak")
                      }
                      className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        postMode === "weak"
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                      }`}
                    >
                      <Sprout size={11} /> Weak to Nourish
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowMentionList((v) => !v)}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-700 transition"
                >
                  <AtSign size={11} /> Tag User
                </button>

                {showMentionList && (
                  <div className="absolute right-0 top-8 z-40 w-56 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl space-y-0.5">
                    {(allUsers || []).map((u: any) => {
                      const uName =
                        u.full_name || u.email?.split("@")[0] || "Officer";
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleModalTagUser(uName)}
                          className="cursor-pointer w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-blue-50 rounded-lg transition"
                        >
                          <UserAvatar
                            name={uName}
                            avatarUrl={u.avatar_url}
                            size="w-5 h-5"
                            textSize="text-[9px]"
                          />
                          <span className="font-semibold text-slate-700 truncate">
                            {uName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <form onSubmit={submit} className="space-y-1.5">
                <textarea
                  ref={modalTextareaRef}
                  autoFocus
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    postMode === "risky"
                      ? "Write comment for marking this farmer as Risky..."
                      : postMode === "weak"
                      ? "Write comment for marking as Weak to Nourish..."
                      : postMode === "clear"
                      ? statusInfo.isRisky
                        ? "Write comment why clearing Risky mark..."
                        : "Write comment why clearing Weak to Nourish mark..."
                      : "Write a new tracking message or @tag someone..."
                  }
                  className={`w-full resize-none rounded-lg border px-3 py-2 text-sm outline-none transition ${
                    postMode === "risky"
                      ? "border-red-400 bg-red-50/40 focus:border-red-600"
                      : postMode === "weak"
                      ? "border-teal-400 bg-teal-50/40 focus:border-teal-600"
                      : postMode === "clear"
                      ? "border-emerald-500 bg-emerald-50/60 focus:border-emerald-700"
                      : "border-slate-300 bg-white focus:border-emerald-500"
                  }`}
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Posting as <b className="text-slate-700">{userName}</b>
                  </span>
                  <button
                    type="submit"
                    disabled={saving || !text.trim()}
                    className={`cursor-pointer flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60 ${
                      postMode === "risky"
                        ? "bg-red-600 hover:bg-red-700"
                        : postMode === "weak"
                        ? "bg-teal-600 hover:bg-teal-700"
                        : postMode === "clear"
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    <Send size={12} />{" "}
                    {saving
                      ? "Sending..."
                      : postMode === "risky"
                      ? "Save Risky & Notify"
                      : postMode === "weak"
                      ? "Save Weak & Notify"
                      : postMode === "clear"
                      ? statusInfo.isRisky
                        ? "Clear Risky Mark"
                        : "Clear Weak Mark"
                      : "Save tracking"}
                  </button>
                </div>
              </form>
              <NoteThread
                notes={notes}
                initialLimit={10}
                currentUserId={userId}
                currentUserName={userName}
                isFullAccess={isFullAccess}
                onEditNote={onEditNote}
                getUserAvatar={getUserAvatar}
                onTagUser={handleModalTagUser}
              />
            </div>
          ) : (
            <table className="w-full border-collapse border border-slate-300 text-xs">
              <tbody>
                {detailRows.map(([k, v]) => (
                  <tr key={k}>
                    <td className="w-1/3 border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold">
                      {k}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Farmer Group Card (Minimal header + badge next to name + split buttons)   */
/* -------------------------------------------------------------------------- */

function FarmerTrackingGroupCard({
  farmer,
  notes,
  currentUserId,
  currentUserName,
  isFullAccess,
  getUserAvatar,
  onTagFromNote,
  onRetrack,
  onDetails,
  onViewMap,
  onEditNote,
}: {
  key?: string | number;
  farmer: any;
  notes: any[];
  currentUserId: string;
  currentUserName: string;
  isFullAccess: boolean;
  getUserAvatar: (userId?: string, userName?: string) => string | null;
  onTagFromNote: (farmer: any, targetUserName: string) => void;
  onRetrack: () => void;
  onDetails: () => void;
  onViewMap: () => void;
  onEditNote: (noteObj: any, newCleanText: string) => Promise<boolean>;
}) {
  const badge = getFarmerBadgeInfo(farmer);
  const statusInfo = getFarmerSpecialStatus(notes, farmer);

  return (
    <div
      id={`farmer-track-card-${farmer.id}`}
      className={`rounded-xl border bg-white p-3 sm:p-4 shadow-2xs transition ${
        statusInfo.isRisky
          ? "border-red-300"
          : statusInfo.isWeak
          ? "border-teal-300"
          : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Minimal Farmer Header */}
        <div className="flex flex-col justify-between gap-2.5 border-b border-slate-100 pb-2.5 lg:col-span-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-3">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={onDetails}
              className="cursor-pointer flex items-start gap-2.5 text-left min-w-0"
            >
              <span className="text-xl leading-none shrink-0 mt-0.5">
                {badge.emoji}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-slate-900 hover:text-emerald-700 hover:underline">
                    {farmer.farmer_name}
                  </span>

                  {statusInfo.isRisky && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-red-100 border border-red-200 px-1.5 py-px text-[9px] font-bold text-red-700">
                      ⚠️ Risky
                    </span>
                  )}

                  {statusInfo.isWeak && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-100 border border-teal-200 px-1.5 py-px text-[9px] font-bold text-teal-800">
                      🌱 Weak to Nourish
                    </span>
                  )}
                </div>

                <div className="truncate text-[11px] font-medium text-slate-500 mt-0.5">
                  {farmer.agents?.agent_name || "-"}
                </div>
              </div>
            </button>

            <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              {notes.length} msg{notes.length > 1 ? "s" : ""}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={onRetrack}
              className="cursor-pointer inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs transition"
            >
              <RotateCcw size={11} /> Retrack
            </button>

            <button
              type="button"
              onClick={onViewMap}
              disabled={!farmer.latitude || !farmer.longitude}
              className="cursor-pointer inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 disabled:opacity-40 transition"
            >
              <MapPin size={11} /> Map
            </button>
          </div>
        </div>

        {/* Tracking Messages Thread */}
        <div className="lg:col-span-8 min-w-0" id={`farmer-notes-${farmer.id}`}>
          <NoteThread
            notes={notes}
            initialLimit={10}
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            isFullAccess={isFullAccess}
            onEditNote={onEditNote}
            getUserAvatar={getUserAvatar}
            onTagUser={(targetUserName: string) =>
              onTagFromNote(farmer, targetUserName)
            }
          />
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main Page                                                                  */
/* -------------------------------------------------------------------------- */

/* Page-state cache (same pattern as DocTrackingPage): returning to this
   page reuses the last loaded data + access inputs + filter states with no
   loading spinner. No background refresh on a cache hit — data can be stale
   until the next full remount, same tradeoff as DocTracking. */
let cachedPageState: {
  initialized: boolean;
  userId: string;
  userName: string;
  assignedCategories: string[];
  assignedDistricts: string[];
  assignedUpazilas: string[];
  allUsers: any[];
  farmers: any[];
  trackings: any[];
  selDistrict: string;
  selUpazila: string;
  selCompany: string;
  selAgent: string;
  farmerQuery: string;
  statusTab: "all" | "risky" | "weak";
  isMultiDate: boolean;
  dateFrom: string;
  dateTo: string;
  logSearch: string;
  logUser: string;
  logDistrict: string;
  logUpazila: string;
} | null = null;

export default function FarmerTrackingPage() {
  const { role } = useAuth();
  if (role === "viewer") {
    return <div className="p-6 text-center text-slate-500">Access Denied</div>;
  }
  return <TrackingContent role={role} />;
}

function TrackingContent({ role }: { role: any }) {
  const isFullAccess = role === "super_admin" || role === "manager";
  // Permissions (src/utils/accessControl.ts): tracking notes cover ALL
  // categories, so there is NO category gate here — only ownership
  // (canEditRecord on user_id). View stays open to everyone.

  const [currentUserId, setCurrentUserId] = useState(
    cachedPageState?.userId || ""
  );
  const [currentUserName, setCurrentUserName] = useState(
    cachedPageState?.userName || "User"
  );
  const [, setAssignedCategories] = useState<string[]>(
    cachedPageState?.assignedCategories || []
  );
  const [allUsers, setAllUsers] = useState<any[]>(
    cachedPageState?.allUsers || []
  );
  const [farmers, setFarmers] = useState<any[]>(
    cachedPageState?.farmers || []
  );
  const [trackings, setTrackings] = useState<any[]>(
    cachedPageState?.trackings || []
  );
  const [loading, setLoading] = useState(!cachedPageState?.initialized);
  // Cache gate: state is seeded from the module cache, so nothing
  // renders until the cache is verified to belong to the signed-in
  // user (or a fresh load replaces it). Without this, a logout/login
  // in the same tab would show the previous user's page.
  const [cacheVerified, setCacheVerified] = useState(
    !cachedPageState?.initialized
  );
  const [toast, setToast] = useState("");

  // Collapsible "Track a Farmer" panel state
  const [trackOpen, setTrackOpen] = useState(false);
  const [selDistrict, setSelDistrict] = useState(
    cachedPageState?.selDistrict || ""
  );
  const [selUpazila, setSelUpazila] = useState(
    cachedPageState?.selUpazila || ""
  );
  const [selCompany, setSelCompany] = useState(
    cachedPageState?.selCompany || ""
  );
  const [selAgent, setSelAgent] = useState(cachedPageState?.selAgent || "");
  const [farmerQuery, setFarmerQuery] = useState(
    cachedPageState?.farmerQuery || ""
  );
  const [comboOpen, setComboOpen] = useState(false);
  const [pickedFarmer, setPickedFarmer] = useState<any>(null);
  const [noteText, setNoteText] = useState("");
  const [pickedMode, setPickedMode] = useState<
    "normal" | "risky" | "weak" | "clear"
  >("normal");
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showMentionList, setShowMentionList] = useState(false);
  const pickedTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Category Tabs: All Tracked vs Risky Farmer vs Weak to Nourish
  const [statusTab, setStatusTab] = useState<"all" | "risky" | "weak">(
    cachedPageState?.statusTab || "all"
  );

  // Tracking Log Filters (Default: no date selected)
  const [isMultiDate, setIsMultiDate] = useState(
    cachedPageState?.isMultiDate || false
  );
  const [dateFrom, setDateFrom] = useState(cachedPageState?.dateFrom || "");
  const [dateTo, setDateTo] = useState(cachedPageState?.dateTo || "");
  const [filterOpen, setFilterOpen] = useState(false);
  const [logSearch, setLogSearch] = useState(cachedPageState?.logSearch || "");
  const [logUser, setLogUser] = useState(cachedPageState?.logUser || "");
  const [logDistrict, setLogDistrict] = useState(
    cachedPageState?.logDistrict || ""
  );
  const [logUpazila, setLogUpazila] = useState(
    cachedPageState?.logUpazila || ""
  );
  const [visibleFarmersCount, setVisibleFarmersCount] = useState(20);

  // Modals
  const [modal, setModal] = useState<{
    farmer: any;
    tab: "track" | "details";
    tagUser?: string;
  } | null>(null);
  const [mapFarmer, setMapFarmer] = useState<any>(null);

  /* ----------------------------- data loading ----------------------------- */

  async function loadTrackings() {
    const pageSize = 1000;
    let from = 0;
    let all: any[] = [];
    while (true) {
      const { data, error } = await supabase
        .from("farmer_trackings")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1);
      if (error || !data) break;
      all = all.concat(data);
      if (data.length < pageSize) break;
      from += pageSize;
    }
    setTrackings(all);
    return all;
  }

  async function loadData(freshUser = false) {
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let uDistricts: string[] = [];
    let uUpazilas: string[] = [];
    let uCats: string[] = [];
    let uName = user?.email?.split("@")[0] || "Officer";

    if (user) {
      setCurrentUserId(user.id);
      // assigned_categories comes from the permissions migration;
      // fall back gracefully if the column is not there yet.
      let profile: any = null;
      {
        const { data, error } = await supabase
          .from("users")
          .select("full_name, email, role, districts, upazilas, assigned_categories")
          .eq("id", user.id)
          .single();
        if (!error && data) {
          profile = data;
        } else {
          const retry = await supabase
            .from("users")
            .select("full_name, email, role, districts, upazilas")
            .eq("id", user.id)
            .single();
          profile = retry.data || null;
        }
      }
      if (profile) {
        uName = profile.full_name || profile.email || uName;
        uDistricts = parseList(profile.districts);
        uUpazilas = parseList(profile.upazilas);
        uCats = parseList(profile.assigned_categories);
        setAssignedCategories(uCats);
      }
    }
    setCurrentUserName(uName);

    const [farmerData, { data: usersList }] = await Promise.all([
      getFarmers(),
      supabase.from("users").select("id, full_name, email, avatar_url"),
    ]);

    if (usersList) setAllUsers(usersList);

    const rawFarmers = farmerData || [];
    const allowed = isFullAccess
      ? rawFarmers
      : rawFarmers.filter((f: any) => {
          const matchUpa =
            uUpazilas.length === 0 || uUpazilas.includes(f.upazila);
          const matchDist =
            uDistricts.length === 0 || uDistricts.includes(f.district);
          return matchUpa && matchDist;
        });
    setFarmers(allowed);

    const ds = uniqSorted(allowed.map((f: any) => f.district));
    let finalSelDistrict = freshUser ? "" : selDistrict;
    let finalSelUpazila = freshUser ? "" : selUpazila;
    if (ds.length === 1) {
      finalSelDistrict = ds[0];
      setSelDistrict(ds[0]);
      const us = uniqSorted(allowed.map((f: any) => f.upazila));
      if (us.length === 1) {
        finalSelUpazila = us[0];
        setSelUpazila(us[0]);
      }
    }

    const loadedTrackings = await loadTrackings();

    cachedPageState = {
      initialized: true,
      userId: user?.id || "",
      userName: uName,
      assignedCategories: uCats,
      assignedDistricts: uDistricts,
      assignedUpazilas: uUpazilas,
      allUsers: usersList || [],
      farmers: allowed,
      trackings: loadedTrackings,
      selDistrict: finalSelDistrict,
      selUpazila: finalSelUpazila,
      selCompany: freshUser ? "" : selCompany,
      selAgent: freshUser ? "" : selAgent,
      farmerQuery: freshUser ? "" : farmerQuery,
      statusTab: freshUser ? "all" : statusTab,
      isMultiDate: freshUser ? false : isMultiDate,
      dateFrom: freshUser ? "" : dateFrom,
      dateTo: freshUser ? "" : dateTo,
      logSearch: freshUser ? "" : logSearch,
      logUser: freshUser ? "" : logUser,
      logDistrict: freshUser ? "" : logDistrict,
      logUpazila: freshUser ? "" : logUpazila,
    };
    setLoading(false);
    setCacheVerified(true);
  }

  useEffect(() => {
    if (cachedPageState?.initialized) {
      // The module cache survives a logout/login in the same tab — never
      // serve another user's cached page. Without this check the new
      // user kept the previous user's farmer list, and new tracking
      // notes were saved under the previous user's id and name.
      (async () => {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user;
        if (
          !user ||
          String(cachedPageState?.userId || "") !== String(user.id)
        ) {
          cachedPageState = null;
          setSelDistrict("");
          setSelUpazila("");
          setSelCompany("");
          setSelAgent("");
          setFarmerQuery("");
          setStatusTab("all");
          setIsMultiDate(false);
          setDateFrom("");
          setDateTo("");
          setLogSearch("");
          setLogUser("");
          setLogDistrict("");
          setLogUpazila("");
          loadData(true);
        } else {
          setCacheVerified(true);
        }
      })();
      return;
    }
    loadData();
  }, [role]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  function getUserAvatar(userId?: string, userName?: string): string | null {
    const found = allUsers.find(
      (u) =>
        (userId && String(u.id) === String(userId)) ||
        (userName &&
          String(u.full_name || "")
            .trim()
            .toLowerCase() === String(userName).trim().toLowerCase())
    );
    return found?.avatar_url || null;
  }

  function handlePickedTagUser(targetName: string) {
    if (!targetName) return;
    const token = `@[${targetName.trim()}] `;
    setNoteText((prev) =>
      prev.includes(token.trim()) ? prev : `${token}${prev}`
    );
    setShowMentionList(false);
    setTimeout(() => pickedTextareaRef.current?.focus(), 40);
  }

  function handleTagFromGroupCard(farmer: any, targetUserName: string) {
    setPickedFarmer(farmer);
    setFarmerQuery(farmer.farmer_name || "");
    setComboOpen(false);
    setPickedMode("normal");
    setTrackOpen(true);
    const token = `@[${targetUserName.trim()}] `;
    setNoteText((prev) =>
      prev.includes(token.trim()) ? prev : `${token}${prev}`
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => pickedTextareaRef.current?.focus(), 180);
  }

  /* ------------------------------ derived data ---------------------------- */

  const farmerMap = useMemo(() => {
    const m = new Map<string, any>();
    farmers.forEach((f) => m.set(String(f.id), f));
    return m;
  }, [farmers]);

  const notesByFarmer = useMemo(() => {
    const m = new Map<string, any[]>();
    trackings.forEach((t) => {
      const k = String(t.farmer_id);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(t);
    });
    return m;
  }, [trackings]);

  // Compute Risky & Weak to Nourish status per farmer
  const statusByFarmer = useMemo(() => {
    const m = new Map<
      string,
      { isRisky: boolean; isWeak: boolean; riskyNote: any; weakNote: any }
    >();
    farmers.forEach((f) => {
      const notes = notesByFarmer.get(String(f.id)) || [];
      m.set(String(f.id), getFarmerSpecialStatus(notes, f));
    });
    return m;
  }, [farmers, notesByFarmer]);

  const riskyTotalCount = useMemo(() => {
    let c = 0;
    statusByFarmer.forEach((st) => {
      if (st.isRisky) c++;
    });
    return c;
  }, [statusByFarmer]);

  const weakTotalCount = useMemo(() => {
    let c = 0;
    statusByFarmer.forEach((st) => {
      if (st.isWeak) c++;
    });
    return c;
  }, [statusByFarmer]);

  const selDistricts = useMemo(
    () => uniqSorted(farmers.map((f) => f.district)),
    [farmers]
  );
  const selUpazilas = useMemo(
    () =>
      uniqSorted(
        farmers
          .filter((f) => !selDistrict || f.district === selDistrict)
          .map((f) => f.upazila)
      ),
    [farmers, selDistrict]
  );
  const baseByArea = useMemo(
    () =>
      farmers.filter(
        (f) =>
          (!selDistrict || f.district === selDistrict) &&
          (!selUpazila || f.upazila === selUpazila)
      ),
    [farmers, selDistrict, selUpazila]
  );
  const companyOptions = useMemo(() => {
    const m = new Map<string, string>();
    baseByArea.forEach((f) => {
      if (f.company_id)
        m.set(String(f.company_id), f.companies?.company_name || "Company");
    });
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [baseByArea]);
  const baseByCompany = useMemo(
    () =>
      baseByArea.filter(
        (f) => !selCompany || String(f.company_id) === selCompany
      ),
    [baseByArea, selCompany]
  );
  const agentOptions = useMemo(() => {
    const m = new Map<string, string>();
    baseByCompany.forEach((f) => {
      if (f.agent_id)
        m.set(String(f.agent_id), f.agents?.agent_name || "Unnamed agent");
    });
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [baseByCompany]);
  const farmerChoices = useMemo(() => {
    const q = farmerQuery.trim().toLowerCase();
    return baseByCompany
      .filter((f) => !selAgent || String(f.agent_id) === selAgent)
      .filter(
        (f) =>
          !q ||
          (f.farmer_name || "").toLowerCase().includes(q) ||
          (f.mobile || "").includes(q) ||
          (f.village || "").toLowerCase().includes(q)
      )
      .sort((a, b) =>
        (a.farmer_name || "").localeCompare(b.farmer_name || "")
      );
  }, [baseByCompany, selAgent, farmerQuery]);

  const trackedUsers = useMemo(() => {
    const s = new Set<string>();
    trackings.forEach((t) => {
      if (farmerMap.has(String(t.farmer_id)) && t.user_name) {
        s.add(t.user_name);
      }
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [trackings, farmerMap]);

  const logUpazilas = useMemo(
    () =>
      uniqSorted(
        farmers
          .filter((f) => !logDistrict || f.district === logDistrict)
          .map((f) => f.upazila)
      ),
    [farmers, logDistrict]
  );

  // Group filtered messages per farmer; supports All / Risky / Weak to Nourish tabs
  const logGroups = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const groups = new Map<string, { farmer: any; notes: any[] }>();

    for (const t of trackings) {
      const key = String(t.farmer_id);
      const f = farmerMap.get(key);
      if (!f) continue;

      const st = statusByFarmer.get(key);
      if (statusTab === "risky" && !st?.isRisky) continue;
      if (statusTab === "weak" && !st?.isWeak) continue;

      if (isMultiDate) {
        const ymd = toYmd(t.created_at);
        if (dateFrom && ymd < dateFrom) continue;
        if (dateTo && ymd > dateTo) continue;
      } else if (dateFrom) {
        if (toYmd(t.created_at) !== dateFrom) continue;
      }

      if (logUser && t.user_name !== logUser) continue;
      if (logDistrict && f.district !== logDistrict) continue;
      if (logUpazila && f.upazila !== logUpazila) continue;

      if (
        q &&
        !(
          (f.farmer_name || "").toLowerCase().includes(q) ||
          (f.mobile || "").includes(q) ||
          (f.village || "").toLowerCase().includes(q) ||
          (t.note || "").toLowerCase().includes(q) ||
          (t.user_name || "").toLowerCase().includes(q)
        )
      ) {
        continue;
      }

      if (!groups.has(key)) {
        groups.set(key, { farmer: f, notes: [t] });
      } else {
        groups.get(key)!.notes.push(t);
      }
    }

    return Array.from(groups.values());
  }, [
    trackings,
    farmerMap,
    statusByFarmer,
    statusTab,
    isMultiDate,
    dateFrom,
    dateTo,
    logSearch,
    logUser,
    logDistrict,
    logUpazila,
  ]);

  useEffect(() => {
    setVisibleFarmersCount(20);
  }, [
    statusTab,
    isMultiDate,
    dateFrom,
    dateTo,
    logSearch,
    logUser,
    logDistrict,
    logUpazila,
  ]);

  /* -------------------------------- actions ------------------------------- */

  async function saveNote(farmer: any, text: string): Promise<boolean> {
    const note = text.trim();
    if (!note) return false;
    const { data, error } = await supabase
      .from("farmer_trackings")
      .insert([
        {
          farmer_id: farmer.id,
          note,
          user_id: currentUserId || null,
          user_name: currentUserName,
        },
      ])
      .select()
      .single();
    if (error) {
      alert(error.message || "Failed to save tracking.");
      return false;
    }
    if (data) setTrackings((prev) => [data, ...prev]);
    else await loadTrackings();
    setToast(`Tracking saved for ${farmer.farmer_name}`);
    return true;
  }

  async function updateNote(
    noteObj: any,
    newCleanText: string
  ): Promise<boolean> {
    const clean = newCleanText.trim();
    if (!clean) return false;
    // Ownership guard (no category gate — tracking covers all
    // categories). Old notes with no user_id are editable by area
    // officers; the save stamps user_id = current user (rule 2).
    const ownsNote =
      canEditRecord(role, noteObj.user_id, currentUserId) ||
      (noteObj.user_name &&
        currentUserName &&
        noteObj.user_name === currentUserName);
    if (!ownsNote) {
      alert("You can only edit messages you added.");
      return false;
    }

    const meta = parseNoteMeta(noteObj.note);
    const prefix =
      meta.type === "risky"
        ? `${RISKY_PREFIX} `
        : meta.type === "weak"
        ? `${WEAK_PREFIX} `
        : meta.type === "resolved"
        ? `${RESOLVED_PREFIX} `
        : "";
    const finalNote = `${prefix}${clean}`;

    // Ownership (rule 2): stamp user_id on first edit of an old note
    // that has none, so the next edit is creator-only.
    const noteUpdate: Record<string, any> = { note: finalNote };
    if (!noteObj.user_id && currentUserId) noteUpdate.user_id = currentUserId;
    const { error } = await supabase
      .from("farmer_trackings")
      .update(noteUpdate)
      .eq("id", noteObj.id);

    if (error) {
      alert(error.message || "Failed to update message.");
      return false;
    }

    setTrackings((prev) =>
      prev.map((item) =>
        item.id === noteObj.id
          ? {
              ...item,
              note: finalNote,
              user_id: item.user_id || currentUserId,
            }
          : item
      )
    );
    setToast("Message updated");
    return true;
  }

  async function handleSavePicked() {
    if (!pickedFarmer || !noteText.trim() || saving) return;
    setSaving(true);
    try {
      const prefix =
        pickedMode === "risky"
          ? `${RISKY_PREFIX} `
          : pickedMode === "weak"
          ? `${WEAK_PREFIX} `
          : pickedMode === "clear"
          ? `${RESOLVED_PREFIX} `
          : "";
      const ok = await saveNote(pickedFarmer, `${prefix}${noteText.trim()}`);
      if (ok) {
        setNoteText("");
        setPickedMode("normal");
        setPickedFarmer(null);
        setFarmerQuery("");
        setTrackOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }

  function pickFarmer(f: any) {
    setPickedFarmer(f);
    setFarmerQuery(f.farmer_name || "");
    setComboOpen(false);
    setNoteText("");
    setPickedMode("normal");
    setShowPicker(false);
    setTrackOpen(true);
  }

  function clearPicked() {
    setPickedFarmer(null);
    setFarmerQuery("");
    setNoteText("");
    setPickedMode("normal");
  }

  function resetLogFilters() {
    setStatusTab("all");
    setIsMultiDate(false);
    setDateFrom("");
    setDateTo("");
    setLogSearch("");
    setLogUser("");
    setLogDistrict("");
    setLogUpazila("");
  }

  function openMap(f: any) {
    if (!f.latitude || !f.longitude) {
      alert("No map coordinates saved for this farmer.");
      return;
    }
    setMapFarmer(f);
  }

  const pickedNotes = pickedFarmer
    ? notesByFarmer.get(String(pickedFarmer.id)) || []
    : [];
  const pickedStatus = pickedFarmer
    ? getFarmerSpecialStatus(pickedNotes, pickedFarmer)
    : { isRisky: false, isWeak: false, riskyNote: null, weakNote: null };
  const lastPicked = pickedNotes[0];
  const modalNotes = modal
    ? notesByFarmer.get(String(modal.farmer.id)) || []
    : [];
  const pickedBadge = pickedFarmer ? getFarmerBadgeInfo(pickedFarmer) : null;
  const hasLogFilter =
    statusTab !== "all" ||
    isMultiDate ||
    dateFrom ||
    dateTo ||
    logSearch ||
    logUser ||
    logDistrict ||
    logUpazila;

  const [searchParams, setSearchParams] = useSearchParams();

  // Realtime subscription on FarmerTrackingPage
  useEffect(() => {
    const ch = supabase
      .channel("page_live_farmer_trackings")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "farmer_trackings" },
        () => {
          loadTrackings();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  // Auto-scroll and highlight when navigated from Notification
  useEffect(() => {
    if (loading) return;
    const focusFarmerId = searchParams.get("focus");
    const focusNoteId = searchParams.get("note");
    if (!focusFarmerId && !focusNoteId) return;

    setTrackOpen(false);

    const idx = logGroups.findIndex(
      (g) => String(g.farmer.id) === String(focusFarmerId)
    );
    if (idx >= visibleFarmersCount) {
      setVisibleFarmersCount(idx + 5);
    }

    const timer = setTimeout(() => {
      const noteEl = focusNoteId
        ? document.getElementById(`track-note-${focusNoteId}`)
        : null;
      const cardEl = focusFarmerId
        ? document.getElementById(`farmer-track-card-${focusFarmerId}`)
        : null;
      const target = noteEl || cardEl;

      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("ring-2", "ring-emerald-500", "bg-amber-50");
        setTimeout(() => {
          target.classList.remove("ring-2", "ring-emerald-500", "bg-amber-50");
        }, 3000);
      }

      searchParams.delete("focus");
      searchParams.delete("note");
      setSearchParams(searchParams, { replace: true });
    }, 200);

    return () => clearTimeout(timer);
  }, [loading, logGroups, searchParams]);

  /* --------------------------------- render ------------------------------- */

  if (!cacheVerified) {
    return <div className="p-6 text-center text-slate-500">Loading...</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-3 p-2.5 sm:p-4">
      {/* ---------------- 1. SMOOTH ANIMATED TRACK A FARMER SECTION -------------- */}
      <section
        className={`relative z-30 rounded-xl border bg-white transition-all duration-300 ${
          trackOpen
            ? "border-emerald-500/80 shadow-lg ring-2 ring-emerald-500/15"
            : "border-slate-200 shadow-2xs"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTrackOpen((o) => !o)}
              className={`cursor-pointer inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold shadow-xs transition-all duration-300 ${
                trackOpen
                  ? "bg-slate-800 text-white"
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
              }`}
            >
              <Plus
                size={14}
                className={`transition-transform duration-300 ${
                  trackOpen ? "rotate-45" : "rotate-0"
                }`}
              />
              <span>{trackOpen ? "Close Tracking Form" : "Track a Farmer"}</span>
              <ChevronDown
                size={14}
                className={`transition-transform duration-300 ${
                  trackOpen ? "rotate-180" : "rotate-0"
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 px-3 py-2 text-xs font-bold text-blue-700 transition"
            >
              <MapPin size={13} /> Pick from Map
            </button>
          </div>

          {pickedFarmer && !trackOpen && (
            <button
              type="button"
              onClick={() => setTrackOpen(true)}
              className="cursor-pointer text-xs font-semibold text-emerald-700 hover:underline animate-pulse"
            >
              Selected: {pickedFarmer.farmer_name} (Click to open)
            </button>
          )}
        </div>

        {/* Smooth Expand / Collapse Animation Wrapper */}
        <div
          className={`grid transition-all duration-300 ease-in-out ${
            trackOpen
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div
            className={
              comboOpen || showMentionList
                ? "overflow-visible"
                : "overflow-hidden"
            }
          >
            <div className="border-t border-slate-100 bg-slate-50/40 p-3 sm:p-4 space-y-3 rounded-b-xl">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                <div>
                  <label className={labelCls}>District</label>
                  <select
                    className={selectCls}
                    value={selDistrict}
                    onChange={(e) => {
                      setSelDistrict(e.target.value);
                      setSelUpazila("");
                      setSelCompany("");
                      setSelAgent("");
                    }}
                  >
                    <option value="">All</option>
                    {selDistricts.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Upazila</label>
                  <select
                    className={selectCls}
                    value={selUpazila}
                    onChange={(e) => {
                      setSelUpazila(e.target.value);
                      setSelCompany("");
                      setSelAgent("");
                    }}
                  >
                    <option value="">All</option>
                    {selUpazilas.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Company</label>
                  <select
                    className={selectCls}
                    value={selCompany}
                    onChange={(e) => {
                      setSelCompany(e.target.value);
                      setSelAgent("");
                    }}
                  >
                    <option value="">All</option>
                    {companyOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Agent</label>
                  <select
                    className={selectCls}
                    value={selAgent}
                    onChange={(e) => setSelAgent(e.target.value)}
                  >
                    <option value="">All</option>
                    {agentOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="relative col-span-2 sm:col-span-3 md:col-span-1">
                  <label className={labelCls}>
                    Farmer ({farmerChoices.length})
                  </label>
                  <div className="relative">
                    <Search
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      value={farmerQuery}
                      onChange={(e) => {
                        setFarmerQuery(e.target.value);
                        setComboOpen(true);
                      }}
                      onFocus={() => setComboOpen(true)}
                      onBlur={() => setTimeout(() => setComboOpen(false), 180)}
                      placeholder="Search name, mobile, village..."
                      className={`${selectCls} pl-7`}
                    />
                  </div>
                  {comboOpen && (
                    <div className="absolute right-0 left-0 top-full z-[100] mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-2xl">
                      {farmerChoices.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-400">
                          No farmers match these filters.
                        </div>
                      ) : (
                        farmerChoices.slice(0, 40).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              pickFarmer(f);
                            }}
                            className="cursor-pointer flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left hover:bg-emerald-50 transition"
                          >
                            <span className="text-lg leading-none">
                              {getFarmerBadgeInfo(f).emoji}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-slate-900">
                                {f.farmer_name}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">
                                {[f.mobile, f.village, f.companies?.company_name]
                                  .filter(Boolean)
                                  .join(", ")}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {pickedFarmer && (
                <div className="grid gap-3 md:grid-cols-5 pt-1 transition-all duration-300">
                  <div className="rounded-lg border border-slate-200 bg-white p-3 md:col-span-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="text-2xl leading-none">
                          {pickedBadge?.emoji}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-slate-900">
                              {pickedFarmer.farmer_name}
                            </span>
                            {pickedStatus.isRisky && (
                              <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                ⚠️ Risky
                              </span>
                            )}
                            {pickedStatus.isWeak && (
                              <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                🌱 Weak to Nourish
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {pickedBadge?.label}
                            {pickedNotes.length > 0 &&
                              `, tracked ${pickedNotes.length} time${
                                pickedNotes.length > 1 ? "s" : ""
                              }`}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={clearPicked}
                        title="Clear"
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <FarmerInfoGrid farmer={pickedFarmer} />
                    {lastPicked && (
                      <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900">
                        <span className="font-semibold">Last tracking:</span>{" "}
                        {parseNoteMeta(lastPicked.note).cleanText.length > 90
                          ? parseNoteMeta(lastPicked.note).cleanText.slice(0, 90) +
                            "..."
                          : parseNoteMeta(lastPicked.note).cleanText}{" "}
                        <span className="text-emerald-700">
                          ({lastPicked.user_name},{" "}
                          {timeAgo(lastPicked.created_at)})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col md:col-span-2 relative">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <label className="text-[11px] font-semibold text-slate-500">
                        Tracking message *
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setShowMentionList((v) => !v)}
                          className="cursor-pointer inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 transition"
                        >
                          <AtSign size={10} /> Tag User
                        </button>
                        {isNourishFarmer(pickedFarmer) ? (
                          pickedStatus.isRisky ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPickedMode(
                                  pickedMode === "clear" ? "normal" : "clear"
                                )
                              }
                              className={`cursor-pointer inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                                pickedMode === "clear"
                                  ? "bg-emerald-600 text-white"
                                  : "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              }`}
                            >
                              <UserCheck size={10} /> Clear Risky Mark
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPickedMode(
                                  pickedMode === "risky" ? "normal" : "risky"
                                )
                              }
                              className={`cursor-pointer inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                                pickedMode === "risky"
                                  ? "bg-red-600 text-white"
                                  : "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                              }`}
                            >
                              ⚠️ Mark Risky
                            </button>
                          )
                        ) : pickedStatus.isWeak ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPickedMode(
                                pickedMode === "clear" ? "normal" : "clear"
                              )
                            }
                            className={`cursor-pointer inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                              pickedMode === "clear"
                                ? "bg-emerald-600 text-white"
                                : "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            }`}
                          >
                            <UserCheck size={10} /> Clear Weak Mark
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setPickedMode(
                                pickedMode === "weak" ? "normal" : "weak"
                              )
                            }
                            className={`cursor-pointer inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition ${
                              pickedMode === "weak"
                                ? "bg-teal-600 text-white"
                                : "border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                            }`}
                          >
                            🌱 Weak to Nourish
                          </button>
                        )}
                      </div>
                    </div>

                    {showMentionList && (
                      <div className="absolute right-0 top-7 z-40 w-56 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl space-y-0.5">
                        {allUsers.map((u: any) => {
                          const uName =
                            u.full_name || u.email?.split("@")[0] || "Officer";
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => handlePickedTagUser(uName)}
                              className="cursor-pointer w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-blue-50 rounded-lg transition"
                            >
                              <UserAvatar
                                name={uName}
                                avatarUrl={u.avatar_url}
                                size="w-5 h-5"
                                textSize="text-[9px]"
                              />
                              <span className="font-semibold text-slate-700 truncate">
                                {uName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <textarea
                      ref={pickedTextareaRef}
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder={
                        pickedMode === "risky"
                          ? "Write comment why this farmer is Risky..."
                          : pickedMode === "weak"
                          ? "Write comment why Weak to Nourish..."
                          : pickedMode === "clear"
                          ? pickedStatus.isRisky
                            ? "Write comment why clearing Risky mark (e.g. dues cleared / issue resolved)..."
                            : "Write comment why clearing Weak to Nourish mark..."
                          : "Write tracking message or @tag someone..."
                      }
                      className={`min-h-[115px] flex-1 resize-none rounded-lg border px-3 py-2 text-sm outline-none transition ${
                        pickedMode === "risky"
                          ? "border-red-400 bg-red-50/40 focus:border-red-600"
                          : pickedMode === "weak"
                          ? "border-teal-400 bg-teal-50/40 focus:border-teal-600"
                          : pickedMode === "clear"
                          ? "border-emerald-500 bg-emerald-50/60 focus:border-emerald-700"
                          : "border-slate-300 bg-white focus:border-emerald-500"
                      }`}
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        By <b className="text-slate-700">{currentUserName}</b>
                      </span>
                      <button
                        onClick={handleSavePicked}
                        disabled={saving || !noteText.trim()}
                        className={`cursor-pointer flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold text-white disabled:opacity-60 ${
                          pickedMode === "risky"
                            ? "bg-red-600 hover:bg-red-700"
                            : pickedMode === "weak"
                            ? "bg-teal-600 hover:bg-teal-700"
                            : pickedMode === "clear"
                            ? "bg-emerald-600 hover:bg-emerald-700"
                            : "bg-emerald-600 hover:bg-emerald-700"
                        }`}
                      >
                        <Send size={12} />{" "}
                        {saving
                          ? "Saving..."
                          : pickedMode === "risky"
                          ? "Save Risky & Notify"
                          : pickedMode === "weak"
                          ? "Save Weak & Notify"
                          : pickedMode === "clear"
                          ? pickedStatus.isRisky
                            ? "Clear Risky Mark"
                            : "Clear Weak Mark"
                          : "Save Tracking"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Visual Pill Banner when Tracking Form is open */}
      <div
        className={`grid transition-all duration-300 ease-in-out ${
          trackOpen
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0 pointer-events-none"
        }`}
      >
        <div className="overflow-hidden">
          <div className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-100/80 px-4 py-2.5 text-xs text-slate-600">
            <span>
              📋 Tracking list ({logGroups.length} farmers) is minimized..
            </span>
            <button
              type="button"
              onClick={() => setTrackOpen(false)}
              className="cursor-pointer font-bold text-emerald-700 hover:underline shrink-0 ml-2"
            >
              Show Messages ▾
            </button>
          </div>
        </div>
      </div>

      {/* ---------------- 2. SMOOTH ANIMATED FILTERS & MESSAGES SECTION -------------- */}
      <div
        className={`grid transition-all duration-300 ease-in-out ${
          !trackOpen
            ? "grid-rows-[1fr] opacity-100 translate-y-0"
            : "grid-rows-[0fr] opacity-0 -translate-y-2 pointer-events-none"
        }`}
      >
        <div className="overflow-hidden">
          <section className="space-y-3 pt-0.5">
            {/* Filter Toggle Button — mobile only; PC te filter ager motoi khola thakbe */}
            <div className="flex items-center justify-between gap-2 md:justify-end">
              <button
                type="button"
                onClick={() => setFilterOpen((o) => !o)}
                className={`cursor-pointer relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold shadow-xs transition-all duration-300 md:hidden ${
                  filterOpen
                    ? "bg-slate-800 text-white"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white"
                }`}
              >
                <Filter size={13} />
                <span>Filter</span>
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-300 ${
                    filterOpen ? "rotate-180" : "rotate-0"
                  }`}
                />
                {hasLogFilter && (
                  <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
                )}
              </button>
              <span className="text-[11px] font-semibold text-slate-500">
                {logGroups.length} farmer{logGroups.length === 1 ? "" : "s"}
              </span>
            </div>

            {/* Animated Filter Panel — mobile e collapse hoy, PC te (md+) sobsomoy khola */}
            <div
              className={`grid transition-all duration-300 ease-in-out md:grid-rows-[1fr] md:opacity-100 md:translate-y-0 md:pointer-events-auto ${
                filterOpen
                  ? "grid-rows-[1fr] opacity-100 translate-y-0"
                  : "grid-rows-[0fr] opacity-0 -translate-y-1 pointer-events-none"
              }`}
            >
              <div className="overflow-hidden">
            {/* Compact Filter Bar */}
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs space-y-2.5">
              {/* Status Pill Tabs: All Tracked / Risky Farmer / Weak to Nourish */}
              <div className="flex flex-nowrap gap-1.5 rounded-xl bg-slate-100 p-1 w-full overflow-hidden">
                <button
                  type="button"
                  onClick={() => setStatusTab("all")}
                  className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-bold transition-all duration-300 ${
                    statusTab === "all"
                      ? "bg-white text-slate-900 shadow-2xs shrink-0"
                      : "text-slate-600 hover:text-slate-900 flex-1 min-w-0"
                  }`}
                >
                  <span
                    className={`whitespace-nowrap ${
                      statusTab === "all" ? "" : "truncate"
                    }`}
                  >
                    All Tracked
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusTab("risky")}
                  className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-bold transition-all duration-300 ${
                    statusTab === "risky"
                      ? "bg-red-600 text-white shadow-2xs shrink-0"
                      : "text-red-700 hover:bg-red-50 flex-1 min-w-0"
                  }`}
                >
                  <AlertTriangle size={12} className="shrink-0" />
                  <span
                    className={`whitespace-nowrap ${
                      statusTab === "risky" ? "" : "truncate"
                    }`}
                  >
                    Risky Farmer
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-px text-[10px] shrink-0 ${
                      statusTab === "risky"
                        ? "bg-red-700 text-white"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {riskyTotalCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusTab("weak")}
                  className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-bold transition-all duration-300 ${
                    statusTab === "weak"
                      ? "bg-teal-600 text-white shadow-2xs shrink-0"
                      : "text-teal-800 hover:bg-teal-50 flex-1 min-w-0"
                  }`}
                >
                  <Sprout size={12} className="shrink-0" />
                  <span
                    className={`whitespace-nowrap ${
                      statusTab === "weak" ? "" : "truncate"
                    }`}
                  >
                    Weak to Nourish
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-px text-[10px] shrink-0 ${
                      statusTab === "weak"
                        ? "bg-teal-700 text-white"
                        : "bg-teal-100 text-teal-800"
                    }`}
                  >
                    {weakTotalCount}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!isMultiDate ? (
                      <div className="flex items-center border border-slate-300 rounded-lg px-2 py-1 bg-white overflow-hidden">
                        <span className="text-[10px] font-semibold text-slate-400 mr-1.5 shrink-0">
                          Date:
                        </span>
                        <input
                          type="date"
                          value={dateFrom}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDateFrom(val);
                            setDateTo(val);
                          }}
                          className="min-w-0 text-xs outline-none bg-transparent text-slate-700"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <div className="flex items-center border border-slate-300 rounded-lg px-2 py-1 bg-white overflow-hidden">
                          <span className="text-[10px] font-semibold text-slate-400 mr-1.5 shrink-0">
                            From:
                          </span>
                          <input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            className="min-w-0 text-xs outline-none bg-transparent text-slate-700"
                          />
                        </div>
                        <span className="text-xs text-slate-400">to</span>
                        <div className="flex items-center border border-slate-300 rounded-lg px-2 py-1 bg-white overflow-hidden">
                          <span className="text-[10px] font-semibold text-slate-400 mr-1.5 shrink-0">
                            To:
                          </span>
                          <input
                            type="date"
                            value={dateTo}
                            min={dateFrom || undefined}
                            onChange={(e) => setDateTo(e.target.value)}
                            className="min-w-0 text-xs outline-none bg-transparent text-slate-700"
                          />
                        </div>
                      </div>
                    )}

                    <label
                      title="Select multiple dates (From - To)"
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[10px] sm:text-[11px] font-semibold text-slate-700 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={isMultiDate}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsMultiDate(checked);
                          if (!checked) {
                            const single = dateFrom || dateTo || "";
                            setDateFrom(single);
                            setDateTo(single);
                          }
                        }}
                        className="w-3.5 h-3.5 accent-emerald-600"
                      />
                      <span>Multi</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {hasLogFilter && (
                    <button
                      type="button"
                      onClick={resetLogFilters}
                      className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <RotateCcw size={12} /> Reset
                    </button>
                  )}
                </div>
              </div>

              {/* Search, User, District, Upazila Grid */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="relative col-span-2 sm:col-span-1">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Farmer, mobile, message..."
                    className={`${selectCls} pl-7`}
                  />
                </div>

                <div className="relative">
                  <User
                    size={12}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <select
                    className={`${selectCls} pl-7`}
                    value={logUser}
                    onChange={(e) => setLogUser(e.target.value)}
                  >
                    <option value="">All Users</option>
                    {trackedUsers.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  className={selectCls}
                  value={logDistrict}
                  onChange={(e) => {
                    setLogDistrict(e.target.value);
                    setLogUpazila("");
                  }}
                >
                  <option value="">All Districts</option>
                  {selDistricts.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>

                <select
                  className={selectCls}
                  value={logUpazila}
                  onChange={(e) => setLogUpazila(e.target.value)}
                >
                  <option value="">All Upazilas</option>
                  {logUpazilas.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </div>
            </div>
              </div>
            </div>

            {/* Farmer-wise Message Cards */}
            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                Loading tracking messages...
              </div>
            ) : logGroups.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                {statusTab === "risky"
                  ? "No Risky Farmers found."
                  : statusTab === "weak"
                  ? "No 'Weak to Nourish' farmers found."
                  : hasLogFilter
                  ? "No tracking messages match your filters."
                  : "No tracking messages yet. Tap 'Track a Farmer' above to add one."}
              </div>
            ) : (
              <div className="space-y-2.5">
                {logGroups
                  .slice(0, visibleFarmersCount)
                  .map(({ farmer, notes }) => (
                    <FarmerTrackingGroupCard
                      key={farmer.id}
                      farmer={farmer}
                      notes={notes}
                      currentUserId={currentUserId}
                      currentUserName={currentUserName}
                      isFullAccess={isFullAccess}
                      getUserAvatar={getUserAvatar}
                      onTagFromNote={handleTagFromGroupCard}
                      onRetrack={() => setModal({ farmer, tab: "track" })}
                      onDetails={() => setModal({ farmer, tab: "details" })}
                      onViewMap={() => openMap(farmer)}
                      onEditNote={updateNote}
                    />
                  ))}

                {logGroups.length > visibleFarmersCount && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleFarmersCount((c) => c + 20)}
                      className="cursor-pointer rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-5 py-2 text-xs font-bold text-slate-700 shadow-2xs"
                    >
                      Load more farmers ({logGroups.length - visibleFarmersCount}{" "}
                      remaining)
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* -------------------------------- modals ---------------------------- */}
      {showPicker && (
        <MapPickerModal
          farmers={farmers}
          initDistrict={selDistrict}
          initUpazila={selUpazila}
          initAgent={selAgent}
          onPick={pickFarmer}
          onClose={() => setShowPicker(false)}
        />
      )}

      {modal && (
        <FarmerModal
          key={`${modal.farmer.id}-${modal.tab}-${modal.tagUser || ""}`}
          farmer={modal.farmer}
          notes={modalNotes}
          initialTab={modal.tab}
          initialTagUser={modal.tagUser}
          userId={currentUserId}
          userName={currentUserName}
          isFullAccess={isFullAccess}
          allUsers={allUsers}
          getUserAvatar={getUserAvatar}
          onSave={saveNote}
          onEditNote={updateNote}
          onViewMap={openMap}
          onClose={() => setModal(null)}
        />
      )}

      {mapFarmer && (
        <FarmerMapModal
          farmer={mapFarmer}
          onClose={() => setMapFarmer(null)}
          onDetails={() => {
            setModal({ farmer: mapFarmer, tab: "details" });
            setMapFarmer(null);
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-[3000] flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <CheckCircle2 size={14} className="text-emerald-400" /> {toast}
        </div>
      )}
    </div>
  );
}
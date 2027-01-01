import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase, rxSupabase } from "../../lib/supabase";
import { useAuth } from "../../context/AuthContext";
import SearchableSelect from "../../components/common/SearchableSelect";
import { isManagerOrAdmin } from "../../utils/accessControl";
import { FaCapsules, FaSearch } from "react-icons/fa";

// Medicine Info — Medex-style medicine database for Smart Team.
// Search by trade name / generic name / company, open a detail view
// (summary card + ingredients / indications / dose sections), jump to
// alternate brands (same generic) or the company's full list, and
// prescribe straight from the detail view. Medicine add/edit/delete
// is manager / super admin only; officers search, view and prescribe.
// Everything on this page is English (ingredients, indications and
// the _en dose fields). The _bn dose fields exist only so the
// prescription dose line can be printed in Bangla for the farmer;
// they are edited here but never shown on this page.

// In-memory page cache (same pattern as AreaPage): returning to this
// page shows the last loaded medicines instantly. Access inputs are
// cached too (userId) and the cache gate below verifies the cache
// belongs to the signed-in user before anything renders, so a
// logout/login in the same tab never shows the previous user's page.
let cachedPageState: {
  initialized: boolean;
  userId: string;
  medicines: any[];
  generics?: any[];
} | null = null;

const CATEGORY_FILTERS = ["All", "Poultry", "Cattle", "Fish", "Vaccine"];

type MedicineForm = {
  company: string;
  trade_name: string;
  generic_name: string;
  form: string;
  type: string;
  categories: string[];
  ingredients: string;
  indications: string;
  dose_poultry_en: string;
  dose_poultry_bn: string;
  dose_cattle_en: string;
  dose_cattle_bn: string;
  dose_fish_en: string;
  dose_fish_bn: string;
  pack_sizes: string;
  strength: string;
  price: string;
  therapeutic_class: string;
  pharmacology: string;
  interaction: string;
  contraindications: string;
  side_effects: string;
  pregnancy_lactation: string;
  precautions: string;
  overdose_effects: string;
  withdrawal_period: string;
  storage_conditions: string;
  image_url: string;
};

const EMPTY_FORM: MedicineForm = {
  company: "",
  trade_name: "",
  generic_name: "",
  form: "",
  type: "medicine",
  categories: [],
  ingredients: "",
  indications: "",
  dose_poultry_en: "",
  dose_poultry_bn: "",
  dose_cattle_en: "",
  dose_cattle_bn: "",
  dose_fish_en: "",
  dose_fish_bn: "",
  pack_sizes: "",
  strength: "",
  price: "",
  therapeutic_class: "",
  pharmacology: "",
  interaction: "",
  contraindications: "",
  side_effects: "",
  pregnancy_lactation: "",
  precautions: "",
  overdose_effects: "",
  withdrawal_period: "",
  storage_conditions: "",
  image_url: "",
};

// Small product thumbnail for search/list rows. The stored image is
// already resized small (max 480px); object-cover centre-crops it in
// the square icon so the product name area stays visible. No image
// (or a broken URL) falls back to the capsule icon.
function MedicineThumb({ m, size = 40 }: { m: any; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [m?.image_url]);
  if (m?.image_url && !broken) {
    return (
      <img
        src={m.image_url}
        alt={m.trade_name || ""}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
        className="shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="shrink-0 rounded-lg bg-emerald-100 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <FaCapsules className="text-emerald-600" size={Math.round(size * 0.45)} />
    </span>
  );
}

function medicineMatches(m: any, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [m.trade_name, m.generic_name, m.company, m.form]
    .filter(Boolean)
    .some((v: any) => String(v).toLowerCase().includes(needle));
}

// Common product categories where composition differs by company but
// the work is the same (liver tonic, kidney tonic, immunomodulator,
// antiviral, respiratory stimulant, ...). Alternates include the
// same category from other companies, not only the same generic.
const CATEGORY_GROUPS: [string, RegExp][] = [
  ["Liver Tonic", /liver tonic|hepatotonic|hepatoprotect/],
  ["Kidney Tonic", /kidney tonic|renal tonic|nephro/],
  ["Immunomodulator", /immunomodul|immune booster|immunostimul/],
  ["Antiviral", /antiviral/],
  ["Respiratory", /respiratory/],
  ["Rumen Tonic", /rumen/],
  ["Metabolic Tonic", /metabolic/],
  ["Toxin Binder", /toxin binder/],
  ["Probiotic", /probiotic/],
  ["Enzyme", /enzyme/],
  ["Electrolyte", /electrolyte/],
  ["Antacid / Digestive", /antacid|digestive|carminative/],
  ["Appetizer", /appetizer|appetiser/],
  ["Haematinic", /haematinic|hematinic/],
  ["Uterine Tonic", /uterine|uterotonic/],
  ["Galactagogue", /galactagogue|milk booster/],
  ["Antiseptic / Disinfectant", /antiseptic|disinfectant/],
  ["Feed Supplement", /feed supplement|premix/],
];
function categoryGroups(m: any): string[] {
  if (m?.type === "vaccine") return [];
  const t = `${m?.therapeutic_class || ""}`.toLowerCase();
  return CATEGORY_GROUPS.filter(([, re]) => re.test(t)).map(([n]) => n);
}
function sameCategory(a: any, b: any): boolean {
  const ga = categoryGroups(a);
  if (!ga.length) return false;
  const gb = categoryGroups(b);
  return ga.some((g) => gb.includes(g));
}

export default function MedicineInfoPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const canManage = isManagerOrAdmin(role);

  const [currentUserId, setCurrentUserId] = useState(
    cachedPageState?.userId || ""
  );
  const [medicines, setMedicines] = useState<any[]>(
    cachedPageState?.medicines || []
  );
  const [loading, setLoading] = useState(!cachedPageState?.initialized);
  // Cache gate: state is seeded from the module cache, so nothing
  // renders until the cache is verified to belong to the signed-in
  // user (or a fresh load replaces it).
  const [cacheVerified, setCacheVerified] = useState(
    !cachedPageState?.initialized
  );
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [companyFilter, setCompanyFilter] = useState("");

  const [generics, setGenerics] = useState<any[]>(
    cachedPageState?.generics || []
  );
  const [genericName, setGenericName] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<any>(null);
  const [showAlternate, setShowAlternate] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<any>(null);
  const [form, setForm] = useState<MedicineForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // ---------- Derived lists ----------
  const companies: string[] = Array.from(
    new Set<string>(
      medicines.map((m: any) => String(m.company || "")).filter(Boolean)
    )
  ).sort((a: string, b: string) => a.localeCompare(b));

  const filtered = medicines.filter((m: any) => {
    if (!medicineMatches(m, search)) return false;
    if (companyFilter && m.company !== companyFilter) return false;
    if (categoryFilter === "Vaccine") return m.type === "vaccine";
    if (categoryFilter !== "All") {
      return (m.categories || []).includes(categoryFilter);
    }
    return true;
  });

  const suggestions =
    search.trim() === ""
      ? []
      : medicines
          .filter((m: any) => medicineMatches(m, search))
          .slice(0, 12);

  const detail =
    detailId != null
      ? medicines.find((m: any) => String(m.id) === String(detailId)) || null
      : null;

  const matchingGenerics =
    search.trim() === ""
      ? []
      : generics
          .filter((g: any) =>
            String(g.name || "")
              .toLowerCase()
              .includes(search.trim().toLowerCase())
          )
          .slice(0, 8);

  const genericDetail =
    genericName != null
      ? generics.find(
          (g: any) =>
            String(g.name || "").trim().toLowerCase() ===
            genericName.trim().toLowerCase()
        ) || { name: genericName }
      : null;

  const genericBrands =
    genericName != null
      ? medicines.filter(
          (m: any) =>
            String(m.generic_name || "").trim().toLowerCase() ===
            genericName.trim().toLowerCase()
        )
      : [];

  const alternateBrands = detail
    ? medicines
        .filter(
          (m: any) =>
            String(m.id) !== String(detail.id) &&
            ((detail.generic_name &&
              String(m.generic_name || "").trim().toLowerCase() ===
                String(detail.generic_name).trim().toLowerCase()) ||
              sameCategory(detail, m))
        )
        .sort((a: any, b: any) => {
          const g = String(detail.generic_name || "").trim().toLowerCase();
          const ag =
            String(a.generic_name || "").trim().toLowerCase() === g ? 0 : 1;
          const bg =
            String(b.generic_name || "").trim().toLowerCase() === g ? 0 : 1;
          return ag - bg;
        })
    : [];

  function updateMedicines(list: any[]) {
    setMedicines(list);
    if (cachedPageState) cachedPageState.medicines = list;
  }

  async function loadData() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const uId = user?.id || "";
    setCurrentUserId(uId);

    // Server caps one response at 1000 rows and both tables are past
    // that (medicines 2800+, generics 1200+), so a single select only
    // ever loaded the first 1000 — search, alternate brands and the
    // company list silently missed the rest on a fresh device before
    // the offline cache warmed up. Page through all rows on the raw
    // Rx client (same pattern as PrescriptionPage fetchAllMedicines);
    // fall back to the cache-first wrapper when the fetch comes back
    // empty (offline with a warmed cache).
    async function fetchAllRows(table: string, orderCol: string) {
      const all: any[] = [];
      let fetchError: any = null;
      for (let from = 0; ; from += 1000) {
        const { data, error } = await rxSupabase
          .from(table)
          .select("*")
          .order(orderCol)
          .order("id")
          .range(from, from + 999);
        if (error) {
          fetchError = error;
          break;
        }
        if (!data?.length) break;
        all.push(...data);
        if (data.length < 1000) break;
      }
      if (all.length && !fetchError) return { data: all, error: null };
      // A page failed (offline, or mid-pagination): fall back to the
      // cache-first wrapper, paginated the same way so the 1000-row
      // cap cannot silently drop the tail (e.g. Zuril). A partial
      // Rx result is only used if the fallback has nothing, and it
      // is returned WITH its error so it is never cached as complete.
      const cachedAll: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .order(orderCol)
          .order("id")
          .range(from, from + 999);
        if (error || !data?.length) break;
        cachedAll.push(...data);
        if (data.length < 1000) break;
      }
      if (cachedAll.length >= all.length && cachedAll.length)
        return { data: cachedAll, error: null };
      if (all.length) return { data: all, error: fetchError };
      return { data: cachedAll, error: fetchError };
    }

    const { data, error } = await fetchAllRows("medicines", "trade_name");
    if (error && data.length) {
      // Partial list: show what loaded, but do not cache it as
      // complete - leaving and returning to the page retries.
      setMedicines(data);
      setLoadError("");
      return;
    }
    if (error && !data.length) {
      setLoadError(
        error.message ||
          "Failed to load medicines. Please run prescription-migration.sql in Supabase first."
      );
      setMedicines([]);
      cachedPageState = { initialized: true, userId: uId, medicines: [] };
      return;
    }
    const list = data || [];
    setLoadError("");
    setMedicines(list);
    const { data: genericData } = await fetchAllRows("generics", "name");
    const genericList = genericData || [];
    setGenerics(genericList);
    cachedPageState = {
      initialized: true,
      userId: uId,
      medicines: list,
      generics: genericList,
    };
  }

  // Mount: validate the session user against the cache — if the user
  // changed (account switched in the same tab), drop the cache and
  // load fresh. getSession is local, so the same user is not delayed.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user;
        if (cancelled) return;
        if (
          cachedPageState?.initialized &&
          user &&
          cachedPageState.userId === user.id
        ) {
          setLoading(false);
          // Show the cache instantly, then refresh in the
          // background so newly added medicine images/data appear
          // without a full page reload.
          loadData().catch(() => {});
          return;
        }
        cachedPageState = null;
        setMedicines([]);
        await loadData();
      } catch {
        // Load failure leaves the empty state; leaving and returning
        // to the page retries.
      } finally {
        if (!cancelled) {
          setLoading(false);
          setCacheVerified(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openDetail(m: any) {
    setDetailId(m.id);
    setShowAlternate(false);
    setShowSuggestions(false);
  }

  function openCompanyList(company: string) {
    setCompanyFilter(company);
    setCategoryFilter("All");
    setSearch("");
    setDetailId(null);
  }

  function openAddForm() {
    if (!canManage) return;
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEditForm(m: any) {
    if (!canManage) return;
    setEditingId(m.id);
    setForm({
      company: m.company || "",
      trade_name: m.trade_name || "",
      generic_name: m.generic_name || "",
      form: m.form || "",
      type: m.type || "medicine",
      categories: Array.isArray(m.categories) ? [...m.categories] : [],
      ingredients: m.ingredients || "",
      indications: m.indications || "",
      dose_poultry_en: m.dose_poultry_en || "",
      dose_poultry_bn: m.dose_poultry_bn || "",
      dose_cattle_en: m.dose_cattle_en || "",
      dose_cattle_bn: m.dose_cattle_bn || "",
      dose_fish_en: m.dose_fish_en || "",
      dose_fish_bn: m.dose_fish_bn || "",
      pack_sizes: m.pack_sizes || "",
      strength: m.strength || "",
      price: m.price || "",
      therapeutic_class: m.therapeutic_class || "",
      pharmacology: m.pharmacology || "",
      interaction: m.interaction || "",
      contraindications: m.contraindications || "",
      side_effects: m.side_effects || "",
      pregnancy_lactation: m.pregnancy_lactation || "",
      precautions: m.precautions || "",
      overdose_effects: m.overdose_effects || "",
      withdrawal_period: m.withdrawal_period || "",
      storage_conditions: m.storage_conditions || "",
      image_url: m.image_url || "",
    });
    setShowForm(true);
  }

  function toggleFormCategory(cat: string) {
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  }

  async function handleSaveMedicine() {
    if (saving) return;
    if (!canManage) {
      alert("Only managers and super admins can add or edit a medicine.");
      return;
    }
    if (!form.company.trim()) {
      alert("Company is required.");
      return;
    }
    if (!form.trade_name.trim()) {
      alert("Trade name is required.");
      return;
    }
    const payload: any = {
      company: form.company.trim(),
      trade_name: form.trade_name.trim(),
      generic_name: form.generic_name.trim() || null,
      form: form.form.trim() || null,
      type: form.type === "vaccine" ? "vaccine" : "medicine",
      categories: form.categories,
      ingredients: form.ingredients.trim() || null,
      indications: form.indications.trim() || null,
      dose_poultry_en: form.dose_poultry_en.trim() || null,
      dose_poultry_bn: form.dose_poultry_bn.trim() || null,
      dose_cattle_en: form.dose_cattle_en.trim() || null,
      dose_cattle_bn: form.dose_cattle_bn.trim() || null,
      dose_fish_en: form.dose_fish_en.trim() || null,
      dose_fish_bn: form.dose_fish_bn.trim() || null,
      pack_sizes: form.pack_sizes.trim() || null,
      strength: form.strength.trim() || null,
      price: form.price.trim() || null,
      therapeutic_class: form.therapeutic_class.trim() || null,
      pharmacology: form.pharmacology.trim() || null,
      interaction: form.interaction.trim() || null,
      contraindications: form.contraindications.trim() || null,
      side_effects: form.side_effects.trim() || null,
      pregnancy_lactation: form.pregnancy_lactation.trim() || null,
      precautions: form.precautions.trim() || null,
      overdose_effects: form.overdose_effects.trim() || null,
      withdrawal_period: form.withdrawal_period.trim() || null,
      storage_conditions: form.storage_conditions.trim() || null,
      image_url: form.image_url.trim() || null,
      updated_at: new Date().toISOString(),
    };
    setSaving(true);
    try {
      if (editingId != null) {
        const { data, error } = await supabase
          .from("medicines")
          .update(payload)
          .eq("id", editingId)
          .select()
          .single();
        if (error) throw error;
        updateMedicines(
          medicines
            .map((m: any) =>
              String(m.id) === String(editingId) ? data : m
            )
            .sort((a: any, b: any) =>
              String(a.trade_name || "").localeCompare(
                String(b.trade_name || "")
              )
            )
        );
      } else {
        const { data, error } = await supabase
          .from("medicines")
          .insert([{ ...payload, created_by: currentUserId || null }])
          .select()
          .single();
        if (error) throw error;
        updateMedicines(
          [...medicines, data].sort((a: any, b: any) =>
            String(a.trade_name || "").localeCompare(
              String(b.trade_name || "")
            )
          )
        );
      }
      setShowForm(false);
    } catch (err: any) {
      alert(err?.message || "Failed to save medicine.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMedicine(m: any) {
    if (!canManage) {
      alert("Only managers and super admins can delete a medicine.");
      return;
    }
    if (!window.confirm(`Delete medicine "${m.trade_name}"?`)) return;
    const { error } = await supabase
      .from("medicines")
      .delete()
      .eq("id", m.id);
    if (error) {
      alert(error.message || "Failed to delete medicine.");
      return;
    }
    updateMedicines(
      medicines.filter((x: any) => String(x.id) !== String(m.id))
    );
    if (String(detailId) === String(m.id)) setDetailId(null);
  }

  function categoryBadges(m: any) {
    const badges: string[] = [...(m.categories || [])];
    if (m.type === "vaccine" && !badges.includes("Vaccine"))
      badges.push("Vaccine");
    return badges;
  }

  // Every Medex-style section always shows; a section with no data
  // yet stays blank under its heading.
  function detailSection(title: string, body: any) {
    return (
      <div>
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-100 text-emerald-900 text-xs font-bold px-2.5 py-1.5 rounded-lg">
          <span className="w-1 h-3.5 rounded bg-emerald-500 shrink-0" />
          {title}
        </div>
        <p className="text-xs text-slate-700 whitespace-pre-wrap px-1 py-1.5 leading-relaxed min-h-[1.6em]">
          {body && String(body).trim() !== "" ? body : ""}
        </p>
      </div>
    );
  }

  const inputClass =
    "w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500";
  const labelClass = "block text-xs font-bold text-slate-600 mb-1";

  if (!cacheVerified) {
    return <div className="p-6 text-center text-slate-500">Loading...</div>;
  }

  return (
    <div className="p-3 sm:p-5 max-w-7xl mx-auto space-y-3">
      <div className="bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-sm sm:text-base font-bold text-slate-800">
            Medicine Info
          </h1>
          <p className="text-xs text-slate-500">
            Search a medicine by trade name, generic name or company.
          </p>
        </div>
        {canManage && (
          <button
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition"
          >
            + Add Medicine
          </button>
        )}
      </div>

      {/* Search + filters */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-sm p-2.5 space-y-2.5">
        <div className="relative">
          <FaSearch
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            size={13}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() =>
              window.setTimeout(() => setShowSuggestions(false), 150)
            }
            placeholder="Search by trade name, generic name or company"
            className="w-full rounded-lg border border-slate-300 pl-8 pr-2.5 py-2 text-xs outline-none focus:border-emerald-500"
          />
          {showSuggestions &&
            (suggestions.length > 0 || matchingGenerics.length > 0) && (
            <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-lg max-h-72 overflow-y-auto">
              {matchingGenerics.length > 0 && (
                <>
                  <div className="px-2.5 py-1 bg-sky-50 text-[10px] font-bold text-sky-800 uppercase tracking-wide">
                    Generics
                  </div>
                  {matchingGenerics.map((g: any) => (
                    <button
                      key={g.id ?? g.name}
                      type="button"
                      onClick={() => {
                        setGenericName(g.name);
                        setShowSuggestions(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-sky-50 border-b border-slate-100"
                    >
                      <span className="block text-xs font-bold text-sky-700">
                        {g.name}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        Generic details
                        {g.therapeutic_class
                          ? ` • ${g.therapeutic_class}`
                          : ""}
                      </span>
                    </button>
                  ))}
                  <div className="px-2.5 py-1 bg-emerald-50 text-[10px] font-bold text-emerald-800 uppercase tracking-wide">
                    Medicines
                  </div>
                </>
              )}
              {suggestions.map((m: any) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openDetail(m)}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 border-b border-slate-100 last:border-b-0 flex items-center gap-2"
                >
                  <MedicineThumb m={m} size={36} />
                  <span className="min-w-0">
                  <span className="block text-xs font-bold text-emerald-700">
                    {m.trade_name}
                    {m.form ? (
                      <span className="font-semibold text-slate-500">
                        {" "}
                        ({m.form})
                      </span>
                    ) : null}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {[m.generic_name, m.company]
                      .filter(Boolean)
                      .join(" • ")}
                  </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                categoryFilter === cat
                  ? "bg-emerald-600 border-emerald-600 text-white"
                  : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {cat}
            </button>
          ))}
          <div className="w-full sm:w-56 sm:ml-auto">
            <SearchableSelect
              value={companyFilter}
              onChange={(v: string) => setCompanyFilter(v)}
              placeholder="All Companies"
              options={companies.map((c: string) => ({
                value: c,
                label: c,
              }))}
            />
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-sm overflow-hidden">
        <div className="bg-slate-100 border-b border-slate-300 px-3 py-2 text-xs sm:text-sm font-bold text-slate-800">
          Medicines ({filtered.length})
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading...
          </div>
        ) : loadError ? (
          <div className="p-6 text-center text-xs text-red-600">
            {loadError}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No medicines found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5">
            {filtered.map((m: any) => (
              <div
                key={m.id}
                onClick={() => openDetail(m)}
                className="border border-slate-200 rounded-xl px-3 py-2.5 cursor-pointer bg-white shadow-sm hover:shadow-md hover:border-emerald-300 hover:-translate-y-px transition"
              >
                <div className="flex items-start gap-2">
                  <MedicineThumb m={m} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-emerald-800">
                      {m.trade_name}
                      {m.form ? (
                        <span className="font-semibold text-slate-500">
                          {" "}
                          ({m.form})
                        </span>
                      ) : null}
                    </div>
                    {m.generic_name && (
                      <div className="text-[11px] text-sky-700 italic">
                        {m.generic_name}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500">
                      {m.company}
                      {m.pack_sizes ? ` • ${m.pack_sizes}` : ""}
                    </div>
                    {m.price && (
                      <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                        {m.price}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1 mt-1">
                      {categoryBadges(m).map((b: string) => (
                        <span
                          key={b}
                          className="px-1.5 py-0 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditForm(m);
                        }}
                        className="px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteMedicine(m);
                        }}
                        className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detail modal */}
      {detail && (
        <div className="fixed inset-0 z-50 h-[100dvh] flex items-start sm:items-center justify-center bg-black/50 p-3 pt-4 sm:pt-3">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 px-4 py-3 bg-gradient-to-r from-emerald-700 to-teal-600 sticky top-0 z-10 rounded-t-xl">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-extrabold text-white leading-tight">
                  {detail.trade_name}
                  {detail.form ? (
                    <span className="ml-2 align-middle px-2 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-bold">
                      {detail.form}
                    </span>
                  ) : null}
                </h2>
                <div className="text-[12px] text-emerald-50 italic mt-0.5">
                  {detail.generic_name || ""}
                </div>
                <div className="text-[11px] text-emerald-100">
                  {detail.company}
                  {detail.strength ? ` • ${detail.strength}` : ""}
                </div>
              </div>
              <button
                onClick={() => setDetailId(null)}
                className="w-9 h-9 shrink-0 rounded-full bg-white text-red-600 hover:bg-red-50 font-bold text-xl leading-none shadow"
                title="Close"
              >
                ×
              </button>
            </div>
            <div className="p-4 space-y-3">
              {detail.image_url && (
                <div key={String(detail.id)} className="flex justify-center">
                  <img
                    src={detail.image_url}
                    alt={detail.trade_name || ""}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      (e.currentTarget.parentElement as HTMLElement).style.display =
                        "none";
                    }}
                    className="max-h-[220px] w-auto max-w-full rounded-xl border border-slate-200 bg-white object-contain"
                  />
                </div>
              )}
              {/* Summary card */}
              <div className="border border-emerald-100 bg-emerald-50/60 rounded-xl px-3.5 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div>
                  <span className="font-bold text-slate-500">
                    Generic Name:{" "}
                  </span>
                  {detail.generic_name ? (
                    <button
                      type="button"
                      onClick={() => setGenericName(detail.generic_name)}
                      className="text-sky-700 font-semibold hover:underline text-left"
                    >
                      {detail.generic_name}
                    </button>
                  ) : (
                    <span className="text-slate-800">-</span>
                  )}
                </div>
                <div>
                  <span className="font-bold text-slate-500">Form: </span>
                  <span className="text-slate-800">{detail.form || "-"}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-500">Company: </span>
                  <button
                    type="button"
                    onClick={() => openCompanyList(detail.company)}
                    className="text-emerald-700 font-semibold hover:underline"
                  >
                    {detail.company}
                  </button>
                </div>
                <div>
                  <span className="font-bold text-slate-500">
                    Pack Size:{" "}
                  </span>
                  <span className="text-slate-800">
                    {detail.pack_sizes || "-"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-500">Strength: </span>
                  <span className="text-slate-800">
                    {detail.strength || "-"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-500">
                    Therapeutic Class:{" "}
                  </span>
                  <span className="text-slate-800">
                    {detail.therapeutic_class || "-"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-500">Price: </span>
                  <span className="font-bold text-emerald-700">{detail.price || "-"}</span>
                </div>
                <div className="flex flex-wrap gap-1 sm:col-span-2">
                  {categoryBadges(detail).map((b: string) => (
                    <span
                      key={b}
                      className="px-1.5 py-0 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold"
                    >
                      {b}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/prescriptions?medicine=${detail.id}`)
                  }
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition"
                >
                  Prescribe
                </button>
                <button
                  type="button"
                  onClick={() => setShowAlternate((v) => !v)}
                  className="border border-emerald-600 text-emerald-700 hover:bg-emerald-50 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  Alternate Brands ({alternateBrands.length})
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditForm(detail)}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMedicine(detail)}
                      className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>

              {showAlternate && (
                <div className="border border-slate-300 rounded-lg overflow-hidden">
                  <div className="bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-800">
                    Alternate Brands — {detail.generic_name || ""}
                  </div>
                  {alternateBrands.length === 0 ? (
                    <div className="px-2.5 py-2 text-xs text-slate-500">
                      No alternate brand found for this generic.
                    </div>
                  ) : (
                    alternateBrands.map((m: any) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => openDetail(m)}
                        className="w-full text-left px-2.5 py-1.5 border-t border-slate-200 hover:bg-emerald-50 flex items-center gap-2"
                      >
                        <MedicineThumb m={m} size={36} />
                        <span className="min-w-0">
                        <span className="block text-xs font-bold text-emerald-700">
                          {m.trade_name}
                          {m.form ? ` (${m.form})` : ""}
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          {m.company}
                          {m.pack_sizes ? ` • ${m.pack_sizes}` : ""}
                        </span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {detailSection("Ingredients", detail.ingredients)}
              {detailSection("Indications", detail.indications)}
              {detailSection("Pharmacology", detail.pharmacology)}
              {detailSection(
                "Dosage & Administration",
                [
                  detail.dose_poultry_en
                    ? `Poultry: ${detail.dose_poultry_en}`
                    : "",
                  detail.dose_cattle_en
                    ? `Cattle: ${detail.dose_cattle_en}`
                    : "",
                  detail.dose_fish_en ? `Fish: ${detail.dose_fish_en}` : "",
                ]
                  .filter(Boolean)
                  .join("\n")
              )}
              {detailSection("Interaction", detail.interaction)}
              {detailSection("Contraindications", detail.contraindications)}
              {detailSection("Side Effects", detail.side_effects)}
              {detailSection(
                "Pregnancy & Lactation",
                detail.pregnancy_lactation
              )}
              {detailSection("Precautions & Warnings", detail.precautions)}
              {detailSection("Overdose Effects", detail.overdose_effects)}
              {detailSection("Withdrawal Period", detail.withdrawal_period)}
              {detailSection(
                "Storage Conditions",
                detail.storage_conditions
              )}
            </div>
          </div>
        </div>
      )}


      {/* Generic detail modal (Medex-style generic page) */}
      {genericDetail && (
        <div className="fixed inset-0 z-[60] h-[100dvh] flex items-start sm:items-center justify-center bg-black/50 p-3 pt-4 sm:pt-3">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 px-4 py-3 bg-gradient-to-r from-sky-700 to-cyan-600 sticky top-0 z-10 rounded-t-xl">
              <div className="min-w-0">
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-bold uppercase tracking-wide">
                  Generic
                </span>
                <h2 className="text-lg sm:text-2xl font-extrabold text-white leading-tight mt-1">
                  {genericDetail.name}
                </h2>
                {genericDetail.therapeutic_class && (
                  <div className="text-[12px] text-sky-100 mt-0.5">
                    {genericDetail.therapeutic_class}
                  </div>
                )}
              </div>
              <button
                onClick={() => setGenericName(null)}
                className="w-9 h-9 shrink-0 rounded-full bg-white text-red-600 hover:bg-red-50 font-bold text-xl leading-none shadow"
                title="Close"
              >
                ×
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="border border-slate-300 rounded-lg px-3 py-2.5 text-xs">
                <span className="font-bold text-slate-500">
                  Therapeutic Class:{" "}
                </span>
                <span className="text-slate-800">
                  {genericDetail.therapeutic_class || "-"}
                </span>
              </div>
              {detailSection("Indications", genericDetail.indications)}
              {detailSection("Pharmacology", genericDetail.pharmacology)}
              {detailSection(
                "Dosage & Administration",
                genericDetail.dosage
              )}
              {detailSection("Interaction", genericDetail.interaction)}
              {detailSection(
                "Contraindications",
                genericDetail.contraindications
              )}
              {detailSection("Side Effects", genericDetail.side_effects)}
              {detailSection(
                "Pregnancy & Lactation",
                genericDetail.pregnancy_lactation
              )}
              {detailSection(
                "Precautions & Warnings",
                genericDetail.precautions
              )}
              {detailSection(
                "Overdose Effects",
                genericDetail.overdose_effects
              )}
              {detailSection(
                "Storage Conditions",
                genericDetail.storage_conditions
              )}
              <div>
                <div className="flex items-center gap-2 bg-sky-50 border border-sky-100 text-sky-900 text-xs font-bold px-2.5 py-1.5 rounded-lg">
                  <span className="w-1 h-3.5 rounded bg-sky-500 shrink-0" />
                  Available Brands ({genericBrands.length})
                </div>
                {genericBrands.length === 0 ? (
                  <div className="px-2.5 py-2 text-xs text-slate-500">
                    No brand found for this generic.
                  </div>
                ) : (
                  genericBrands.map((m: any) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setGenericName(null);
                        openDetail(m);
                      }}
                      className="w-full text-left px-2.5 py-1.5 border-b border-slate-100 hover:bg-emerald-50 flex items-center gap-2"
                    >
                      <MedicineThumb m={m} size={36} />
                      <span className="min-w-0">
                      <span className="block text-xs font-bold text-emerald-700">
                        {m.trade_name}
                        {m.form ? ` (${m.form})` : ""}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {m.company}
                        {m.pack_sizes ? ` • ${m.pack_sizes}` : ""}
                        {m.price ? ` • ${m.price}` : ""}
                      </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit modal (manager / super admin only) */}
      {showForm && canManage && (
        <div className="fixed inset-0 z-50 h-[100dvh] flex items-start sm:items-center justify-center bg-black/50 p-3 pt-4 sm:pt-3">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-300 bg-slate-100 sticky top-0">
              <h2 className="text-sm font-bold text-slate-800">
                {editingId != null ? "Edit Medicine" : "Add Medicine"}
              </h2>
              <button
                onClick={() => setShowForm(false)}
                className="text-slate-500 hover:text-slate-800 text-lg leading-none px-1"
              >
                ×
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Company *</label>
                  <input
                    type="text"
                    value={form.company}
                    onChange={(e) =>
                      setForm({ ...form, company: e.target.value })
                    }
                    placeholder="Company name"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Trade Name *</label>
                  <input
                    type="text"
                    value={form.trade_name}
                    onChange={(e) =>
                      setForm({ ...form, trade_name: e.target.value })
                    }
                    placeholder="Trade name"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Generic Name</label>
                  <input
                    type="text"
                    value={form.generic_name}
                    onChange={(e) =>
                      setForm({ ...form, generic_name: e.target.value })
                    }
                    placeholder="Generic / combination name"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Form</label>
                  <input
                    type="text"
                    value={form.form}
                    onChange={(e) =>
                      setForm({ ...form, form: e.target.value })
                    }
                    placeholder="Powder / Solution / Injection..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Type</label>
                  <select
                    value={form.type}
                    onChange={(e) =>
                      setForm({ ...form, type: e.target.value })
                    }
                    className={inputClass + " bg-white"}
                  >
                    <option value="medicine">Medicine</option>
                    <option value="vaccine">Vaccine</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Pack Sizes</label>
                  <input
                    type="text"
                    value={form.pack_sizes}
                    onChange={(e) =>
                      setForm({ ...form, pack_sizes: e.target.value })
                    }
                    placeholder="e.g. 100 ml, 500 ml, 1 litre"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Product Image URL</label>
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(e) =>
                    setForm({ ...form, image_url: e.target.value })
                  }
                  placeholder="https://... (small product image)"
                  className={inputClass}
                />
                {form.image_url.trim() && (
                  <img
                    src={form.image_url.trim()}
                    alt=""
                    loading="lazy"
                    className="mt-1.5 max-h-[120px] w-auto rounded-lg border border-slate-200 object-contain"
                  />
                )}
              </div>

              <div>
                <label className={labelClass}>Categories</label>
                <div className="flex flex-wrap gap-1.5">
                  {["Poultry", "Cattle", "Fish"].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleFormCategory(cat)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                        form.categories.includes(cat)
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={labelClass}>Ingredients (English)</label>
                <textarea
                  value={form.ingredients}
                  onChange={(e) =>
                    setForm({ ...form, ingredients: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Indications (English)</label>
                <textarea
                  value={form.indications}
                  onChange={(e) =>
                    setForm({ ...form, indications: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Poultry Dose (English)</label>
                <textarea
                  value={form.dose_poultry_en}
                  onChange={(e) =>
                    setForm({ ...form, dose_poultry_en: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Poultry Dose (Bangla, for prescription)</label>
                <textarea
                  value={form.dose_poultry_bn}
                  onChange={(e) =>
                    setForm({ ...form, dose_poultry_bn: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Cattle Dose (English)</label>
                <textarea
                  value={form.dose_cattle_en}
                  onChange={(e) =>
                    setForm({ ...form, dose_cattle_en: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Cattle Dose (Bangla, for prescription)</label>
                <textarea
                  value={form.dose_cattle_bn}
                  onChange={(e) =>
                    setForm({ ...form, dose_cattle_bn: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Fish Dose (English)</label>
                <textarea
                  value={form.dose_fish_en}
                  onChange={(e) =>
                    setForm({ ...form, dose_fish_en: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Fish Dose (Bangla, for prescription)</label>
                <textarea
                  value={form.dose_fish_bn}
                  onChange={(e) =>
                    setForm({ ...form, dose_fish_bn: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Strength</label>
                <input
                  type="text"
                  value={form.strength}
                  onChange={(e) =>
                    setForm({ ...form, strength: e.target.value })
                  }
                  placeholder="e.g. 100 mg/ml"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Price</label>
                <input
                  type="text"
                  value={form.price}
                  onChange={(e) =>
                    setForm({ ...form, price: e.target.value })
                  }
                  placeholder="e.g. 100 ml: ৳ 250"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Therapeutic Class</label>
                <input
                  type="text"
                  value={form.therapeutic_class}
                  onChange={(e) =>
                    setForm({ ...form, therapeutic_class: e.target.value })
                  }
                  placeholder="e.g. Antibiotic"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Pharmacology (English)</label>
                <textarea
                  value={form.pharmacology}
                  onChange={(e) =>
                    setForm({ ...form, pharmacology: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Interaction (English)</label>
                <textarea
                  value={form.interaction}
                  onChange={(e) =>
                    setForm({ ...form, interaction: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Contraindications (English)</label>
                <textarea
                  value={form.contraindications}
                  onChange={(e) =>
                    setForm({ ...form, contraindications: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Side Effects (English)</label>
                <textarea
                  value={form.side_effects}
                  onChange={(e) =>
                    setForm({ ...form, side_effects: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Pregnancy & Lactation (English)</label>
                <textarea
                  value={form.pregnancy_lactation}
                  onChange={(e) =>
                    setForm({ ...form, pregnancy_lactation: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Precautions & Warnings (English)</label>
                <textarea
                  value={form.precautions}
                  onChange={(e) =>
                    setForm({ ...form, precautions: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Overdose Effects (English)</label>
                <textarea
                  value={form.overdose_effects}
                  onChange={(e) =>
                    setForm({ ...form, overdose_effects: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Withdrawal Period</label>
                <input
                  type="text"
                  value={form.withdrawal_period}
                  onChange={(e) =>
                    setForm({ ...form, withdrawal_period: e.target.value })
                  }
                  placeholder="e.g. Meat: 7 days, Milk: 2 days"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Storage Conditions (English)</label>
                <textarea
                  value={form.storage_conditions}
                  onChange={(e) =>
                    setForm({ ...form, storage_conditions: e.target.value })
                  }
                  rows={2}
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => setShowForm(false)}
                  className="px-3 py-1.5 rounded text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveMedicine}
                  disabled={saving}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 rounded text-xs font-semibold"
                >
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

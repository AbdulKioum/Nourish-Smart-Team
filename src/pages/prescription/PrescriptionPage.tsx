import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toJpeg, toBlob } from "html-to-image";
import { supabase, rawSupabase } from "../../lib/supabase";
import { useAuth } from "../../context/AuthContext";
import SearchableSelect from "../../components/common/SearchableSelect";
import {
  isManagerOrAdmin,
  canEditRecord,
} from "../../utils/accessControl";
import {
  FaArrowLeft,
  FaEdit,
  FaEye,
  FaPlus,
  FaPrint,
  FaImage,
  FaShareAlt,
  FaTrash,
} from "react-icons/fa";

const NOURISH_LOGO =
  "data:image/png;base64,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";

// Prescription — create, view and print prescriptions on the Nourish
// pad layout. Farmer select auto-fills owner name, mobile, address,
// species and quantity; medicine rows are numbered and dose text
// auto-fills from the medicine's dose for the prescription category
// (editable, Bangla dose text so the farmer understands). The doctor
// block is the prescribing user's own profile
// (full name, degree, BVC reg. no., designation, mobile), saved as a
// snapshot on the prescription. Officer edit/delete is own-record
// only (legacy null created_by editable, then stamped); manager /
// super admin everything. Language rule: everything is English
// except the dose line under each medicine, the Advice text and the
// pad footer note, which are Bangla for the farmer.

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

const STOCK_FIELDS = [
  "broiler", "layer", "sonali", "duck", "quail", "deshi_chicken",
  "dairy_cow", "bull", "calf_heifer",
  "pangus", "tilapia", "koi", "shing", "pabda", "gulsha", "magur",
  "carp", "golda", "bagda", "tengra",
];
const POULTRY_FIELDS = [
  "broiler", "layer", "sonali", "duck", "quail", "deshi_chicken",
];
const CATTLE_FIELDS = ["dairy_cow", "bull", "calf_heifer"];
const FISH_FIELDS = [
  "pangus", "tilapia", "koi", "shing", "pabda", "gulsha", "magur",
  "carp", "golda", "bagda", "tengra",
];

function stockLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getShedsForFarmer(farmer: any): any[] {
  const list = farmer?.farmer_sheds || farmer?.sheds || [];
  if (Array.isArray(list) && list.length > 0) return list;
  // Legacy fallback: synthesise ONE shed from the farmer's own fields.
  const shed: any = {
    id: `legacy-${farmer?.id}`,
    farmer_id: farmer?.id,
    shed_name: "",
    farm_category: farmer?.farm_category || "",
    status: farmer?.status || "Active",
  };
  STOCK_FIELDS.forEach((k) => {
    shed[k] = Number(farmer?.[k] || 0);
  });
  return [shed];
}

// Shed short name — same rule as FarmersPage: a single shed has no
// name; with 2+ sheds an empty/auto label becomes "Shed N" and a
// farmer-name prefix is stripped.
function getShedShortName(
  farmer: any,
  shed: any,
  index: number = 0,
  totalSheds: number = 1
): string {
  const farmerName = String(farmer?.farmer_name || "").trim() || "Farmer";
  const raw = String(shed?.shed_name || "").trim();
  const lowerRaw = raw.toLowerCase();
  const lowerFarmer = farmerName.toLowerCase();
  const firstName = lowerFarmer.split(/\s+/)[0] || "";
  let rest = raw;
  const stripPrefix = (prefix: string): boolean => {
    if (prefix && lowerRaw.startsWith(prefix)) {
      const next = raw.charAt(prefix.length);
      if (next === " " || next === "-") {
        rest = raw.slice(prefix.length).replace(/^[\s-]+/, "").trim();
        return true;
      }
    }
    return false;
  };
  if (rest && rest.toLowerCase() !== lowerFarmer) {
    if (!stripPrefix(lowerFarmer) && firstName) stripPrefix(firstName);
  } else {
    rest = "";
  }
  const autoMatch = rest.match(/^shed\s*-?\s*(\d+)$/i);
  if ((totalSheds ?? 1) <= 1) {
    if (!rest || autoMatch) return "";
    return rest;
  }
  if (!rest) return `Shed ${index + 1}`;
  if (autoMatch) return `Shed ${autoMatch[1]}`;
  return rest;
}

function farmerAddress(farmer: any): string {
  if (!farmer) return "";
  return [farmer.village, farmer.union_name, farmer.upazila, farmer.district]
    .map((v: any) => String(v || "").trim())
    .filter(Boolean)
    .join(", ");
}

// Species + quantity from a shed's category and stock, e.g.
// species "Layer", quantity "6,000 Layer". Editable in the form.
function speciesAndQuantity(
  farmer: any,
  shed: any
): { species: string; quantity: string } {
  const category = shed?.farm_category || farmer?.farm_category || "";
  const fields =
    category === "Poultry"
      ? POULTRY_FIELDS
      : category === "Cattle"
        ? CATTLE_FIELDS
        : category === "Fish"
          ? FISH_FIELDS
          : STOCK_FIELDS;
  const breakdown = fields
    .map((k) => ({ key: k, qty: Number(shed?.[k] ?? farmer?.[k] ?? 0) }))
    .filter((x) => x.qty > 0)
    .sort((a, b) => b.qty - a.qty);
  const species =
    breakdown.length > 0 ? stockLabel(breakdown[0].key) : category;
  const quantity = breakdown
    .map((x) => `${x.qty.toLocaleString()} ${stockLabel(x.key)}`)
    .join(", ");
  return { species, quantity };
}

function doseForMedicine(medicine: any, speciesText: string): string {
  // Prescription dose line is Bangla (farmer-facing): category _bn
  // first, then any other category _bn, then _en as last fallback.
  const s = String(speciesText || "").toLowerCase();
  let bn = "";
  let en = "";
  if (
    /poultry|layer|broiler|sonali|chicken|duck|quail|deshi|hen|bird/.test(s)
  ) {
    bn = medicine?.dose_poultry_bn || "";
    en = medicine?.dose_poultry_en || "";
  } else if (/cattle|cow|bull|calf|dairy|heifer|goat|sheep|buffalo/.test(s)) {
    bn = medicine?.dose_cattle_bn || "";
    en = medicine?.dose_cattle_en || "";
  } else if (
    /fish|aqua|pangus|tilapia|koi|shing|pabda|gulsha|magur|carp|golda|bagda|tengra/.test(
      s
    )
  ) {
    bn = medicine?.dose_fish_bn || "";
    en = medicine?.dose_fish_en || "";
  }
  return (
    bn ||
    medicine?.dose_poultry_bn ||
    medicine?.dose_cattle_bn ||
    medicine?.dose_fish_bn ||
    en ||
    medicine?.dose_poultry_en ||
    medicine?.dose_cattle_en ||
    medicine?.dose_fish_en ||
    ""
  );
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDate(value: any): string {
  const s = String(value || "").slice(0, 10);
  const parts = s.split("-");
  if (parts.length !== 3) return s;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

type DoctorProfile = {
  full_name: string;
  degree: string;
  bvc_reg_no: string;
  designation: string;
  mobile: string;
};

function doctorInfoText(p: DoctorProfile): string {
  return [
    p.degree,
    p.bvc_reg_no ? `BVC Reg. No.: ${p.bvc_reg_no}` : "",
    p.designation,
    p.mobile ? `Mobile: ${p.mobile}` : "",
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean)
    .join("\n");
}

type RxForm = {
  id: any;
  farmer_id: string;
  shed_id: string;
  owner_name: string;
  mobile: string;
  address: string;
  species: string;
  quantity: string;
  prescription_date: string;
  age_avg_wt: string;
  ss: string;
  td: string;
  advice: string;
  doctor_name: string;
  doctor_info: string;
  created_by: string | null;
};

type RxItem = {
  key: number;
  medicine_id: string;
  medicine_name: string;
  dose_text: string;
  search: string;
  showSuggestions: boolean;
};

// In-memory page cache (same pattern as AreaPage): access inputs
// (userId, assigned areas, doctor profile) are cached too, and the
// cache gate verifies the cache belongs to the signed-in user before
// anything renders.
let cachedPageState: {
  initialized: boolean;
  userId: string;
  assignedDistricts: string[];
  assignedUpazilas: string[];
  profile: DoctorProfile;
  farmers: any[];
  medicines: any[];
  prescriptions: any[];
  users: any[];
} | null = null;

const EMPTY_PROFILE: DoctorProfile = {
  full_name: "",
  degree: "",
  bvc_reg_no: "",
  designation: "",
  mobile: "",
};

export default function PrescriptionPage() {
  const { role } = useAuth();
  const [searchParams] = useSearchParams();
  const medicineParam = searchParams.get("medicine");
  const isFullAccess = isManagerOrAdmin(role);
  const canCreate = role === "officer" || isFullAccess;

  const [currentUserId, setCurrentUserId] = useState(
    cachedPageState?.userId || ""
  );
  const [, setAssignedDistricts] = useState<string[]>(
    cachedPageState?.assignedDistricts || []
  );
  const [, setAssignedUpazilas] = useState<string[]>(
    cachedPageState?.assignedUpazilas || []
  );
  const [profile, setProfile] = useState<DoctorProfile>(
    cachedPageState?.profile || EMPTY_PROFILE
  );
  const [farmers, setFarmers] = useState<any[]>(
    cachedPageState?.farmers || []
  );
  const [medicines, setMedicines] = useState<any[]>(
    cachedPageState?.medicines || []
  );
  const [prescriptions, setPrescriptions] = useState<any[]>(
    cachedPageState?.prescriptions || []
  );
  const [users, setUsers] = useState<any[]>(cachedPageState?.users || []);
  const [loading, setLoading] = useState(!cachedPageState?.initialized);
  const [cacheVerified, setCacheVerified] = useState(
    !cachedPageState?.initialized
  );
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "info" | "pad">(
    "list"
  );
  const [showFarmerSuggestions, setShowFarmerSuggestions] = useState(false);
  const [form, setForm] = useState<RxForm | null>(null);
  const [items, setItems] = useState<RxItem[]>([]);
  const [saving, setSaving] = useState(false);

  const [viewRx, setViewRx] = useState<any>(null);
  const [viewItems, setViewItems] = useState<any[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const [printRx, setPrintRx] = useState<any>(null);
  const [printItems, setPrintItems] = useState<any[]>([]);

  const itemKeyRef = useRef(1);
  const medicineParamAppliedRef = useRef(false);

  // ---------- Derived lists ----------
  const farmerById: Record<string, any> = {};
  farmers.forEach((f: any) => {
    farmerById[String(f.id)] = f;
  });
  const userNameById: Record<string, string> = {};
  users.forEach((u: any) => {
    userNameById[String(u.id)] = u.full_name || u.email || "";
  });

  // Officer sees own area's farmers' prescriptions (plus own-created,
  // so a prescription never disappears if the farmer leaves the area
  // list); manager / super admin see everything.
  const visiblePrescriptions = prescriptions.filter((rx: any) => {
    if (isFullAccess) return true;
    if (rx.created_by && rx.created_by === currentUserId) return true;
    return rx.farmer_id != null && !!farmerById[String(rx.farmer_id)];
  });

  const filteredPrescriptions = visiblePrescriptions.filter((rx: any) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const farmer = farmerById[String(rx.farmer_id)];
    return String(rx.owner_name || farmer?.farmer_name || "")
      .toLowerCase()
      .includes(q);
  });

  const selectedFarmer =
    form && form.farmer_id ? farmerById[form.farmer_id] || null : null;
  const selectedSheds = selectedFarmer
    ? getShedsForFarmer(selectedFarmer)
    : [];

  function sortPrescriptions(list: any[]): any[] {
    return [...list].sort((a: any, b: any) => {
      const byDate = String(b.prescription_date || "").localeCompare(
        String(a.prescription_date || "")
      );
      if (byDate !== 0) return byDate;
      return String(b.created_at || "").localeCompare(
        String(a.created_at || "")
      );
    });
  }

  function updatePrescriptions(list: any[]) {
    const sorted = sortPrescriptions(list);
    setPrescriptions(sorted);
    if (cachedPageState) cachedPageState.prescriptions = sorted;
  }

  async function loadData() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const uId = user?.id || "";
    setCurrentUserId(uId);

    let uDistricts: string[] = [];
    let uUpazilas: string[] = [];
    let uProfile: DoctorProfile = { ...EMPTY_PROFILE };

    if (user) {
      // degree / bvc_reg_no / mobile come from the users-profile
      // migration; fall back gracefully if the columns are not there.
      let profileRow: any = null;
      {
        const { data, error } = await supabase
          .from("users")
          .select(
            "full_name, email, role, districts, upazilas, assigned_categories, degree, bvc_reg_no, designation, mobile"
          )
          .eq("id", user.id)
          .single();
        if (!error && data) {
          profileRow = data;
        } else {
          const retry = await supabase
            .from("users")
            .select(
              "full_name, email, role, districts, upazilas, assigned_categories, designation"
            )
            .eq("id", user.id)
            .single();
          profileRow = retry.data || null;
        }
      }
      if (profileRow) {
        uDistricts = parseList(profileRow.districts);
        uUpazilas = parseList(profileRow.upazilas);
        uProfile = {
          full_name: profileRow.full_name || "",
          degree: profileRow.degree || "",
          bvc_reg_no: profileRow.bvc_reg_no || "",
          designation: profileRow.designation || "",
          mobile: profileRow.mobile || "",
        };
      }
    }
    setAssignedDistricts(uDistricts);
    setAssignedUpazilas(uUpazilas);
    setProfile(uProfile);

    const [
      { data: farmerData },
      { data: shedData },
      { data: medicineData, error: medicineError },
      { data: rxData, error: rxError },
      { data: userData },
    ] = await Promise.all([
      supabase.from("farmers").select("*").order("farmer_name"),
      supabase.from("farmer_sheds").select("*"),
      supabase.from("medicines").select("*").order("trade_name"),
      rawSupabase
        .from("prescriptions")
        .select("*")
        .order("prescription_date", { ascending: false }),
      supabase.from("users").select("id, full_name, email"),
    ]);

    const allFarmers = farmerData || [];
    if (shedData) {
      const shedsByFarmer: Record<string, any[]> = {};
      shedData.forEach((s: any) => {
        const k = String(s.farmer_id);
        if (!shedsByFarmer[k]) shedsByFarmer[k] = [];
        shedsByFarmer[k].push(s);
      });
      allFarmers.forEach((f: any) => {
        if (shedsByFarmer[String(f.id)])
          f.farmer_sheds = shedsByFarmer[String(f.id)];
      });
    }
    // Area scoping, same rule as FarmersPage: empty assigned list
    // means all; otherwise upazila AND district must match.
    const scopedFarmers = isFullAccess
      ? allFarmers
      : allFarmers.filter((f: any) => {
          const matchUpa =
            uUpazilas.length === 0 || uUpazilas.includes(f.upazila);
          const matchDist =
            uDistricts.length === 0 || uDistricts.includes(f.district);
          return matchUpa && matchDist;
        });

    const loadedMedicines = medicineData || [];
    const loadedRx = sortPrescriptions(rxData || []);
    const loadedUsers = userData || [];

    if (medicineError || rxError) {
      setLoadError(
        (medicineError || rxError)?.message ||
          "Failed to load prescriptions. Please run prescription-migration.sql in Supabase first."
      );
    } else {
      setLoadError("");
    }

    setFarmers(scopedFarmers);
    setMedicines(loadedMedicines);
    setPrescriptions(loadedRx);
    setUsers(loadedUsers);

    cachedPageState = {
      initialized: true,
      userId: uId,
      assignedDistricts: uDistricts,
      assignedUpazilas: uUpazilas,
      profile: uProfile,
      farmers: scopedFarmers,
      medicines: loadedMedicines,
      prescriptions: loadedRx,
      users: loadedUsers,
    };
  }

  // Mount: validate the session user against the cache (AreaPage
  // pattern). getSession is local, so the same user is not delayed.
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
          return;
        }
        cachedPageState = null;
        setFarmers([]);
        setMedicines([]);
        setPrescriptions([]);
        setUsers([]);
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

  // Arriving from Medicine Info "Prescribe" (?medicine=<id>): open a
  // new prescription with that medicine as item 1, dose pre-filled.
  // Placed after the derived lists so the dep array never reads a
  // const before its declaration.
  useEffect(() => {
    if (!cacheVerified || !medicineParam) return;
    if (medicineParamAppliedRef.current) return;
    if (medicines.length === 0) return;
    medicineParamAppliedRef.current = true;
    const med = medicines.find(
      (m: any) => String(m.id) === String(medicineParam)
    );
    startNewPrescription(med || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheVerified, medicines, medicineParam]);

  function blankItem(): RxItem {
    return {
      key: itemKeyRef.current++,
      medicine_id: "",
      medicine_name: "",
      dose_text: "",
      search: "",
      showSuggestions: false,
    };
  }

  function startNewPrescription(prefillMedicine: any) {
    if (!canCreate) return;
    setForm({
      id: null,
      farmer_id: "",
      shed_id: "",
      owner_name: "",
      mobile: "",
      address: "",
      species: "",
      quantity: "",
      prescription_date: todayIso(),
      age_avg_wt: "",
      ss: "",
      td: "",
      advice: "",
      doctor_name: profile.full_name,
      doctor_info: doctorInfoText(profile),
      created_by: null,
    });
    if (prefillMedicine) {
      setItems([
        {
          ...blankItem(),
          medicine_id: String(prefillMedicine.id),
          medicine_name: prefillMedicine.trade_name || "",
          dose_text: doseForMedicine(prefillMedicine, ""),
          search: prefillMedicine.trade_name || "",
        },
      ]);
    } else {
      setItems([blankItem()]);
    }
    setViewMode("info");
  }

  function applyFarmerToForm(farmerId: string) {
    if (!form) return;
    const farmer = farmerById[farmerId] || null;
    if (!farmer) {
      setForm({ ...form, farmer_id: farmerId });
      return;
    }
    const sheds = getShedsForFarmer(farmer);
    const shed = sheds[0];
    const { species, quantity } = speciesAndQuantity(farmer, shed);
    const short =
      sheds.length >= 2 ? getShedShortName(farmer, shed, 0, sheds.length) : "";
    setForm({
      ...form,
      farmer_id: farmerId,
      shed_id:
        sheds.length >= 2 && shed?.id != null ? String(shed.id) : "",
      owner_name: short
        ? `${farmer.farmer_name || ""} - ${short}`
        : farmer.farmer_name || "",
      mobile: farmer.mobile || "",
      address: farmerAddress(farmer),
      species,
      quantity,
    });
  }

  function applyShedToForm(shedId: string) {
    if (!form || !selectedFarmer) return;
    const sheds = getShedsForFarmer(selectedFarmer);
    const index = sheds.findIndex(
      (s: any) => String(s.id) === String(shedId)
    );
    const shed = index >= 0 ? sheds[index] : sheds[0];
    const { species, quantity } = speciesAndQuantity(selectedFarmer, shed);
    const short =
      sheds.length >= 2
        ? getShedShortName(selectedFarmer, shed, index, sheds.length)
        : "";
    setForm({
      ...form,
      shed_id: shedId,
      owner_name: short
        ? `${selectedFarmer.farmer_name || ""} - ${short}`
        : selectedFarmer.farmer_name || "",
      species,
      quantity,
    });
  }

  async function loadItems(prescriptionId: any): Promise<any[]> {
    const { data, error } = await rawSupabase
      .from("prescription_items")
      .select("*")
      .eq("prescription_id", prescriptionId)
      .order("serial");
    if (error) {
      alert(error.message || "Failed to load prescription items.");
      return [];
    }
    return data || [];
  }

  async function openView(rx: any) {
    setViewRx(rx);
    setViewItems([]);
    setLoadingItems(true);
    const list = await loadItems(rx.id);
    setViewItems(list);
    setLoadingItems(false);
  }

  async function openEdit(rx: any) {
    if (!canEditRecord(role, rx.created_by, currentUserId)) {
      alert("You can only edit your own prescriptions.");
      return;
    }
    const farmer = farmerById[String(rx.farmer_id)] || null;
    const sheds = farmer ? getShedsForFarmer(farmer) : [];
    const shedIndex =
      rx.shed_id != null
        ? sheds.findIndex((s: any) => String(s.id) === String(rx.shed_id))
        : -1;
    const short =
      farmer && sheds.length >= 2 && shedIndex >= 0
        ? getShedShortName(farmer, sheds[shedIndex], shedIndex, sheds.length)
        : "";
    setForm({
      id: rx.id,
      farmer_id: rx.farmer_id != null ? String(rx.farmer_id) : "",
      shed_id: rx.shed_id != null ? String(rx.shed_id) : "",
      owner_name:
        rx.owner_name ||
        (farmer
          ? short
            ? `${farmer.farmer_name || ""} - ${short}`
            : farmer.farmer_name || ""
          : ""),
      mobile: rx.mobile || farmer?.mobile || "",
      address: rx.address || farmerAddress(farmer),
      species: rx.species || "",
      quantity: rx.quantity || "",
      prescription_date: String(rx.prescription_date || todayIso()).slice(
        0,
        10
      ),
      age_avg_wt: rx.age_avg_wt || "",
      ss: rx.ss || "",
      td: rx.td || "",
      advice: rx.advice || "",
      // Keep the original doctor snapshot on edit; a new prescription
      // uses the current user's profile.
      doctor_name: rx.doctor_name || profile.full_name,
      doctor_info: rx.doctor_info || doctorInfoText(profile),
      created_by: rx.created_by || null,
    });
    const list = await loadItems(rx.id);
    setItems(
      list.length > 0
        ? list.map((it: any) => ({
            ...blankItem(),
            medicine_id:
              it.medicine_id != null ? String(it.medicine_id) : "",
            medicine_name: it.medicine_name || "",
            dose_text: it.dose_text || "",
            search: it.medicine_name || "",
          }))
        : [blankItem()]
    );
    setViewRx(null);
    setViewMode("info");
  }

  function selectMedicineForItem(itemKey: number, medicine: any) {
    setItems((prev) =>
      prev.map((it) =>
        it.key === itemKey
          ? {
              ...it,
              medicine_id: String(medicine.id),
              medicine_name: medicine.trade_name || "",
              dose_text: doseForMedicine(medicine, form?.species || ""),
              search: medicine.trade_name || "",
              showSuggestions: false,
            }
          : it
      )
    );
  }

  function updateItem(itemKey: number, patch: Partial<RxItem>) {
    setItems((prev) =>
      prev.map((it) => (it.key === itemKey ? { ...it, ...patch } : it))
    );
  }

  async function handleSave() {
    if (saving || !form) return;
    if (!navigator.onLine) {
      alert(
        "You are offline. Prescriptions need internet to save - please try again when you are online."
      );
      return;
    }
    if (!canCreate) {
      alert("You do not have permission to create a prescription.");
      return;
    }
    if (!form.owner_name.trim()) {
      alert("Please select a farmer or type the farmer name.");
      return;
    }
    if (!form.prescription_date) {
      alert("Date is required.");
      return;
    }
    const validItems = items.filter(
      (it) => it.medicine_name.trim() !== ""
    );
    if (validItems.length === 0) {
      alert("Please add at least one medicine.");
      return;
    }
    if (
      form.id != null &&
      !canEditRecord(role, form.created_by, currentUserId)
    ) {
      alert("You can only edit your own prescriptions.");
      return;
    }

    const payload: any = {
      farmer_id: form.farmer_id ? Number(form.farmer_id) : null,
      shed_id: form.shed_id ? Number(form.shed_id) : null,
      owner_name: form.owner_name.trim() || null,
      mobile: form.mobile.trim() || null,
      address: form.address.trim() || null,
      prescription_date: form.prescription_date,
      species: form.species.trim() || null,
      quantity: form.quantity.trim() || null,
      age_avg_wt: form.age_avg_wt.trim() || null,
      ss: form.ss.trim() || null,
      td: form.td.trim() || null,
      advice: form.advice.trim() || null,
      doctor_name: form.doctor_name.trim() || null,
      doctor_info: form.doctor_info.trim() || null,
      updated_at: new Date().toISOString(),
    };

    setSaving(true);
    try {
      let prescriptionId = form.id;
      if (form.id != null) {
        // Legacy rule: editing an old row with no creator stamps the
        // editor as creator.
        if (!form.created_by) payload.created_by = currentUserId || null;
        const { data, error } = await rawSupabase
          .from("prescriptions")
          .update(payload)
          .eq("id", form.id)
          .select()
          .single();
        if (error) throw error;
        updatePrescriptions(
          prescriptions.map((rx: any) =>
            String(rx.id) === String(form.id) ? data : rx
          )
        );
        const { error: deleteError } = await rawSupabase
          .from("prescription_items")
          .delete()
          .eq("prescription_id", form.id);
        if (deleteError) throw deleteError;
      } else {
        const { data, error } = await rawSupabase
          .from("prescriptions")
          .insert([{ ...payload, created_by: currentUserId || null }])
          .select()
          .single();
        if (error) throw error;
        prescriptionId = data.id;
        updatePrescriptions([data, ...prescriptions]);
      }

      const itemRows = validItems.map((it, idx) => ({
        prescription_id: prescriptionId,
        medicine_id: it.medicine_id ? Number(it.medicine_id) : null,
        serial: idx + 1,
        medicine_name: it.medicine_name.trim(),
        dose_text: it.dose_text.trim() || null,
      }));
      const { error: itemError } = await rawSupabase
        .from("prescription_items")
        .insert(itemRows);
      if (itemError) {
        alert(
          itemError.message ||
            "Prescription saved, but medicines could not be saved."
        );
        return;
      }
      setForm(null);
      setItems([]);
      setViewMode("list");
    } catch (err: any) {
      alert(err?.message || "Failed to save prescription.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(rx: any) {
    if (!canEditRecord(role, rx.created_by, currentUserId)) {
      alert("You can only delete your own prescriptions.");
      return;
    }
    const farmer = farmerById[String(rx.farmer_id)];
    if (
      !window.confirm(
        `Delete prescription of "${rx.owner_name || farmer?.farmer_name || "farmer"}" dated ${formatDate(rx.prescription_date)}?`
      )
    )
      return;
    const { error } = await rawSupabase
      .from("prescriptions")
      .delete()
      .eq("id", rx.id);
    if (error) {
      alert(error.message || "Failed to delete prescription.");
      return;
    }
    updatePrescriptions(
      prescriptions.filter((x: any) => String(x.id) !== String(rx.id))
    );
    if (viewRx && String(viewRx.id) === String(rx.id)) setViewRx(null);
  }

  async function handlePrint(rx: any, knownItems?: any[]) {
    const list = knownItems || (await loadItems(rx.id));
    setPrintRx(rx);
    setPrintItems(list);
    window.setTimeout(() => window.print(), 150);
  }


  // Print the pad currently being written (before or after saving).
  function handlePrintPad() {
    if (!form) return;
    setPrintRx({ ...form });
    setPrintItems(
      items
        .filter((it) => it.medicine_name.trim() !== "")
        .map((it) => ({
          medicine_name: it.medicine_name,
          dose_text: it.dose_text,
        }))
    );
    window.setTimeout(() => window.print(), 150);
  }


  const padRef = useRef<HTMLDivElement | null>(null);

  // Render the pad as a JPG photo for sharing (WhatsApp etc.).
  async function padJpegBlob(): Promise<Blob | null> {
    if (!padRef.current) return null;
    return toBlob(padRef.current, {
      quality: 0.95,
      pixelRatio: 2,
      backgroundColor: "#ffffff",
      style: { zoom: "1" } as any,
    });
  }

  async function handleDownloadJpg(ownerName: string, dateText: string) {
    try {
      const dataUrl = padRef.current
        ? await toJpeg(padRef.current, {
            quality: 0.95,
            pixelRatio: 2,
            backgroundColor: "#ffffff",
            style: { zoom: "1" } as any,
          })
        : null;
      if (!dataUrl) return;
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `Prescription-${(ownerName || "Farmer").replace(
        /[^\w\u0980-\u09FF-]+/g,
        "_"
      )}-${dateText || ""}.jpg`;
      a.click();
    } catch {
      alert("Could not create the JPG image. Please try Print instead.");
    }
  }

  async function handleShareJpg(ownerName: string, dateText: string) {
    try {
      const blob = await padJpegBlob();
      if (!blob) return;
      const file = new File(
        [blob],
        `Prescription-${(ownerName || "Farmer").replace(
          /[^\w\u0980-\u09FF-]+/g,
          "_"
        )}-${dateText || ""}.jpg`,
        { type: "image/jpeg" }
      );
      const nav: any = navigator;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "Prescription" });
      } else {
        await handleDownloadJpg(ownerName, dateText);
      }
    } catch {
      // User cancelled the share sheet, or sharing is unavailable.
    }
  }

  function rxFarmerDisplay(rx: any) {
    const farmer = farmerById[String(rx?.farmer_id)] || null;
    const sheds = farmer ? getShedsForFarmer(farmer) : [];
    const shedIndex =
      rx?.shed_id != null
        ? sheds.findIndex((s: any) => String(s.id) === String(rx.shed_id))
        : -1;
    const short =
      farmer && sheds.length >= 2 && shedIndex >= 0
        ? getShedShortName(farmer, sheds[shedIndex], shedIndex, sheds.length)
        : "";
    return {
      ownerName:
        rx?.owner_name ||
        (farmer
          ? short
            ? `${farmer.farmer_name || ""} - ${short}`
            : farmer.farmer_name || ""
          : ""),
      mobile: rx?.mobile || farmer?.mobile || "",
      address: rx?.address || farmerAddress(farmer),
    };
  }

  const inputClass =
    "w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500";
  const labelClass = "block text-xs font-bold text-slate-600 mb-1";
  const smallBtn =
    "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white text-[11px] font-bold shadow-sm transition";



  // The pad is a fixed A4 sheet (794 x 1123 px). On smaller screens
  // the whole sheet scales down proportionally, so it always looks
  // exactly like an A4 page — never stretched longer.
  function PadScaler({ children }: { children: any }) {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const [scale, setScale] = useState(1);
    useEffect(() => {
      const el = wrapRef.current;
      if (!el) return;
      const update = () =>
        setScale(Math.min(1, el.clientWidth / 794));
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);
    return (
      <div ref={wrapRef} className="w-full">
        <div
          className="mx-auto overflow-hidden"
          style={{ width: 794 * scale, height: 1123 * scale }}
        >
          <div
            style={{
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  // The prescription pad itself, same layout as the printed Nourish
  // sample. Editable while writing; read-only in View. Fixed at the
  // 75% scale Abdul settled on.
  function renderPad(data: any, padItems: any[], editable: boolean) {
    const fieldRows: [string, string][] = [
      ["Owner/Farm's Name:", data.owner_name || ""],
      ["Date:", formatDate(data.prescription_date)],
      ["Address:", data.address || ""],
      ["Mobile:", data.mobile || ""],
      ["Species:", data.species || ""],
      ["Age/Avg.wt:", data.age_avg_wt || ""],
      ["Quantity:", data.quantity || ""],
    ];
    const noteField = (
      label: string,
      value: string,
      key: "ss" | "td" | "advice",
      placeholder: string,
      rows: number
    ) => (
      <div>
        <span className="font-bold">{label}</span>
        {editable ? (
          <textarea
            value={value}
            onChange={(e) =>
              form && setForm({ ...form, [key]: e.target.value })
            }
            rows={rows}
            placeholder={placeholder}
            className="w-full bg-transparent outline-none resize-none border-b border-dotted border-slate-400 focus:border-emerald-600 px-1 py-0.5 placeholder:text-slate-500"
          />
        ) : (
          <div className="whitespace-pre-wrap px-1 py-0.5 min-h-[1.4em]">
            {value || ""}
          </div>
        )}
      </div>
    );
    return (
      <PadScaler>
      <div
        ref={padRef}
        className="relative bg-white border border-slate-300 shadow-md w-[794px] h-[1123px] flex flex-col text-slate-900"
      >
        <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <span className="text-slate-100 font-extrabold text-7xl tracking-wide -rotate-[24deg] whitespace-nowrap">
            FARMER FIRST
          </span>
        </div>
        <div className="relative flex-1 flex flex-col">
          {/* Header band like the sample pad: FARMER FIRST left,
              address + hotline centre, NOURISH logo right */}
          <div className="bg-[#f7e3d3] px-5 py-3.5 flex items-center gap-4">
            <div className="text-green-700 font-extrabold text-[22px] leading-[1.05] shrink-0">
              FARMER
              <br />
              FIRST
            </div>
            <div className="flex-1 text-center">
              <img
                src={NOURISH_LOGO}
                alt="NOURISH"
                className="h-12 w-auto mx-auto mb-1"
              />
              <div className="text-[11.5px] leading-snug">
                House: 39, Sonargaon Janapath Road, Sector: 07, Uttara,
                Dhaka-1230, Bangladesh
                <br />
                Tel: +88 02 41090523-27, +88 02 41020301&nbsp; E-mail:
                info@nourish-poultry.com
                <br />
                Web: www.nourish-poultry.com
              </div>
              <div className="mt-1.5 inline-block bg-slate-800 text-white text-[11px] font-bold rounded-full px-2.5 py-0.5">
                Customer Care Hotline: 096 39 525252
              </div>
            </div>
            <div className="w-[110px] shrink-0" />
          </div>

          {/* Body: peach LEFT sidebar with S/S, T/D, Advice like the
              sample; fields + Rx + doctor on the right */}
          <div className="flex flex-1 min-h-0">
            <aside className="w-[178px] shrink-0 bg-[#f7e3d3] px-3.5 py-4 flex flex-col gap-6 text-[14px]">
              {noteField("S/S:", data.ss || "", "ss", "Signs/Symptoms", 6)}
              {noteField(
                "T/D:",
                data.td || "",
                "td",
                "Tentative Diagnosis",
                6
              )}
              <div className="flex-1">
                {noteField(
                  "Advice:",
                  data.advice || "",
                  "advice",
                  "পরামর্শ এখানে লিখুন",
                  10
                )}
              </div>
            </aside>
            <div className="flex-1 flex flex-col min-w-0">

          {/* Farmer fields */}
          <div className="px-6 pt-4 grid grid-cols-2 gap-x-8 gap-y-2.5 text-[14px]">
            {fieldRows.map(([label, value]) => (
              <div key={label} className="flex items-baseline gap-1">
                <span className="font-semibold whitespace-nowrap">
                  {label}
                </span>
                <span className="flex-1 border-b border-dotted border-slate-500 px-1 min-h-[1.15em] font-medium">
                  {value}
                </span>
              </div>
            ))}
          </div>

          {/* Rx medicines */}
          <div className="px-6 pt-4 pb-4 flex-1">
            <div className="font-serif italic font-bold text-2xl">Rx</div>
            <div className="mt-1 space-y-3">
              {padItems.map((it: any, idx: number) => {
                const q = editable
                  ? String(it.search || "").trim().toLowerCase()
                  : "";
                const suggestions =
                  q === ""
                    ? []
                    : medicines
                        .filter((m: any) =>
                          [m.trade_name, m.generic_name, m.company]
                            .filter(Boolean)
                            .some((v: any) =>
                              String(v).toLowerCase().includes(q)
                            )
                        )
                        .slice(0, 12);
                return (
                  <div key={it.key ?? idx}>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-bold text-[15px] shrink-0">
                        #{idx + 1}.
                      </span>
                      {editable ? (
                        <>
                          <div className="relative flex-1">
                            <input
                              type="text"
                              value={it.search}
                              onChange={(e) =>
                                updateItem(it.key, {
                                  search: e.target.value,
                                  medicine_name: e.target.value,
                                  medicine_id: "",
                                  showSuggestions: true,
                                })
                              }
                              onFocus={() =>
                                updateItem(it.key, {
                                  showSuggestions: true,
                                })
                              }
                              onBlur={() =>
                                window.setTimeout(
                                  () =>
                                    updateItem(it.key, {
                                      showSuggestions: false,
                                    }),
                                  150
                                )
                              }
                              placeholder="Medicine name — type to search"
                              className="w-full bg-transparent border-b border-dotted border-slate-400 focus:border-emerald-600 outline-none px-1 py-0.5 text-[15px] font-bold placeholder:font-normal placeholder:text-slate-400"
                            />
                            {it.showSuggestions &&
                              suggestions.length > 0 && (
                                <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                                  {suggestions.map((m: any) => (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() =>
                                        selectMedicineForItem(it.key, m)
                                      }
                                      className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 border-b border-slate-100 last:border-b-0"
                                    >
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
                                    </button>
                                  ))}
                                </div>
                              )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.filter((x) => x.key !== it.key)
                              )
                            }
                            className="text-red-500 hover:text-red-700 text-base leading-none px-1 shrink-0"
                            title="Remove this medicine"
                          >
                            ×
                          </button>
                        </>
                      ) : (
                        <span className="flex-1 border-b border-dotted border-slate-400 px-1 py-0.5 text-[15px] font-bold">
                          {it.medicine_name || ""}
                        </span>
                      )}
                    </div>
                    {editable ? (
                      <textarea
                        value={it.dose_text}
                        onChange={(e) =>
                          updateItem(it.key, { dose_text: e.target.value })
                        }
                        rows={2}
                        placeholder="ডোজ এখানে লিখুন (ওষুধ সিলেক্ট করলে অটো বসবে)"
                        className="w-full bg-transparent outline-none resize-none pl-9 pr-1 py-0.5 text-[14px] leading-snug placeholder:text-slate-400"
                      />
                    ) : (
                      it.dose_text && (
                        <div className="pl-9 pr-1 py-0.5 text-[14px] leading-snug whitespace-pre-wrap">
                          {it.dose_text}
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
            {editable && (
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, blankItem()])
                }
                className="mt-2 inline-flex items-center gap-1.5 border border-dashed border-emerald-600 text-emerald-700 hover:bg-emerald-50 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
              >
                <FaPlus size={11} /> Add Medicine
              </button>
            )}
          </div>

          {/* Footer band: S/S, T/D, Advice on the left, doctor right */}
              {/* Doctor stamp bottom-right, signature space above */}
              <div className="px-6 pb-4 pt-10 text-right">
                <div className="font-bold text-[15px]">
                  {data.doctor_name || ""}
                </div>
                {data.doctor_info && (
                  <div className="text-[12px] leading-snug whitespace-pre-wrap">
                    {data.doctor_info}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-dotted border-slate-500 py-1.5 text-center text-[12.5px]">
            * পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সঙ্গে নিয়ে আসবেন
          </div>
        </div>
      </div>
      </PadScaler>
    );
  }

  if (!cacheVerified) {
    return <div className="p-6 text-center text-slate-500">Loading...</div>;
  }

  return (
    <>
      <div className="rx-screen p-3 sm:p-5 max-w-7xl mx-auto space-y-3">
        <div className="bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-sm sm:text-base font-bold text-slate-800">
              Prescription
            </h1>
            <p className="text-xs text-slate-500">
              Create, view and print farmer prescriptions.
            </p>
          </div>
          {viewMode === "list" && canCreate && (
            <button
              onClick={() => startNewPrescription(null)}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <FaPlus size={11} /> New Prescription
            </button>
          )}
          {viewMode !== "list" && (
            <button
              onClick={() => {
                setForm(null);
                setItems([]);
                setViewMode("list");
              }}
              className="inline-flex items-center gap-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <FaArrowLeft size={11} /> Back to List
            </button>
          )}
        </div>

        {loadError && (
          <div className="bg-red-50 border border-red-300 rounded-xl px-3.5 py-2.5 text-xs text-red-700">
            {loadError}
          </div>
        )}

        {viewMode === "list" && (
          <div className="bg-white border border-slate-300 rounded-xl shadow-sm overflow-hidden">
            <div className="bg-slate-100 border-b border-slate-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-bold text-slate-800">
                Prescriptions ({filteredPrescriptions.length})
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by farmer name"
                className="w-full sm:w-64 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 bg-white"
              />
            </div>
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Loading...
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-slate-200">
                    <tr>
                      {[
                        "SL",
                        "Date",
                        "Farmer",
                        "Species",
                        "Quantity",
                        "Doctor",
                        "Action",
                      ].map((h) => (
                        <th
                          key={h}
                          className={`border border-slate-300 px-2 py-1.5 ${
                            h === "Action" ? "text-center" : "text-left"
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPrescriptions.map((rx: any, idx: number) => {
                      const farmer = farmerById[String(rx.farmer_id)];
                      const editable = canEditRecord(
                        role,
                        rx.created_by,
                        currentUserId
                      );
                      return (
                        <tr
                          key={rx.id}
                          className={`${
                            idx % 2 === 0 ? "bg-white" : "bg-slate-100"
                          } hover:bg-emerald-100`}
                        >
                          <td className="border border-slate-300 px-2 py-1.5">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                            {formatDate(rx.prescription_date)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                            {rx.owner_name || farmer?.farmer_name || "-"}
                            {farmer?.upazila ? (
                              <span className="block text-[11px] font-normal text-slate-500">
                                {farmer.upazila}
                              </span>
                            ) : null}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5">
                            {rx.species || "-"}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5">
                            {rx.quantity || "-"}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5">
                            {rx.doctor_name ||
                              userNameById[String(rx.created_by)] ||
                              "-"}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 text-center whitespace-nowrap">
                            <button
                              onClick={() => openView(rx)}
                              className={`${smallBtn} bg-blue-600 hover:bg-blue-700 mr-1`}
                            >
                              <FaEye size={11} /> View
                            </button>
                            <button
                              onClick={() => handlePrint(rx)}
                              className={`${smallBtn} bg-teal-600 hover:bg-teal-700 mr-1`}
                            >
                              <FaPrint size={11} /> Print
                            </button>
                            {editable && (
                              <>
                                <button
                                  onClick={() => openEdit(rx)}
                                  className={`${smallBtn} bg-violet-600 hover:bg-violet-700 mr-1`}
                                >
                                  <FaEdit size={11} /> Edit
                                </button>
                                <button
                                  onClick={() => handleDelete(rx)}
                                  className={`${smallBtn} bg-red-600 hover:bg-red-700`}
                                >
                                  <FaTrash size={11} /> Delete
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPrescriptions.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="border border-slate-300 px-2 py-3 text-center text-slate-500"
                        >
                          No prescriptions found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {viewMode === "info" && form && (
          <div className="bg-white border border-slate-300 rounded-xl shadow-sm p-3.5 space-y-3">
            <h2 className="text-sm font-bold text-slate-800">
              {form.id != null ? "Edit Prescription" : "New Prescription"} —
              Step 1: Farmer & Farm Info
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <label className={labelClass}>
                  Farmer *{" "}
                  <span className="font-normal text-slate-400">
                    (search & select, or type manually)
                  </span>
                </label>
                <input
                  type="text"
                  value={form.owner_name}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      owner_name: e.target.value,
                      farmer_id: "",
                      shed_id: "",
                    });
                    setShowFarmerSuggestions(true);
                  }}
                  onFocus={() => setShowFarmerSuggestions(true)}
                  onBlur={() =>
                    window.setTimeout(
                      () => setShowFarmerSuggestions(false),
                      150
                    )
                  }
                  placeholder="Type farmer name to search, or write manually"
                  className={inputClass}
                />
                {showFarmerSuggestions &&
                  form.owner_name.trim() !== "" &&
                  !form.farmer_id && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                      {farmers
                        .filter((f: any) =>
                          [f.farmer_name, f.mobile, f.village, f.upazila]
                            .filter(Boolean)
                            .some((v: any) =>
                              String(v)
                                .toLowerCase()
                                .includes(
                                  form.owner_name.trim().toLowerCase()
                                )
                            )
                        )
                        .slice(0, 12)
                        .map((f: any) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              applyFarmerToForm(String(f.id));
                              setShowFarmerSuggestions(false);
                            }}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 border-b border-slate-100 last:border-b-0"
                          >
                            <span className="block text-xs font-bold text-emerald-700">
                              {f.farmer_name || "Farmer"}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {[f.village, f.upazila, f.mobile]
                                .filter(Boolean)
                                .join(" • ")}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
              </div>
              {selectedSheds.length >= 2 && (
                <div>
                  <label className={labelClass}>Shed</label>
                  <SearchableSelect
                    value={form.shed_id}
                    onChange={(v: string) => applyShedToForm(v)}
                    placeholder="Select Shed"
                    options={selectedSheds.map((s: any, i: number) => ({
                      value: String(s.id),
                      label: getShedShortName(
                        selectedFarmer,
                        s,
                        i,
                        selectedSheds.length
                      ),
                    }))}
                  />
                </div>
              )}
              <div>
                <label className={labelClass}>Mobile</label>
                <input
                  type="text"
                  value={form.mobile}
                  onChange={(e) =>
                    setForm({ ...form, mobile: e.target.value })
                  }
                  placeholder="Mobile number"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  placeholder="Village, Union, Upazila, District"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Species</label>
                <input
                  type="text"
                  value={form.species}
                  onChange={(e) =>
                    setForm({ ...form, species: e.target.value })
                  }
                  placeholder="e.g. Layer"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Quantity</label>
                <input
                  type="text"
                  value={form.quantity}
                  onChange={(e) =>
                    setForm({ ...form, quantity: e.target.value })
                  }
                  placeholder="e.g. 6,000 Layer"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Date *</label>
                <input
                  type="date"
                  value={form.prescription_date}
                  onChange={(e) =>
                    setForm({ ...form, prescription_date: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Age/Avg.wt</label>
                <input
                  type="text"
                  value={form.age_avg_wt}
                  onChange={(e) =>
                    setForm({ ...form, age_avg_wt: e.target.value })
                  }
                  placeholder="e.g. 25 weeks / 1.8 kg"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  setForm(null);
                  setItems([]);
                  setViewMode("list");
                }}
                className="px-3 py-1.5 rounded text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (!form.owner_name.trim()) {
                    alert(
                      "Please select a farmer or type the farmer name first."
                    );
                    return;
                  }
                  if (!form.prescription_date) {
                    alert("Please select the prescription date.");
                    return;
                  }
                  setViewMode("pad");
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded text-xs font-semibold"
              >
                Process to Prescription →
              </button>
            </div>
          </div>
        )}

        {viewMode === "pad" && form && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => setViewMode("info")}
                className="inline-flex items-center gap-1.5 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
              >
                <FaArrowLeft size={11} /> Back to Info
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() =>
                    handleDownloadJpg(
                      form.owner_name,
                      form.prescription_date
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaImage size={11} /> JPG
                </button>
                <button
                  onClick={() =>
                    handleShareJpg(form.owner_name, form.prescription_date)
                  }
                  className="inline-flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaShareAlt size={11} /> Share
                </button>
                <button
                  onClick={handlePrintPad}
                  className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaPrint size={11} /> Print
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-1.5 rounded-lg text-xs font-semibold"
                >
                  {saving ? "Saving..." : "Save Prescription"}
                </button>
              </div>
            </div>
            {renderPad(form, items, true)}
          </div>
        )}
      </div>

      {/* View modal — the pad itself, like the physical prescription */}
      {viewRx && (
        <div className="rx-screen fixed inset-0 z-50 h-[100dvh] flex items-start sm:items-center justify-center bg-black/50 p-3 pt-4 sm:pt-3">
          <div className="bg-slate-100 rounded-xl shadow-xl w-full max-w-3xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-300 bg-white sticky top-0 z-10">
              <h2 className="text-sm font-bold text-slate-800">
                Prescription —{" "}
                {rxFarmerDisplay(viewRx).ownerName || ""}
              </h2>
              <button
                onClick={() => setViewRx(null)}
                className="w-8 h-8 shrink-0 rounded-full bg-red-100 hover:bg-red-200 text-red-600 font-bold text-lg leading-none"
                title="Close"
              >
                ×
              </button>
            </div>
            <div className="p-3 space-y-3">
              {loadingItems ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Loading...
                </div>
              ) : (
                renderPad(
                    {
                      ...viewRx,
                      owner_name: rxFarmerDisplay(viewRx).ownerName,
                      mobile: rxFarmerDisplay(viewRx).mobile,
                      address: rxFarmerDisplay(viewRx).address,
                    },
                    viewItems,
                    false
                  )
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  onClick={() =>
                    handleDownloadJpg(
                      rxFarmerDisplay(viewRx).ownerName,
                      viewRx.prescription_date
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaImage size={11} /> JPG
                </button>
                <button
                  onClick={() =>
                    handleShareJpg(
                      rxFarmerDisplay(viewRx).ownerName,
                      viewRx.prescription_date
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaShareAlt size={11} /> Share
                </button>
                <button
                  onClick={() => handlePrint(viewRx, viewItems)}
                  className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <FaPrint size={11} /> Print
                </button>
                {canEditRecord(role, viewRx.created_by, currentUserId) && (
                  <>
                    <button
                      onClick={() => openEdit(viewRx)}
                      className="inline-flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                    >
                      <FaEdit size={11} /> Edit
                    </button>
                    <button
                      onClick={() => handleDelete(viewRx)}
                      className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                    >
                      <FaTrash size={11} /> Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print pad — Nourish sample layout, shown only when printing */}
      {printRx && (
        <div id="rx-print" className="hidden print:block bg-white text-black">
          {(() => {
            const disp = rxFarmerDisplay(printRx);
            const field = (label: string, value: any) => (
              <div className="flex items-baseline gap-1">
                <span className="font-semibold whitespace-nowrap">
                  {label}
                </span>
                <span className="flex-1 border-b border-dotted border-slate-500 px-1 min-h-[1.1em]">
                  {value || ""}
                </span>
              </div>
            );
            return (
              <div className="p-2">
                <div className="bg-[#f7e3d3] px-4 py-3 flex items-center gap-4">
                  <div className="text-green-700 font-extrabold text-[20px] leading-[1.05] shrink-0">
                    FARMER
                    <br />
                    FIRST
                  </div>
                  <div className="flex-1 text-center">
                    <img
                      src={NOURISH_LOGO}
                      alt="NOURISH"
                      className="h-12 w-auto mx-auto mb-1"
                    />
                    <div className="text-[11px] leading-snug">
                      House: 39, Sonargaon Janapath Road, Sector: 07, Uttara,
                      Dhaka-1230, Bangladesh
                      <br />
                      Tel: +88 02 41090523-27, +88 02 41020301 E-mail:
                      info@nourish-poultry.com
                      <br />
                      Web: www.nourish-poultry.com
                    </div>
                    <div className="mt-1 inline-block bg-slate-800 text-white text-[11px] font-bold rounded-full px-2.5 py-0.5">
                      Customer Care Hotline: 096 39 525252
                    </div>
                  </div>
                  <div className="w-[100px] shrink-0" />
                </div>

                <div className="flex">
                  <aside className="w-[150px] shrink-0 bg-[#f7e3d3] px-3 py-3 text-[12px] space-y-5">
                    <div>
                      <span className="font-bold">S/S:</span>{" "}
                      <span className="whitespace-pre-wrap">
                        {printRx.ss || ""}
                      </span>
                    </div>
                    <div>
                      <span className="font-bold">T/D:</span>{" "}
                      <span className="whitespace-pre-wrap">
                        {printRx.td || ""}
                      </span>
                    </div>
                    <div>
                      <span className="font-bold">Advice:</span>{" "}
                      <span className="whitespace-pre-wrap">
                        {printRx.advice || ""}
                      </span>
                    </div>
                  </aside>
                  <div className="flex-1 min-w-0 pl-4">

                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 mt-3 text-[12px]">
                  {field("Owner/Farm's Name:", disp.ownerName)}
                  {field("Date:", formatDate(printRx.prescription_date))}
                  {field("Address:", disp.address)}
                  {field("Mobile:", disp.mobile)}
                  {field("Species:", printRx.species)}
                  {field("Age/Avg.wt:", printRx.age_avg_wt)}
                  {field("Quantity:", printRx.quantity)}
                </div>

                <div className="mt-3 min-h-[52vh]">
                  <div className="font-serif italic font-bold text-lg">
                    Rx
                  </div>
                  <ol className="mt-1 space-y-2.5 text-[13px]">
                    {printItems.map((it: any, idx: number) => (
                      <li key={it.id ?? idx}>
                        <span className="font-bold">
                          {idx + 1}. {it.medicine_name}
                        </span>
                        {it.dose_text && (
                          <span className="block pl-5 whitespace-pre-wrap">
                            {it.dose_text}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="mt-10 text-right text-[12px]">
                  <div className="font-bold text-[13px]">
                    {printRx.doctor_name || ""}
                  </div>
                  {printRx.doctor_info && (
                    <div className="whitespace-pre-wrap text-[11px]">
                      {printRx.doctor_info}
                    </div>
                  )}
                </div>
                  </div>
                </div>

                <div className="mt-6 border-t border-dotted border-slate-500 pt-1.5 text-center text-[12px]">
                  * পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সঙ্গে নিয়ে আসবেন
                </div>
              </div>
            );
          })()}
        </div>
      )}

      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body * { visibility: hidden; }
          #rx-print, #rx-print * { visibility: visible; }
          #rx-print {
            display: block !important;
            zoom: 0.92;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}</style>
    </>
  );
}

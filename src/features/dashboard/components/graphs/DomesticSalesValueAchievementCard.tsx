import React, { useState, useEffect } from "react";
import { defaultConfig, API_ENDPOINTS } from "@/src/services/api.config";
import { useSessionId, queuedFetch } from "./dashboardHooks";
import { Loader2, Download, ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import toast from "react-hot-toast";
import { apiService } from "@/src/services/api.service";
import { SalesSummaryPeriodFilter, PeriodFilterValue } from "./SalesSummaryPeriodFilter";
import { RobotReadingLoader } from "./RobotReadingLoader";

const TABS = [
  { id: "s1", label: "Sheet 1", title: "Domestic Sales Value Achievement" },
  { id: "s2", label: "Sheet 2", title: "Sales Number's" },
  { id: "s3", label: "Sheet 3", title: "Sales Report by Values" },
  { id: "s4", label: "Sheet 4", title: "Sales Summary in No's & Values" },
];

interface DomesticSalesRow {
  market_segment: string;
  prev_year_actual_month: number;
  prev_year_actual_mtd: number;
  target: number;
  actual: number;
  achievement_pct: number;
  sale_for_the_day: number;
  growth_over_lysmt: number;
  is_total?: boolean;
}

interface DomesticZoneAchievementRow {
  zone: string;
  prev_year_actual_month: number;
  prev_year_actual_mtd: number;
  target: number;
  actual: number;
  achievement_pct: number;
  sale_for_the_day: number;
  growth_over_lysmt: number;
  is_total?: boolean;
}

interface SalesReportByValuesRow {
  zone: string;
  prev_4w: number;
  prev_23w: number;
  prev_total: number;
  target_4w: number;
  target_23w: number;
  target_total: number;
  actual_4w: number;
  actual_23w: number;
  actual_total: number;
  achievement_pct: number;
  sale_for_the_day: number;
  asking_rate: number;
  achvt_4w: number;
  achvt_23w: number;
  achvt_total: number;
  is_total?: boolean;
}

interface SalesNumbersRow {
  category: string;
  prev_year_act: number;
  target: number;
  total: number;
  achievement_pct: number;
  today: number;
  dealer: number;
  distributor: number;
  fleet: number;
  others: number;
  oem_target: number;
  oem_actual: number;
  stu_target: number;
  stu_actual: number;
  def_target: number;
  def_actual: number;
  domestic_target: number;
  domestic_actual: number;
  domestic_achv_pct: number;
  is_total?: boolean;
}

const CATEGORY_LABEL_MAP: Record<string, string> = {
  "0": "TRUCK",
  "1": "LCV",
  "2": "CAR",
  "3": "JEEP",
  "4": "TRACTOR",
  "5": "TRACTOR",
  "6": "3W",
  "7": "FARM",
  "A": "ADV",
  "B": "2W / SCOOTER",
  "C": "LCV",
  "D": "OTR / DUMPER",
  "E": "OTR / EARTHMOVER",
  "F": "FARM / TRACTOR",
  "H": "3W",
  "I": "INDUSTRIAL",
  "J": "JEEP / SUV",
  "K": "CRANE / FORKLIFT",
  "L": "LIGHT TRUCK",
  "M": "2W / MOTORCYCLE",
  "MOTOR": "2W / MOTORCYCLE",
  "N": "LCV / BUS",
  "O": "OTR",
  "P": "CAR",
  "Q": "3W / QUAD",
  "R": "SPECIAL / ROLLER",
  "S": "2W / SCOOTER",
  "T": "TRACTOR",
  "TBB": "TRUCK",
  "TBR": "TRUCK",
  "TRACTOR": "TRACTOR",
  "V": "COMMERCIAL / OTR",
  "Y": "INDUSTRIAL",
  "Z": "RETREAD",
};

const formatCategoryName = (rawCategory: string): string => {
  if (!rawCategory) return "Unknown";
  const trimmed = rawCategory.trim();
  if (trimmed.toLowerCase() === "total") return "Total";

  const parts = trimmed.split(/\s*-\s*/);
  if (parts.length >= 2) {
    const code = parts[0].trim().toUpperCase();
    const construction = parts.slice(1).join(" - ").trim().toUpperCase();
    const mapped = CATEGORY_LABEL_MAP[code] || parts[0].trim();
    return `${mapped} - ${construction}`;
  } else {
    const code = trimmed.toUpperCase();
    return CATEGORY_LABEL_MAP[code] || trimmed;
  }
};

interface SalesSummaryNoValuesRow {
  zone: string;
  row_type: "Actual" | "Target" | "Achv %" | string;
  val_4w: number;
  val_23w: number;
  val_total: number;
  tbb: number;
  tbr: number;
  lcv_b: number;
  lcv_r: number;
  scv_b: number;
  scv_r: number;
  car_b: number;
  car_r: number;
  jeep_b: number;
  jeep_r: number;
  tr_fro: number;
  tr_rear: number;
  tr_trail: number;
  adv: number;
  three_whlrs: number;
  scooter: number;
  motor: number;
  is_total?: boolean;
}

interface MetaInfo {
  month_abbr: string;
  prev_year_label: string;
  curr_year_label: string;
  day_label: string;
  curr_year_short?: string;
  title_label?: string;
  prev_year_tooltip?: string;
  curr_year_tooltip?: string;
}

interface MonthItem {
  month_no: number;
  month_name: string;
}

const DEFAULT_MONTHS: MonthItem[] = [
  { month_no: 1, month_name: "JAN" },
  { month_no: 2, month_name: "FEB" },
  { month_no: 3, month_name: "MAR" },
  { month_no: 4, month_name: "APR" },
  { month_no: 5, month_name: "MAY" },
  { month_no: 6, month_name: "JUN" },
  { month_no: 7, month_name: "JUL" },
  { month_no: 8, month_name: "AUG" },
  { month_no: 9, month_name: "SEP" },
  { month_no: 10, month_name: "OCT" },
  { month_no: 11, month_name: "NOV" },
  { month_no: 12, month_name: "DEC" },
];

const fmtNum = (v: number | undefined | null) => {
  if (v === undefined || v === null) return "0.00";
  return Number(v).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const fmtCell = (v: number | undefined | null) => {
  if (v === undefined || v === null || Number(v) === 0) return "";
  return Number(v).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const fmtInt = (v: number | undefined | null) => {
  if (v === undefined || v === null) return "0";
  return Math.round(Number(v)).toLocaleString("en-IN");
};

const fmtPct = (v: number | undefined | null) => {
  if (v === undefined || v === null || Number(v) === 0) return "0%";
  return `${Math.round(Number(v))}%`;
};

export const DomesticSalesValueAchievementCard = () => {
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const activeTab = TABS[activeTabIndex].id;

  // Dedicated Sheet 1 state
  const curDate = new Date();
  const curMoNum = curDate.getMonth() + 1;
  const curYrNum = curDate.getFullYear();
  const curMoName = DEFAULT_MONTHS.find((m) => m.month_no === curMoNum)?.month_name || "NOV";

  const [sheet1Data, setSheet1Data] = useState<DomesticSalesRow[]>([]);
  const [sheet1ZoneData, setSheet1ZoneData] = useState<DomesticZoneAchievementRow[]>([]);
  const [months, setMonths] = useState<MonthItem[]>(DEFAULT_MONTHS);
  const [selectedMonthNo, setSelectedMonthNo] = useState<number>(curMoNum);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>({
    mode: "month",
    selectedMonths: [curMoNum],
    selectedYear: curYrNum,
    label: `${curMoName} ${curYrNum}`,
  });
  const [pendingDateRange, setPendingDateRange] = useState<PeriodFilterValue | null>(null);
  const [meta, setMeta] = useState<MetaInfo>({
    month_abbr: curMoName,
    prev_year_label: `${curMoName}-${String(curYrNum - 1).slice(-2)} Actual`,
    curr_year_label: `Actual Sale for ${curMoName}-${String(curYrNum).slice(-2)}`,
    day_label: "Sale for day",
  });
  const [isSheet1Loading, setIsSheet1Loading] = useState<boolean>(true);

  // Dedicated Sheet 2 state (Sales Number's)
  const [sheet2Data, setSheet2Data] = useState<SalesNumbersRow[]>([]);
  const [isSheet2Loading, setIsSheet2Loading] = useState<boolean>(false);

  // Dedicated Sheet 3 state (Sales Report by Values)
  const [sheet3Data, setSheet3Data] = useState<SalesReportByValuesRow[]>([]);
  const [isSheet3Loading, setIsSheet3Loading] = useState<boolean>(false);

  // Dedicated Sheet 4 state (Sales Summary in No's & Values)
  const [sheet4Data, setSheet4Data] = useState<SalesSummaryNoValuesRow[]>([]);
  const [isSheet4Loading, setIsSheet4Loading] = useState<boolean>(false);

  // Sheets fallback preview state (if needed)
  const [previewData, setPreviewData] = useState<Record<string, any> | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const sessionId = useSessionId();

  const buildPeriodQueryParams = (filter: PeriodFilterValue) => {
    let q = "";
    if (filter.mode === "date_range" && filter.startDate && filter.endDate) {
      q += `&start_date=${encodeURIComponent(filter.startDate)}&end_date=${encodeURIComponent(filter.endDate)}`;
    } else if (filter.selectedMonths && filter.selectedMonths.length > 0) {
      if (filter.selectedMonths.length === 1) {
        q += `&month=${encodeURIComponent(filter.selectedMonths[0])}&year=${encodeURIComponent(filter.selectedYear)}`;
      } else {
        q += `&months=${encodeURIComponent(filter.selectedMonths.join(","))}&year=${encodeURIComponent(filter.selectedYear)}`;
      }
    }
    return q;
  };

  // Fetch dedicated Sheet 1 data
  const fetchSheet1Data = async (filterOverride?: PeriodFilterValue) => {
    setIsSheet1Loading(true);
    try {
      if (!sessionId || sessionId === "null") {
        setIsSheet1Loading(false);
        return;
      }

      const activeFilter = filterOverride || periodFilter;
      const storedUid = localStorage.getItem("user_id");
      let url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.DOMESTIC_SALES_VALUE_ACHIEVEMENT}?session_id=${sessionId}${buildPeriodQueryParams(activeFilter)}`;
      if (storedUid) {
        url += `&user_id=${encodeURIComponent(storedUid)}`;
      }

      const response = await queuedFetch(url);
      const json = await response.json();

      if (json.status === "success") {
        if (json.data && Array.isArray(json.data)) {
          setSheet1Data(json.data);
        } else {
          setSheet1Data([]);
        }

        if (json.zone_data && Array.isArray(json.zone_data)) {
          setSheet1ZoneData(json.zone_data);
        } else {
          setSheet1ZoneData([]);
        }

        if (json.months && Array.isArray(json.months)) {
          setMonths(json.months);
        }
        if (json.selected_month) {
          setSelectedMonthNo(json.selected_month);
        }
        if (json.meta) {
          setMeta(json.meta);
        }
      } else {
        setSheet1Data([]);
        setSheet1ZoneData([]);
      }
    } catch (e) {
      console.error("Error fetching domestic sales value achievement", e);
      setSheet1Data([]);
      setSheet1ZoneData([]);
    } finally {
      setIsSheet1Loading(false);
    }
  };

  // Fetch dedicated Sheet 2 data (Sales Number's)
  const fetchSheet2Data = async (filterOverride?: PeriodFilterValue) => {
    setIsSheet2Loading(true);
    try {
      if (!sessionId || sessionId === "null") {
        setIsSheet2Loading(false);
        return;
      }

      const activeFilter = filterOverride || periodFilter;
      let url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.SALES_NUMBERS_REPORT}?session_id=${sessionId}${buildPeriodQueryParams(activeFilter)}`;

      const response = await queuedFetch(url);
      const json = await response.json();

      if (json.status === "success" && json.data) {
        setSheet2Data(json.data);
        if (json.months && Array.isArray(json.months)) {
          setMonths(json.months);
        }
        if (json.selected_month) {
          setSelectedMonthNo(json.selected_month);
        }
        if (json.meta) {
          setMeta(json.meta);
        }
      } else {
        setSheet2Data([]);
      }
    } catch (e) {
      console.error("Error fetching sales numbers report", e);
      setSheet2Data([]);
    } finally {
      setIsSheet2Loading(false);
    }
  };

  // Fetch dedicated Sheet 3 data (Sales Report by Values)
  const fetchSheet3Data = async (filterOverride?: PeriodFilterValue) => {
    setIsSheet3Loading(true);
    try {
      if (!sessionId || sessionId === "null") {
        setIsSheet3Loading(false);
        return;
      }

      const activeFilter = filterOverride || periodFilter;
      let url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.SALES_REPORT_BY_VALUES}?session_id=${sessionId}${buildPeriodQueryParams(activeFilter)}`;

      const response = await queuedFetch(url);
      const json = await response.json();

      if (json.status === "success" && json.data) {
        setSheet3Data(json.data);
        if (json.months && Array.isArray(json.months)) {
          setMonths(json.months);
        }
        if (json.selected_month) {
          setSelectedMonthNo(json.selected_month);
        }
        if (json.meta) {
          setMeta(json.meta);
        }
      } else {
        setSheet3Data([]);
      }
    } catch (e) {
      console.error("Error fetching sales report by values", e);
      setSheet3Data([]);
    } finally {
      setIsSheet3Loading(false);
    }
  };

  // Fetch dedicated Sheet 4 data (Sales Summary in No's & Values)
  const fetchSheet4Data = async (filterOverride?: PeriodFilterValue) => {
    setIsSheet4Loading(true);
    try {
      if (!sessionId || sessionId === "null") {
        setIsSheet4Loading(false);
        return;
      }

      const activeFilter = filterOverride || periodFilter;
      let url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.SALES_SUMMARY_NO_VALUES}?session_id=${sessionId}${buildPeriodQueryParams(activeFilter)}`;

      const response = await queuedFetch(url);
      const json = await response.json();

      if (json.status === "success" && json.data) {
        setSheet4Data(json.data);
        if (json.months && Array.isArray(json.months)) {
          setMonths(json.months);
        }
        if (json.selected_month) {
          setSelectedMonthNo(json.selected_month);
        }
        if (json.meta) {
          setMeta(json.meta);
        }
      } else {
        setSheet4Data([]);
      }
    } catch (e) {
      console.error("Error fetching sales summary no values", e);
      setSheet4Data([]);
    } finally {
      setIsSheet4Loading(false);
    }
  };

  // Fetch sheets fallback preview data when needed
  const fetchPreviewOtherSheets = async () => {
    if (previewData) return;
    setIsPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await queuedFetch(`${defaultConfig.baseUrl}${API_ENDPOINTS.REPORTS.EXPORT_DOMESTIC_SALES_PREVIEW}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const json = await res.json();
      if (json.status === "success") {
        setPreviewData(json.sections);
      } else {
        setPreviewError(json.message || "No data available for preview.");
      }
    } catch (err: any) {
      setPreviewError(err.message || "No preview data available.");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  useEffect(() => {
    if (activeTabIndex === 0) {
      fetchSheet1Data();
    } else if (activeTabIndex === 1) {
      fetchSheet2Data();
    } else if (activeTabIndex === 2) {
      fetchSheet3Data();
    } else if (activeTabIndex === 3) {
      fetchSheet4Data();
    } else {
      fetchPreviewOtherSheets();
    }
  }, [sessionId, activeTabIndex]);

  const triggerSheetFetch = (val: PeriodFilterValue) => {
    if (activeTabIndex === 0) {
      fetchSheet1Data(val);
    } else if (activeTabIndex === 1) {
      fetchSheet2Data(val);
    } else if (activeTabIndex === 2) {
      fetchSheet3Data(val);
    } else if (activeTabIndex === 3) {
      fetchSheet4Data(val);
    }
  };

  const handlePeriodFilterChange = (newVal: PeriodFilterValue) => {
    setPeriodFilter(newVal);
    if (newVal.selectedMonths && newVal.selectedMonths.length === 1) {
      setSelectedMonthNo(newVal.selectedMonths[0]);
    }
    if (newVal.mode === "date_range") {
      setPendingDateRange(newVal);
      return;
    }
    setPendingDateRange(null);
    triggerSheetFetch(newVal);
  };

  const handleConfirmDateRange = () => {
    if (!pendingDateRange) return;
    const confirmed = pendingDateRange;
    setPendingDateRange(null);
    triggerSheetFetch(confirmed);
  };

  const handleCancelDateRange = () => {
    const defaultVal: PeriodFilterValue = {
      mode: "month",
      selectedMonths: [curMoNum],
      selectedYear: curYrNum,
      label: `${curMoName} ${curYrNum}`,
    };
    setPendingDateRange(null);
    setPeriodFilter(defaultVal);
    setSelectedMonthNo(curMoNum);
    triggerSheetFetch(defaultVal);
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDownloading(true);
    const toastId = toast.loading("Generating full Excel report...");
    try {
      const now = new Date();
      const payload: Record<string, any> = {
        session_id: sessionId,
        year: periodFilter.selectedYear,
        day: now.getDate(),
      };
      if (periodFilter.mode === "date_range" && periodFilter.startDate && periodFilter.endDate) {
        payload.start_date = periodFilter.startDate;
        payload.end_date = periodFilter.endDate;
      } else if (periodFilter.selectedMonths.length > 1) {
        payload.months = periodFilter.selectedMonths;
      } else {
        payload.month = periodFilter.selectedMonths[0] || selectedMonthNo;
      }

      await apiService.download(
        API_ENDPOINTS.REPORTS.EXPORT_DOMESTIC_SALES,
        payload,
        `Summary_Revised_${periodFilter.label.replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx`
      );
      toast.success("Downloaded!", { id: toastId });
    } catch (err: any) {
      toast.error(err.message || "Failed to download report", { id: toastId });
    } finally {
      setIsDownloading(false);
    }
  };

  const currentOtherSection = previewData?.[activeTab];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col relative z-30">
      {/* Header Toolbar */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 bg-slate-50 gap-3 rounded-t-2xl relative z-20">
        <h3 className="font-bold text-slate-800 text-base w-36 shrink-0">Sales Summary</h3>

        {/* Carousel Controls Inline */}
        <div className="flex items-center gap-4 flex-1 justify-center">
          <button
            onClick={() => setActiveTabIndex((prev) => (prev > 0 ? prev - 1 : TABS.length - 1))}
            className="p-1.5 rounded-full hover:bg-slate-200 text-slate-600 transition-colors focus:outline-none cursor-pointer"
            title="Previous Sheet"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-slate-800 text-center">
              {TABS[activeTabIndex].title}
            </span>
            <div className="flex gap-1.5 mt-1.5">
              {TABS.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveTabIndex(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 focus:outline-none cursor-pointer ${activeTabIndex === idx ? "w-4 bg-indigo-600" : "w-1.5 bg-slate-300"
                    }`}
                />
              ))}
            </div>
          </div>

          <button
            onClick={() => setActiveTabIndex((prev) => (prev < TABS.length - 1 ? prev + 1 : 0))}
            className="p-1.5 rounded-full hover:bg-slate-200 text-slate-600 transition-colors focus:outline-none cursor-pointer"
            title="Next Sheet"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Right Action Toolbar: Month Selector + Download */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Period Filter for Sheet 1, Sheet 2, Sheet 3 & Sheet 4 */}
          {(activeTabIndex === 0 || activeTabIndex === 1 || activeTabIndex === 2 || activeTabIndex === 3) && (
            <SalesSummaryPeriodFilter
              value={periodFilter}
              onChange={handlePeriodFilterChange}
              disabled={
                activeTabIndex === 0
                  ? (isSheet1Loading || isSheet3Loading)
                  : activeTabIndex === 1
                    ? isSheet2Loading
                    : activeTabIndex === 2
                      ? isSheet3Loading
                      : isSheet4Loading
              }
              masterMonths={months}
            />
          )}

          {/* Download Full Excel Button */}
          <button
            onClick={handleDownload}
            disabled={isDownloading || (activeTabIndex === 0 ? isSheet1Loading : activeTabIndex === 1 ? isSheet2Loading : activeTabIndex === 2 ? isSheet3Loading : isPreviewLoading)}
            title="Download Full Report as Excel"
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-600 transition-colors focus:outline-none cursor-pointer"
          >
            <Download className={`w-4 h-4 ${isDownloading ? "animate-bounce" : ""}`} />
          </button>
        </div>
      </div>

      {/* Sheet Content Area */}
      <div className="overflow-x-auto rounded-b-2xl" style={{ maxHeight: "360px" }}>
        {pendingDateRange ? (
          <div className="flex flex-col items-center justify-center min-h-[220px] p-6 text-center gap-4">
            <p className="max-w-lg text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
              Hi, you have asked for details about a particular date. I will need some time to read the enormous dataset and fetch the relevant details for you. Are you willing to give me a few minutes?
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleCancelDateRange}
                className="px-5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={handleConfirmDateRange}
                className="px-5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors cursor-pointer"
              >
                Yes
              </button>
            </div>
          </div>
        ) : activeTabIndex === 0 ? (
          /* ================= SHEET 1: Domestic Sales Value Achievement ================= */
          isSheet1Loading ? (
            periodFilter.mode === "date_range" ? (
              <RobotReadingLoader message="Calculating domestic sales value achievement..." />
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[200px]">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                <span className="text-xs text-slate-500 mt-2 font-medium">Calculating domestic sales value achievement...</span>
              </div>
            )
          ) : sheet1Data.length > 0 ? (
            <table className="w-full text-xs border-collapse min-w-[700px] bg-white">
              <thead>
                {/* Banner Header Title Row */}
                <tr>
                  <th
                    colSpan={8}
                    className="bg-[#dcfcfc] text-[#006666] font-bold text-center text-xs py-2 border border-slate-300 uppercase tracking-wide"
                  >
                    Domestic Sales Value Achievement (₹ in Cr)
                  </th>
                </tr>

                {/* Sub-header Tier 1 */}
                <tr className="bg-[#eefbfb] text-slate-800 text-[11px]">
                  <th
                    rowSpan={2}
                    className="border border-slate-300 px-4 py-2 font-bold text-center align-middle w-48"
                  >
                    Market Segment
                  </th>
                  <th
                    colSpan={2}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center cursor-pointer transition-colors hover:bg-teal-50"
                    title={meta.prev_year_tooltip || meta.prev_year_label}
                  >
                    {meta.prev_year_label}
                  </th>
                  <th
                    colSpan={5}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center cursor-pointer transition-colors hover:bg-teal-50"
                    title={meta.curr_year_tooltip || meta.curr_year_label}
                  >
                    {meta.curr_year_label}
                  </th>
                </tr>

                {/* Sub-header Tier 2 */}
                <tr className="bg-[#eefbfb] text-slate-800 text-[11px]">
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">Month</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">MTD</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">Target</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">Actual</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">% Achvd</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">{meta.day_label}</th>
                  <th className="border border-slate-300 px-3 py-1.5 font-bold text-center">Grth Over LYSMT</th>
                </tr>
              </thead>

              <tbody>
                {sheet1Data.map((row, idx) => {
                  const segLower = row.market_segment.trim().toLowerCase();
                  const isGrandTotal =
                    segLower.includes("total replacement") ||
                    segLower.includes("total (repl + export)") ||
                    segLower === "total" ||
                    segLower === "domestic";
                  const isSubtotal =
                    !isGrandTotal &&
                    (row.is_total ||
                      row.market_segment.includes("Repl") ||
                      row.market_segment.includes("Total"));

                  const rowBg = isGrandTotal
                    ? "bg-[#ffe082] font-bold text-slate-900 border-t-2 border-amber-300"
                    : isSubtotal
                      ? "bg-[#fff59d] font-bold text-slate-900"
                      : idx % 2 === 0
                        ? "bg-white hover:bg-slate-50/80"
                        : "bg-slate-50/50 hover:bg-slate-50";

                  return (
                    <tr key={idx} className={`${rowBg} transition-colors text-slate-700`}>
                      <td className="border border-slate-300 px-4 py-2 text-left font-medium">
                        {row.market_segment}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                        {fmtNum(row.prev_year_actual_month)}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                        {fmtNum(row.prev_year_actual_mtd)}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                        {fmtNum(row.target)}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                        {fmtNum(row.actual)}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-semibold">
                        {row.achievement_pct !== undefined ? `${Math.round(row.achievement_pct)}%` : "0%"}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono">
                        {fmtNum(row.sale_for_the_day)}
                      </td>
                      <td
                        className={`border border-slate-300 px-3 py-2 text-center font-bold ${row.growth_over_lysmt < 0
                          ? "text-red-600"
                          : row.growth_over_lysmt > 0
                            ? "text-emerald-600"
                            : "text-slate-700"
                          }`}
                      >
                        {row.growth_over_lysmt !== undefined ? `${Math.round(row.growth_over_lysmt)}%` : "0%"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex items-center justify-center min-h-[180px] text-slate-400 text-sm">
              No sales summary data available for this month.
            </div>
          )
        ) : activeTabIndex === 1 ? (
          /* ================= SHEET 2: Sales Number's ================= */
          isSheet2Loading ? (
            periodFilter.mode === "date_range" ? (
              <RobotReadingLoader message="Calculating sales numbers by category..." />
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[200px]">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                <span className="text-xs text-slate-500 mt-2 font-medium">Calculating sales numbers by category...</span>
              </div>
            )
          ) : sheet2Data.length > 0 ? (
            <table className="w-full text-xs border-collapse min-w-[850px] bg-white">
              <thead>
                {/* Banner Header Title Row */}
                <tr>
                  <th
                    colSpan={10}
                    className="bg-[#dcfcfc] text-[#006666] font-bold text-center text-xs py-2 border border-slate-300 uppercase tracking-wide"
                  >
                    Sales Number's (Replacement)
                  </th>
                </tr>

                {/* Sub-header Tier 1 */}
                <tr className="text-slate-800 text-[11px]">
                  <th
                    rowSpan={2}
                    className="border border-slate-300 px-3 py-2 font-bold text-center align-middle w-40 bg-white"
                  >
                    Category
                  </th>
                  <th
                    colSpan={9}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center bg-[#ffff99] text-slate-900"
                  >
                    Replacement
                  </th>
                </tr>

                {/* Sub-header Tier 2 */}
                <tr className="bg-[#f8fafc] text-slate-800 text-[11px]">
                  <th
                    className="border border-slate-300 px-2 py-1 font-bold text-center whitespace-nowrap cursor-pointer transition-colors hover:bg-slate-100"
                    title={meta.prev_year_tooltip || meta.prev_year_label}
                  >
                    {meta.prev_year_label}
                  </th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Target</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Total</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">% Achv</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Today</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Dealer</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Dist.</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Fleet</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Others</th>
                </tr>
              </thead>

              <tbody>
                {sheet2Data.map((row, idx) => {
                  const isTotal = row.is_total || row.category.trim().toLowerCase() === "total";
                  const rowBg = isTotal
                    ? "bg-[#fff59d] font-bold text-slate-900"
                    : idx % 2 === 0
                      ? "bg-white hover:bg-slate-50/80"
                      : "bg-slate-50/50 hover:bg-slate-50";

                  return (
                    <tr key={idx} className={`${rowBg} transition-colors text-slate-700`}>
                      <td className="border border-slate-300 px-3 py-1.5 text-left font-medium whitespace-nowrap">
                        {formatCategoryName(row.category)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.prev_year_act)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.target)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">
                        {fmtCell(row.total)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {row.target > 0 && row.achievement_pct !== undefined ? `${Math.round(row.achievement_pct)}%` : ""}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.today)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.dealer)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.distributor)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.fleet)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtCell(row.others)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex items-center justify-center min-h-[180px] text-slate-400 text-sm">
              No sales numbers data available for this month.
            </div>
          )
        ) : activeTabIndex === 2 ? (
          /* ================= SHEET 3: Sales Report by Values ================= */
          isSheet3Loading ? (
            periodFilter.mode === "date_range" ? (
              <RobotReadingLoader message="Calculating zone sales by value..." />
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[200px]">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                <span className="text-xs text-slate-500 mt-2 font-medium">Calculating zone sales by value...</span>
              </div>
            )
          ) : sheet3Data.length > 0 ? (
            <table className="w-full text-xs border-collapse min-w-[980px] bg-white">
              <thead>
                {/* Banner Header Title Row */}
                <tr>
                  <th
                    colSpan={16}
                    className="bg-[#dcfcfc] text-[#006666] font-bold text-center text-xs py-2 border border-slate-300 uppercase tracking-wide"
                  >
                    Sales Report by Values ( In Crores / Rs. )
                  </th>
                </tr>

                {/* Sub-header Tier 1 */}
                <tr className="bg-[#eefbfb] text-slate-800 text-[11px]">
                  <th
                    rowSpan={3}
                    className="border border-slate-300 px-3 py-2 font-bold text-center align-middle w-32"
                  >
                    Zone
                  </th>
                  <th
                    colSpan={3}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center cursor-pointer transition-colors hover:bg-teal-50"
                    title={meta.prev_year_tooltip || meta.prev_year_label}
                  >
                    {meta.prev_year_label}
                  </th>
                  <th
                    colSpan={12}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center cursor-pointer transition-colors hover:bg-teal-50"
                    title={meta.curr_year_tooltip || meta.curr_year_label}
                  >
                    {meta.curr_year_label}
                  </th>
                </tr>

                {/* Sub-header Tier 2 */}
                <tr className="bg-[#eefbfb] text-slate-800 text-[11px]">
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">4 Whlrs.</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">2/3 Whlrs</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">Total</th>

                  <th colSpan={3} className="border border-slate-300 px-2 py-1 font-bold text-center">Target</th>
                  <th colSpan={3} className="border border-slate-300 px-2 py-1 font-bold text-center">Actual Sales</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">% Achvd</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">{meta.day_label}</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-bold text-center">Asking Rate</th>
                  <th colSpan={3} className="border border-slate-300 px-2 py-1 font-bold text-center bg-[#ffe0b2] text-amber-950">% Achvt.</th>
                </tr>

                {/* Sub-header Tier 3 */}
                <tr className="bg-[#eefbfb] text-slate-800 text-[11px]">
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">4 Whlrs.</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">2/3 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Total</th>

                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">4 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">2/3 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center">Total</th>

                  <th className="border border-slate-300 px-2 py-1 font-bold text-center bg-[#ffe0b2] text-amber-950">4 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center bg-[#ffe0b2] text-amber-950">2/3 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center bg-[#ffe0b2] text-amber-950">Total</th>
                </tr>
              </thead>

              <tbody>
                {sheet3Data.map((row, idx) => {
                  const isTotal = row.is_total || row.zone.trim().toLowerCase().includes("total");
                  const rowBg = isTotal
                    ? "bg-[#fff59d] font-bold text-slate-900"
                    : idx % 2 === 0
                      ? "bg-white hover:bg-slate-50/80"
                      : "bg-slate-50/50 hover:bg-slate-50";

                  return (
                    <tr key={idx} className={`${rowBg} transition-colors text-slate-700`}>
                      <td className="border border-slate-300 px-3 py-1.5 text-left font-medium">
                        {row.zone}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.prev_4w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.prev_23w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">
                        {fmtNum(row.prev_total)}
                      </td>

                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.target_4w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.target_23w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">
                        {fmtNum(row.target_total)}
                      </td>

                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.actual_4w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.actual_23w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">
                        {fmtNum(row.actual_total)}
                      </td>

                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {row.achievement_pct !== undefined ? `${Math.round(row.achievement_pct)}%` : "0%"}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {fmtNum(row.sale_for_the_day)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {row.asking_rate ? fmtNum(row.asking_rate) : "0.00"}
                      </td>

                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {row.achvt_4w !== undefined ? `${Math.round(row.achvt_4w)}%` : "0%"}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {row.achvt_23w !== undefined ? `${Math.round(row.achvt_23w)}%` : "0%"}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {row.achvt_total !== undefined ? `${Math.round(row.achvt_total)}%` : "0%"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex items-center justify-center min-h-[180px] text-slate-400 text-sm">
              No sales report by values data available for this month.
            </div>
          )
        ) : activeTabIndex === 3 ? (
          /* ================= SHEET 4: Sales Summary in No's & Values ================= */
          isSheet4Loading ? (
            periodFilter.mode === "date_range" ? (
              <RobotReadingLoader message="Calculating zone sales summary in numbers & values..." />
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[200px]">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                <span className="text-xs text-slate-500 mt-2 font-medium">Calculating zone sales summary in numbers & values...</span>
              </div>
            )
          ) : sheet4Data.length > 0 ? (
            <table className="w-full text-xs border-collapse min-w-[1400px] bg-white">
              <thead>
                {/* Banner Header Title Row */}
                <tr>
                  <th
                    colSpan={22}
                    className="bg-[#fef9c3] text-[#713f12] font-bold text-center text-xs py-2 border border-slate-300 tracking-wide uppercase cursor-pointer"
                    title={meta.curr_year_tooltip || meta.title_label}
                  >
                    {meta.title_label || `Sales Summary in No's & Values for ${meta.month_abbr || "Current"}-${meta.curr_year_short || "26"}`}
                  </th>
                </tr>

                {/* Sub-header Tier 1 */}
                <tr className="bg-[#f8fafc] text-slate-800 text-[11px]">
                  <th
                    rowSpan={2}
                    className="border border-slate-300 px-3 py-2 font-bold text-center align-middle w-28 bg-[#f1f5f9]"
                  >
                    Zone
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-300 px-2 py-2 font-bold text-center align-middle w-20 bg-[#f1f5f9]"
                  >
                    Type
                  </th>
                  <th
                    colSpan={3}
                    className="border border-slate-300 px-3 py-1.5 font-bold text-center bg-[#f1f5f9] text-slate-800"
                  >
                    Sales Values in( In Crores )
                  </th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">TBB Total</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">TBR Total</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">LCV Bias</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">LCV Rdl</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">SCV Bias</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">SCV Rdl</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Car Bias</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Car Radial</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Jeep Bias</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Jeep Radial</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Tr. Fro</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Tr. Rear</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Trail</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">ADV</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">3 Whlrs</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Scooter</th>
                  <th rowSpan={2} className="border border-slate-300 px-2 py-1 font-semibold text-center whitespace-nowrap">Motor</th>
                </tr>

                {/* Sub-header Tier 2 (Columns) */}
                <tr className="bg-[#f8fafc] text-slate-800 text-[11px]">
                  {/* Values */}
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center whitespace-nowrap">4 Whlrs.</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center whitespace-nowrap">2/3 Whlrs</th>
                  <th className="border border-slate-300 px-2 py-1 font-bold text-center whitespace-nowrap font-semibold text-slate-900 bg-slate-100">Total</th>
                </tr>
              </thead>

              <tbody>
                {sheet4Data.map((row, idx) => {
                  const isTotal = row.is_total || row.zone.trim().toLowerCase().includes("total");
                  const isTarget = row.row_type === "Target";
                  const isAchv = row.row_type === "Achv %";

                  // Group rows by zone so the Zone cell is merged vertically across Actual, Target, Achv %
                  const isFirstOfZone = idx === 0 || sheet4Data[idx - 1].zone !== row.zone;
                  let zoneSpan = 1;
                  if (isFirstOfZone) {
                    for (let i = idx + 1; i < sheet4Data.length; i++) {
                      if (sheet4Data[i].zone === row.zone) {
                        zoneSpan++;
                      } else {
                        break;
                      }
                    }
                  }

                  let rowBg = "bg-white hover:bg-slate-50/80 text-slate-800";
                  if (isTotal) {
                    rowBg = isTarget
                      ? "bg-[#fef9c3] font-bold text-slate-900"
                      : "bg-[#fef08a] font-bold text-slate-900";
                  } else if (isTarget) {
                    rowBg = "bg-[#eefcf3] font-medium text-emerald-950";
                  } else if (isAchv) {
                    rowBg = "bg-slate-50/60 font-semibold text-slate-700";
                  }

                  const renderValCell = (val: number) => {
                    if (isAchv) return fmtPct(val);
                    return fmtNum(val);
                  };

                  const renderQtyCell = (val: number) => {
                    if (isAchv) return fmtPct(val);
                    return fmtInt(val);
                  };

                  return (
                    <tr key={idx} className={`${rowBg} transition-colors border-b border-slate-200`}>
                      {isFirstOfZone && (
                        <td
                          rowSpan={zoneSpan}
                          className={`border border-slate-300 px-3 py-1.5 text-center font-bold align-middle whitespace-nowrap ${isTotal ? "bg-[#fef08a] text-slate-900" : "bg-white text-slate-900"
                            }`}
                        >
                          {row.zone}
                        </td>
                      )}
                      <td className={`border border-slate-300 px-2 py-1.5 text-center font-semibold whitespace-nowrap ${isTarget ? "text-emerald-700" : isAchv ? "text-indigo-600" : "text-slate-800"
                        }`}>
                        {row.row_type}
                      </td>

                      {/* Values */}
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderValCell(row.val_4w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderValCell(row.val_23w)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">
                        {renderValCell(row.val_total)}
                      </td>

                      {/* Quantities */}
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.tbb)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.tbr)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.lcv_b)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.lcv_r)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.scv_b)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.scv_r)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.car_b)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.car_r)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.jeep_b)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.jeep_r)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.tr_fro)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.tr_rear)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.tr_trail)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.adv)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.three_whlrs)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.scooter)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">
                        {renderQtyCell(row.motor)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex items-center justify-center min-h-[180px] text-slate-400 text-sm">
              No sales summary data available for this month.
            </div>
          )
        ) : (
          /* ================= General Preview Fallback ================= */
          isPreviewLoading ? (
            <div className="flex flex-col items-center justify-center min-h-[200px]">
              <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            </div>
          ) : previewError ? (
            <div className="flex items-center justify-center min-h-[200px] text-slate-400 font-medium text-sm px-10 text-center">
              {previewError}
            </div>
          ) : currentOtherSection && currentOtherSection.matrix && currentOtherSection.matrix.length > 0 ? (
            <table className="w-full text-[10px] border-collapse min-w-max bg-white">
              <tbody>
                {currentOtherSection.matrix.map((row: any[], ri: number) => {
                  const isHeader = ri < 4;
                  return (
                    <tr
                      key={ri}
                      className={`${isHeader ? "sticky top-" + ri * 24 + " z-10" : ""} hover:bg-slate-50 transition-colors`}
                    >
                      {row.map((cell: any, ci: number) => {
                        const val = String(cell.value);
                        const isNum = !isNaN(Number(val.replace(/,/g, ""))) && val !== "";
                        const isPct = val.includes("%");

                        let tdClass = "border border-slate-300 px-2 py-1.5 whitespace-nowrap text-slate-700 ";
                        if (cell.bold) tdClass += "font-bold ";
                        if (cell.align === "center" || cell.align === "justify") tdClass += "text-center ";
                        else if (cell.align === "right" || isNum) tdClass += "text-right font-mono ";
                        else tdClass += "text-left ";
                        if (isPct && !cell.bold) tdClass += "text-indigo-700 font-semibold ";

                        return (
                          <td
                            key={ci}
                            colSpan={cell.colSpan || 1}
                            rowSpan={cell.rowSpan || 1}
                            className={tdClass.trim()}
                            style={{
                              backgroundColor: cell.bgColor || (ri % 2 === 0 ? "#ffffff" : "#f8fafc"),
                            }}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex items-center justify-center min-h-[200px] text-slate-400 font-medium text-sm">
              No sales data available.
            </div>
          )
        )}
      </div>
    </div>
  );
};

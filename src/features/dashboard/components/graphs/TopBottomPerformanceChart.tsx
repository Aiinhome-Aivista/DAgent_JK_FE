import React, { useState, useEffect, useMemo } from "react";
import { Loader2 } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Label,
  Cell,
} from "recharts";
import { COLORS } from "./mockData";

const BAR_COLORS = [
  ...COLORS,
  "#0ea5e9",
  "#ec4899",
  "#14b8a6",
].slice(0, 10);
import { useSessionId, queuedFetch, useAvailableYears } from "./dashboardHooks";
import { defaultConfig, API_ENDPOINTS } from "@/src/services/api.config";

const DIMENSION_OPTIONS = [
  { label: "Customers", value: "Customers" },
  { label: "Categories", value: "Categories" },
  { label: "Territories", value: "Territories" },
  { label: "Regions", value: "Regions" },
  { label: "Materials", value: "Materials" },
];

const Y_AXIS_LABEL_MAP: Record<string, string> = {
  Customers: "Customer Name",
  Categories: "Category",
  Category: "Category",
  Tyres: "Category",
  Territories: "Territory",
  Regions: "Region",
  Materials: "Material Description",
};

// Custom YAxis tick component with hover title to reveal the full untruncated name
const CustomYAxisTick = (props: any) => {
  const { x, y, payload, tickX = -145, maxChars = 21 } = props;
  const fullName = String(payload?.value ?? "");
  const displayName = fullName.length > maxChars ? `${fullName.substring(0, maxChars)}...` : fullName;

  return (
    <g transform={`translate(${x},${y})`}>
      <title>{fullName}</title>
      <text
        x={tickX}
        y={3}
        textAnchor="start"
        fill="#334155"
        fontSize={10}
        fontWeight={700}
        className="cursor-pointer select-none"
      >
        {displayName}
      </text>
    </g>
  );
};

// Dynamic unit configuration based on actual values in each section
const getUnitConfig = (items: any[]) => {
  const maxVal = Math.max(0, ...items.map((it) => Number(it.sales_value || 0)));

  // If >= ₹5 Lakhs, format in Crores (standard in JK Tyre dashboard)
  if (maxVal >= 500000) {
    return {
      divisor: 10000000,
      unit: "Cr",
      axisLabel: "Sales Value (₹)",
      formatTick: (val: number) => {
        if (val === 0) return "0";
        const formatted = Number(val.toFixed(2)).toString();
        return `₹${formatted} Cr`;
      },
      formatTooltip: (rawVal: number) => {
        const crVal = (rawVal / 10000000).toFixed(2);
        return `₹${crVal} Cr`;
      },
    };
  } else if (maxVal >= 100000) {
    // 1 Lakh to 5 Lakhs
    return {
      divisor: 100000,
      unit: "L",
      axisLabel: "Sales Value (₹ Lakh)",
      formatTick: (val: number) => {
        if (val === 0) return "0";
        const formatted = Number(val.toFixed(2)).toString();
        return `₹${formatted} L`;
      },
      formatTooltip: (rawVal: number) => {
        const lVal = (rawVal / 100000).toFixed(2);
        return `₹${lVal} Lakh (₹${Number(rawVal).toLocaleString("en-IN")})`;
      },
    };
  } else if (maxVal >= 1000) {
    // 1 Thousand to 1 Lakh
    return {
      divisor: 1000,
      unit: "K",
      axisLabel: "Sales Value (₹ K)",
      formatTick: (val: number) => {
        if (val === 0) return "0";
        const formatted = Number(val.toFixed(2)).toString();
        return `₹${formatted} K`;
      },
      formatTooltip: (rawVal: number) => {
        return `₹${(rawVal / 1000).toFixed(2)} K (₹${Number(rawVal).toLocaleString("en-IN")})`;
      },
    };
  } else {
    // Under ₹1,000 (direct rupees)
    return {
      divisor: 1,
      unit: "",
      axisLabel: "Sales Value (₹)",
      formatTick: (val: number) => {
        if (val === 0) return "0";
        return `₹${Number(val.toFixed(0)).toString()}`;
      },
      formatTooltip: (rawVal: number) => `₹${Number(rawVal).toLocaleString("en-IN")}`,
    };
  }
};

export const TopBottomPerformanceChart = () => {
  const sessionId = useSessionId();
  const { availableYears, availableMonths, availableQuarters } = useAvailableYears();

  const periodOptions = useMemo(() => {
    const now = new Date();
    const calYear = now.getFullYear();
    const curMonthNum = now.getMonth() + 1;

    const monthNameMap = new Map<number, string>();
    (availableMonths || []).forEach((m: any) => {
      const val = Number(m?.value);
      if (!isNaN(val) && m?.label) {
        monthNameMap.set(val, String(m.label).trim());
      }
    });

    const fallbackAbbrs = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const curMonthUpper = (monthNameMap.get(curMonthNum) || fallbackAbbrs[curMonthNum - 1]).toUpperCase();
    const currentMonthLabel = `${curMonthUpper} ${calYear}`;

    const toTitleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    const matchedQ = (availableQuarters || []).find(
      (q: any) => Array.isArray(q?.months) && q.months.map(Number).includes(curMonthNum)
    );
    const qMonths: number[] = matchedQ?.months
      ? matchedQ.months.map(Number)
      : (() => {
          const qs = Math.floor((curMonthNum - 1) / 3) * 3 + 1;
          return [qs, qs + 1, qs + 2];
        })();
    const qMonthsText = qMonths
      .map((mNum) => toTitleCase(monthNameMap.get(mNum) || fallbackAbbrs[mNum - 1]))
      .join(", ");
    const currentQuarterLabel = `Current Quarter: ${qMonthsText}`;

    const numericYears = (availableYears || [])
      .map((y: any) => Number(typeof y === "object" && y !== null ? (y.value ?? y.label) : y))
      .filter((y: number) => !isNaN(y) && y > 0);
    const latestFy = numericYears.length > 0
      ? Math.max(...numericYears)
      : (curMonthNum >= 4 ? calYear : calYear - 1);

    return [
      { label: currentMonthLabel, title: "Current Month", value: "month", daysCode: 1001, selectedMonths: [curMonthNum] as number[] | null, selectedYears: [latestFy] },
      { label: currentQuarterLabel, title: "Current Quarter", value: "quarter", daysCode: 1002, selectedMonths: qMonths as number[] | null, selectedYears: [latestFy] },
      { label: `Year: ${latestFy}`, title: "Current Financial Year", value: "year", daysCode: 1003, selectedMonths: null as number[] | null, selectedYears: [latestFy] },
    ];
  }, [availableYears, availableMonths, availableQuarters]);

  const [dimension, setDimension] = useState<string>("Customers");
  const [days, setDays] = useState<string>("month");
  const [metricMode, setMetricMode] = useState<"value" | "qty">("value");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [topData, setTopData] = useState<any[]>([]);
  const [bottomData, setBottomData] = useState<any[]>([]);
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    const onResize = () => setIsCompact(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const userId = localStorage.getItem("DAgent_user_id");
        if (!sessionId || sessionId === "null") {
          setIsLoading(false);
          return;
        }

        const matchedPeriod = periodOptions.find((p) => p.value === days) || periodOptions[0];
        const response = await queuedFetch(
          `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.TOP_BOTTOM_PERFORMANCE}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              session_id: sessionId,
              user_id: userId,
              dimension: dimension,
              ...(matchedPeriod.selectedMonths ? { selected_months: matchedPeriod.selectedMonths } : {}),
              selected_years: matchedPeriod.selectedYears,
            }),
          }
        );

        const data = await response.json();
        if (data.status === "success") {
          setTopData(data.top_10 || []);
          setBottomData(data.bottom_10 || []);
        } else {
          setTopData([]);
          setBottomData([]);
        }
      } catch (err) {
        console.error("Failed to fetch top/bottom performance data:", err);
        setTopData([]);
        setBottomData([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [sessionId, dimension, days]);

  const yAxisLabel = Y_AXIS_LABEL_MAP[dimension] || "Entity";

  const renderSection = (
    title: string,
    rawItems: any[],
    isTop: boolean
  ) => {
    const validItems = (rawItems || []).filter((item) => {
      const n = String(item?.name || "").trim().toUpperCase();
      return n && !["UNKNOWN", "UNKNOWN TYRE", "NULL", "NONE"].includes(n);
    });
    const config = getUnitConfig(validItems);
    const chartData = validItems.map((item, idx) => ({
      name: item.name,
      value:
        metricMode === "qty"
          ? Number(item.tyre_quantity || 0)
          : Number((Number(item.sales_value || 0) / config.divisor).toFixed(4)),
      sales_value: Number(item.sales_value || 0),
      tyre_quantity: Number(item.tyre_quantity || 0),
      rank: item.rank ?? idx + 1,
    }));
    if (metricMode === "qty") {
      const isWorstPanel = title.toLowerCase().includes("worst");
      chartData.sort((a, b) => (isWorstPanel ? a.value - b.value : b.value - a.value));
    }

    const maxCharsLimit = isCompact ? 12 : 18;
    const longestNameLen = chartData.reduce(
      (mx, it) => Math.max(mx, String(it.name || "").length),
      0
    );
    const displayChars =
      longestNameLen > maxCharsLimit
        ? maxCharsLimit + 3
        : Math.max(5, longestNameLen);
    const dynamicYWidth = Math.max(
      58,
      Math.min(isCompact ? 120 : 165, Math.round(displayChars * 6.8 + 16))
    );
    const dynamicTickX = -(dynamicYWidth - 8);

    return (
      <div className="bg-slate-50/50 rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col h-[400px]">
        <div className="flex items-center justify-between mb-3 gap-2">
          <h3 className="text-base font-bold text-slate-800">
            {title}
          </h3>
        </div>

        <div className="flex-1 min-h-0 flex items-stretch">
          {!isLoading && chartData.length > 0 && (
            <div className="flex items-center justify-center w-5 shrink-0 select-none">
              <span className="-rotate-90 whitespace-nowrap text-[11px] font-semibold text-slate-500">
                {yAxisLabel}
              </span>
            </div>
          )}
          <div className="flex-1 min-w-0">
          {isLoading ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-400 font-medium text-sm">
              {(() => {
                const p = periodOptions.find((opt) => opt.value === days);
                return p
                  ? `No data available for ${p.label}.`
                  : `No data available for the last ${days} days.`;
              })()}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 10, right: 20, left: 6, bottom: 25 }}
              >
                <CartesianGrid
                  vertical={true}
                  horizontal={false}
                  stroke="#e2e8f0"
                />
                <XAxis
                  type="number"
                  padding={{ left: 1 }}
                  tick={{ fontSize: 10, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={metricMode === "qty" ? (v: any) => Number(v).toLocaleString("en-IN") : config.formatTick}
                >
                  <Label
                    value={metricMode === "qty" ? "Tyre Quantity (Nos)" : config.axisLabel}
                    offset={5}
                    position="bottom"
                    style={{ fill: "#64748b", fontSize: 11, fontWeight: 600 }}
                  />
                </XAxis>
                <YAxis
                  type="category"
                  dataKey="name"
                  interval={0}
                  tick={<CustomYAxisTick tickX={dynamicTickX} maxChars={maxCharsLimit} />}
                  axisLine={{ stroke: "#475569", strokeWidth: 1 }}
                  tickLine={false}
                  tickMargin={4}
                  width={dynamicYWidth}
                />
                <RechartsTooltip
                  wrapperStyle={{ zIndex: 1000 }}
                  cursor={{ fill: "#f8fafc" }}
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                  }}
                  formatter={(value: any, name: any, props: any) => {
                    if (metricMode === "qty") {
                      const rawQty = props?.payload?.tyre_quantity ?? value;
                      const unit = props?.payload?.qty_unit || "Nos";
                      return [`${Number(rawQty || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })} ${unit}`, "Tyre Quantity"];
                    }
                    const rawVal = props?.payload?.sales_value ?? value;
                    return [config.formatTooltip(Number(rawVal)), "Sales Value"];
                  }}
                  labelFormatter={(label: any) => `${yAxisLabel}: ${label}`}
                />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={16}>
                  {chartData.map((_, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={BAR_COLORS[index % BAR_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-6">
      {/* Top Header of the card */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            Toppers and Draggers
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 ml-auto min-w-0 max-w-full">
          {/* Value / Qty toggle */}
          <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMetricMode("value")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                metricMode === "value"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Value
            </button>
            <button
              type="button"
              onClick={() => setMetricMode("qty")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                metricMode === "qty"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Qty
            </button>
          </div>

          {/* Dimension dropdown (Includes Tyres, Customers, Territories, Regions, Materials) */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 hover:bg-slate-50 transition-colors focus-within:border-slate-300 focus-within:shadow-sm">
            <select
              value={dimension}
              onChange={(e) => setDimension(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-transparent outline-none cursor-pointer"
            >
              {DIMENSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Period selector pills */}
          <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1 min-w-0 max-w-full">
            {periodOptions.map((p) => {
              const isSelected = days === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  title={p.title}
                  onClick={() => setDays(p.value)}
                  className={`px-2.5 py-1 text-xs font-bold leading-none rounded transition-all border cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? "border-amber-400 bg-amber-50 text-amber-900 shadow-xs"
                      : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Inside the Container: Two side-by-side cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {renderSection(`Top 10 ${dimension}`, topData, true)}
        {renderSection(`Worst 10 ${dimension}`, bottomData, false)}
      </div>
    </div>
  );
};

import React, { useState, useEffect, useMemo } from "react";
import { defaultConfig, API_ENDPOINTS } from "@/src/services/api.config";
import { useSessionId, queuedFetch, useAvailableYears } from "./dashboardHooks";


import { Loader2 } from "lucide-react";


export const CategorySalesCardDynamic = ({ zone, region }: { zone?: string | null; region?: string | null }) => {
  const [data, setData] = useState<any[]>([]);
  const [fyLabel, setFyLabel] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedYear, setSelectedYear] = useState<string>("2026");
  const [metricMode, setMetricMode] = useState<"value" | "qty" | "achv">("value");
  const sessionId = useSessionId();
  const { availableYears } = useAvailableYears();

  const yearOptions = useMemo(() => {
    const parsed = (availableYears || [])
      .map((y: any) => {
        const val = typeof y === "object" && y !== null ? (y.value ?? y.label) : y;
        return String(val).trim();
      })
      .filter((y: string) => y && y.toUpperCase() !== "ALL" && /^\d{4}$/.test(y));
    return Array.from(new Set(parsed)).sort((a, b) => Number(b) - Number(a));
  }, [availableYears]);


  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        if (!sessionId || sessionId === "null") {
          setIsLoading(false);
          return;
        }
        const url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.CATEGORY_SALES}?session_id=${sessionId}&year=${encodeURIComponent(selectedYear)}${zone ? `&zone=${encodeURIComponent(zone)}` : ''}${region ? `&region=${encodeURIComponent(region)}` : ''}`;
        const response = await queuedFetch(url);
        const json = await response.json();

        if (json.status === "success" && json.data) {
          if (json.fy_label) setFyLabel(json.fy_label);
          const formattedData = json.data
            .filter((item: any) => {
              const rawTitle = String(item.category || item.CATEGORY || item.category_name || item.CAT_DESC || item.cat_desc || item.title || "").trim();
              const numVal = parseFloat(String(item.total_sales_cr ?? item.valCr ?? item.value ?? 0).replace(/[^0-9.]/g, ''));
              return rawTitle && !["0", "", "z", "null", "none"].includes(rawTitle.toLowerCase()) && numVal > 0;
            })
            .map((item: any) => {
              const numVal = parseFloat(String(item.total_sales_cr ?? item.valCr ?? item.value ?? 0).replace(/[^0-9.]/g, '')) || 0;
              const numQty = Number(item.total_tyre_quantity ?? item.tyre_quantity ?? 0) || 0;
              const valAch = Number(item.val_ach_pct ?? 0) || 0;
              return {
                title: item.category || item.CATEGORY || item.category_name || item.CAT_DESC || item.cat_desc || item.title || "Category",
                value: item.total_sales_cr !== undefined ? `₹${item.total_sales_cr} Cr` : (item.value || "0 Cr"),
                qty: `${numQty.toLocaleString("en-IN", { maximumFractionDigits: 0 })} ${item.qty_unit || "Nos"}`,
                achv: `${valAch.toFixed(1)}%`,
                rawVal: numVal,
                rawQty: numQty,
                rawAchv: valAch,
              };
            });
          setData(formattedData);
        } else {
          setData([]);
        }
      } catch (e) {
        console.error("Error fetching category sales", e);
        setData([]);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [sessionId, zone, region, selectedYear]);


  const displayData = [...data].sort((a, b) =>
    metricMode === "qty" ? (b.rawQty || 0) - (a.rawQty || 0) : (b.rawVal || 0) - (a.rawVal || 0)
  );

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-100 p-6 flex flex-col min-h-[300px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <h3 className="text-slate-800 font-bold text-lg text-left">
            Category Sales
          </h3>
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/60 whitespace-nowrap">
            {fyLabel || selectedYear}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
            <button
              type="button"
              onClick={() => setMetricMode("achv")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                metricMode === "achv"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-800"
              }`}
            >
              Achv %
            </button>
          </div>

          {yearOptions.length > 0 && (
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 shrink-0 self-start sm:self-auto">
            <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
              Years:
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {yearOptions.map((year) => {
                const isSelected = selectedYear === year;
                return (
                  <button
                    key={year}
                    type="button"
                    onClick={() => setSelectedYear(year)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-all border shrink-0 cursor-pointer ${
                      isSelected
                        ? "border-amber-400 bg-amber-50 text-amber-900 shadow-xs"
                        : "border-transparent text-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    {year}
                  </button>
                );
              })}
            </div>
          </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-[200px] flex items-center justify-center">
        {isLoading ? (
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
        ) : displayData.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-4 w-full">
            {displayData.map((item, index) => {
              const isLastSingleOnMd = displayData.length % 3 === 1 && index === displayData.length - 1;
              const isLastPairOnMd = displayData.length % 3 === 2 && index >= displayData.length - 2;
              const isLastOddOnSm = displayData.length % 2 !== 0 && index === displayData.length - 1;


              let colSpanClass = "sm:col-span-1 md:col-span-2";
              if (isLastSingleOnMd) {
                colSpanClass = `${isLastOddOnSm ? "sm:col-span-2" : "sm:col-span-1"} md:col-span-6`;
              } else if (isLastPairOnMd) {
                colSpanClass = `${isLastOddOnSm ? "sm:col-span-2" : "sm:col-span-1"} md:col-span-3`;
              } else if (isLastOddOnSm) {
                colSpanClass = "sm:col-span-2 md:col-span-2";
              }


              return (
                <div
                  key={index}
                  className={`bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-100 rounded-xl p-4 flex flex-col items-center justify-center gap-2 shadow-xs hover:shadow-sm transition-all ${colSpanClass}`}
                >
                  <span className="text-indigo-950 font-bold text-lg">
                    {metricMode === "qty" ? item.qty : metricMode === "achv" ? item.achv : item.value}
                  </span>
                  <span className="text-slate-600 text-xs font-semibold text-center uppercase tracking-wider">
                    {item.title}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <span className="text-slate-400 font-medium text-sm">
            No category sales data available.
          </span>
        )}
      </div>
    </div>
  );
};


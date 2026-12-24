import React, { useState, useEffect, useMemo } from "react";
import { defaultConfig, API_ENDPOINTS } from "@/src/services/api.config";
import { useSessionId, queuedFetch, useAvailableYears } from "./dashboardHooks";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { Loader2, ChevronDown } from "lucide-react";

const FALLBACK_MONTHS = [
  { label: "ALL", value: "ALL" },
  { label: "JAN", value: "1" },
  { label: "FEB", value: "2" },
  { label: "MAR", value: "3" },
  { label: "APR", value: "4" },
  { label: "MAY", value: "5" },
  { label: "JUN", value: "6" },
  { label: "JUL", value: "7" },
  { label: "AUG", value: "8" },
  { label: "SEP", value: "9" },
  { label: "OCT", value: "10" },
  { label: "NOV", value: "11" },
  { label: "DEC", value: "12" },
];

const CHART_HEIGHT = 380;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 12;
const X_AXIS_HEIGHT = 65;
const PLOT_HEIGHT = CHART_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM - X_AXIS_HEIGHT;

interface CategoryLabelPos {
  valDy: number;
  achDy: number;
}

function computeCategoryLabelPositions(
  data: any[],
  valMax: number,
  qtyMax: number,
  achMax: number
): CategoryLabelPos[] {
  const toY = (val: number, max: number) =>
    PLOT_HEIGHT * (1 - Math.max(0, Math.min(val, max)) / (max || 1));

  return data.map((d) => {
    const valCr = Number(d.valueCr) || 0;
    const qtyVal = Number(d.qtyNos) || 0;
    const achVal = Number(d.achPct) || 0;

    const yBarTop = toY(valCr, valMax);
    const estBarH = PLOT_HEIGHT - yBarTop;
    const yQty = toY(qtyVal, qtyMax);
    const yAch = toY(achVal, achMax);

    const occupied: number[] = [];
    const barIsInside = estBarH >= 42;
    const barY = barIsInside ? yBarTop + estBarH / 2 + 4 : yBarTop - 9;
    occupied.push(barY);

    const pickOffset = (yDot: number, otherDotY: number): number => {
      const offsets = [-13, 18, -28, 32, -43, 45, -58];
      let bestOff = offsets[0];
      let bestScore = -Infinity;

      for (const off of offsets) {
        const cy = yDot + off;
        if (cy < -24 || cy > PLOT_HEIGHT - 4) continue;
        const labelDist = occupied.reduce(
          (min, oy) => Math.min(min, Math.abs(cy - oy)),
          Infinity
        );
        const dotDist = Math.abs(cy - otherDotY);
        if (labelDist >= 20 && dotDist >= 14) {
          occupied.push(cy);
          return off;
        }
        const score = Math.min(labelDist, dotDist + 3);
        if (score > bestScore) {
          bestScore = score;
          bestOff = off;
        }
      }
      occupied.push(yDot + bestOff);
      return bestOff;
    };

    let qtyDy = -13;
    let achDy = -13;
    if (yQty <= yAch) {
      qtyDy = pickOffset(yQty, yAch);
      achDy = pickOffset(yAch, yQty);
    } else {
      achDy = pickOffset(yAch, yQty);
      qtyDy = pickOffset(yQty, yAch);
    }

    return { valDy: qtyDy, achDy };
  });
}

export const CategorySalesCardDynamic = ({
  zone,
  region,
}: {
  zone?: string | null;
  region?: string | null;
}) => {
  const [data, setData] = useState<any[]>([]);
  const [fyLabel, setFyLabel] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedYear, setSelectedYear] = useState<string>(() => {
    const now = new Date();
    const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return String(fy);
  });
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1)
  );

  const sessionId = useSessionId();
  const { availableYears, availableMonths } = useAvailableYears();

  const yearOptions = useMemo(() => {
    const parsed = (availableYears || [])
      .map((y: any) => {
        const val = typeof y === "object" && y !== null ? (y.value ?? y.label) : y;
        return String(val).trim();
      })
      .filter((y: string) => y && y.toUpperCase() !== "ALL" && /^\d{4}$/.test(y));
    const unique = Array.from(new Set(parsed)).sort((a, b) => Number(b) - Number(a));
    return unique.length > 0 ? unique : [selectedYear];
  }, [availableYears, selectedYear]);

  const monthOptions = useMemo(() => {
    const parsed = (availableMonths || [])
      .map((m: any) => ({
        label: String(m?.label || m?.name || m?.value || "").trim().toUpperCase(),
        value: String(m?.value ?? "").trim(),
      }))
      .filter(
        (m: { label: string; value: string }) =>
          m.label && (m.value.toUpperCase() === "ALL" || /^\d+$/.test(m.value))
      )
      .map((m: { label: string; value: string }) =>
        m.value.toUpperCase() === "ALL" ? { label: "ALL", value: "ALL" } : m
      );
    return parsed.length > 0 ? parsed : FALLBACK_MONTHS;
  }, [availableMonths]);

  useEffect(() => {
    if (yearOptions.length > 0 && !yearOptions.includes(selectedYear)) {
      setSelectedYear(yearOptions[0]);
    }
  }, [yearOptions, selectedYear]);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        if (!sessionId || sessionId === "null") {
          setIsLoading(false);
          return;
        }
        const url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.CATEGORY_SALES}?session_id=${sessionId}&year=${encodeURIComponent(selectedYear)}&month=${encodeURIComponent(selectedMonth)}${zone ? `&zone=${encodeURIComponent(zone)}` : ""}${region ? `&region=${encodeURIComponent(region)}` : ""}`;
        const response = await queuedFetch(url);
        const json = await response.json();

        if (json.status === "success" && json.data) {
          if (json.fy_label) setFyLabel(json.fy_label);
          const formattedData = json.data
            .filter((item: any) => {
              const rawTitle = String(
                item.category ||
                  item.CATEGORY ||
                  item.category_name ||
                  item.CAT_DESC ||
                  item.cat_desc ||
                  item.title ||
                  ""
              ).trim();
              return (
                rawTitle &&
                !["0", "", "z", "null", "none", "unknown"].includes(rawTitle.toLowerCase())
              );
            })
            .map((item: any) => {
              const numVal =
                parseFloat(
                  String(item.total_sales_cr ?? item.valCr ?? item.value ?? 0).replace(
                    /[^0-9.]/g,
                    ""
                  )
                ) || 0;
              const numQty =
                Number(item.total_tyre_quantity ?? item.tyre_quantity ?? 0) || 0;
              const valAch = Number(item.val_ach_pct ?? 0) || 0;
              return {
                category:
                  item.category ||
                  item.CATEGORY ||
                  item.category_name ||
                  item.CAT_DESC ||
                  item.cat_desc ||
                  item.title ||
                  "Category",
                valueCr: Number(numVal.toFixed(2)),
                qtyNos: Math.round(numQty),
                achPct: Number(valAch.toFixed(2)),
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
  }, [sessionId, zone, region, selectedYear, selectedMonth]);

  const chartData = useMemo(
    () => [...data].sort((a, b) => (b.valueCr || 0) - (a.valueCr || 0)),
    [data]
  );

  const { qtyMax, valMax, achMax } = useMemo(() => {
    if (!chartData.length) return { qtyMax: 100, valMax: 100, achMax: 100 };
    const maxQ = Math.max(...chartData.map((d) => Number(d.qtyNos) || 0), 1);
    const maxV = Math.max(...chartData.map((d) => Number(d.valueCr) || 0), 1);
    const maxA = Math.max(...chartData.map((d) => Number(d.achPct) || 0), 100);
    return {
      qtyMax: Math.ceil(maxQ * 1.18),
      valMax: Math.ceil(maxV * 1.2),
      achMax: Math.ceil(maxA * 1.18),
    };
  }, [chartData]);

  const labelPositions = useMemo(
    () => computeCategoryLabelPositions(chartData, valMax, qtyMax, achMax),
    [chartData, valMax, qtyMax, achMax]
  );

  const monthLabel = monthOptions.find((m) => m.value === selectedMonth)?.label || selectedMonth;
  const cleanFy = fyLabel.replace(/\s*\(Till\s+[^)]+\)/i, "").trim();
  const selectedMonthLabel = !fyLabel
    ? ""
    : selectedMonth === "ALL"
      ? fyLabel
      : `${monthLabel} (${cleanFy})`;

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-100 p-6 flex flex-col min-h-[430px]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-3">
          <h3 className="text-slate-800 font-bold text-lg text-left">
            Category Sales
          </h3>
          {selectedMonthLabel && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/60 whitespace-nowrap">
              {selectedMonthLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* 3-Series Legend */}
          <div className="flex flex-wrap items-center gap-3.5 text-xs font-semibold mr-1">
            <div className="flex items-center gap-1.5 text-[#84CC16]">
              <svg width="16" height="10" viewBox="0 0 18 12" fill="none" aria-hidden="true">
                <line x1="0" y1="6" x2="18" y2="6" stroke="#84CC16" strokeWidth="2" />
                <circle cx="9" cy="6" r="3" fill="#ffffff" stroke="#84CC16" strokeWidth="2" />
              </svg>
              <span>Ach %</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#F59E0B]">
              <svg width="16" height="10" viewBox="0 0 18 12" fill="none" aria-hidden="true">
                <line x1="0" y1="6" x2="18" y2="6" stroke="#F59E0B" strokeWidth="2" />
                <circle cx="9" cy="6" r="3" fill="#ffffff" stroke="#F59E0B" strokeWidth="2" />
              </svg>
              <span>Qty (Nos)</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#0EA5E9]">
              <span className="inline-block w-3 h-3 rounded-[2px] bg-[#0EA5E9]" aria-hidden="true" />
              <span>Value (Cr)</span>
            </div>
          </div>

          {/* Year Dropdown (No ALL) */}
          <div className="relative flex items-center bg-white border border-slate-200 rounded-full px-3 py-1 hover:border-slate-300 transition-colors">
            <span className="text-xs text-slate-400 font-medium mr-1.5">Year:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="appearance-none bg-transparent text-xs font-bold text-slate-700 pr-4 outline-none cursor-pointer"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>

          {/* Month Dropdown (No ALL) */}
          <div className="relative flex items-center bg-white border border-slate-200 rounded-full px-3 py-1 hover:border-slate-300 transition-colors">
            <span className="text-xs text-slate-400 font-medium mr-1.5">Month:</span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="appearance-none bg-transparent text-xs font-bold text-slate-700 pr-4 outline-none cursor-pointer"
            >
              {monthOptions.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <div
          className="relative"
          style={{
            height: `${CHART_HEIGHT}px`,
            minWidth: chartData.length > 0 ? `${Math.max(580, chartData.length * 64)}px` : "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {isLoading ? (
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
          ) : chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={chartData}
                margin={{ top: MARGIN_TOP, right: 24, bottom: MARGIN_BOTTOM, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="category"
                  height={X_AXIS_HEIGHT}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                  interval={0}
                  angle={-30}
                  tick={{ fill: "#64748B", fontSize: 10, textAnchor: "end", dy: 8 }}
                />
                <YAxis
                  yAxisId="val"
                  axisLine={{ stroke: "#0EA5E9" }}
                  tickLine={{ stroke: "#0EA5E9" }}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                  domain={[0, valMax]}
                />
                <YAxis yAxisId="qty" hide width={0} domain={[0, qtyMax]} />
                <YAxis
                  yAxisId="ach"
                  orientation="right"
                  axisLine={{ stroke: "#84CC16" }}
                  tickLine={{ stroke: "#84CC16" }}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                  domain={[0, achMax]}
                  tickFormatter={(v: any) => `${v}%`}
                />
                <Tooltip
                  wrapperStyle={{ pointerEvents: "none", zIndex: 50 }}
                  isAnimationActive={false}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0]?.payload;
                    if (!row) return null;
                    return (
                      <div className="bg-white rounded-lg border border-slate-200 shadow-md px-3 py-2 text-xs">
                        <p className="font-bold text-slate-800 mb-1">{label}</p>
                        <p className="text-[#0284C7] font-semibold">
                          Value: ₹{Number(row.valueCr).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr
                        </p>
                        <p className="text-[#D97706] font-semibold">
                          Qty: {Number(row.qtyNos).toLocaleString("en-IN")} Nos
                        </p>
                        <p className="text-[#15803D] font-semibold">
                          Ach %: {row.achPct}%
                        </p>
                      </div>
                    );
                  }}
                  cursor={{ fill: "rgba(14, 165, 233, 0.06)" }}
                />
                <Bar
                  yAxisId="val"
                  dataKey="valueCr"
                  name="Value (Cr)"
                  fill="#0EA5E9"
                  barSize={42}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="valueCr"
                    content={(props: any) => {
                      const { x, y, width, height, value, index } = props;
                      if (value === undefined || value === null || x === undefined || y === undefined) return null;
                      const h = Number(height || 0);
                      const yTop = Number(y);
                      const yBottom = yTop + h;
                      const isInside = h >= 42;
                      const row = chartData[index];
                      const barVal = Number(value) || 0;
                      const estPlotH = barVal > 0 ? (valMax / barVal) * h : h;
                      const yQtyDot = yBottom - ((Number(row?.qtyNos) || 0) / (qtyMax || 1)) * estPlotH;
                      const yAchDot = yBottom - ((Number(row?.achPct) || 0) / (achMax || 1)) * estPlotH;
                      const yQtyLabel = yQtyDot + (labelPositions[index]?.valDy ?? -13);
                      const yAchLabel = yAchDot + (labelPositions[index]?.achDy ?? -13);

                      let yPos = yTop - 8;
                      if (isInside) {
                        const candidates = [yBottom - 10, yTop + h / 2 + 4, yTop + 17];
                        let best = candidates[0];
                        let bestDist = -1;
                        for (const c of candidates) {
                          const dist = Math.min(
                            Math.abs(c - yQtyDot),
                            Math.abs(c - yAchDot),
                            Math.abs(c - yQtyLabel),
                            Math.abs(c - yAchLabel)
                          );
                          if (dist > bestDist) {
                            bestDist = dist;
                            best = c;
                          }
                        }
                        yPos = best;
                      }

                      const labelText = `${value}`;
                      const fontSize = labelText.length >= 7 ? 10 : 11;

                      return (
                        <text
                          x={Number(x) + Number(width) / 2}
                          y={yPos}
                          fill={isInside ? "#ffffff" : "#0284C7"}
                          stroke={isInside ? "#0EA5E9" : "#ffffff"}
                          strokeWidth={isInside ? 2.5 : 4}
                          paintOrder="stroke"
                          textAnchor="middle"
                          fontSize={fontSize}
                          fontWeight="bold"
                          style={{ pointerEvents: "none" }}
                        >
                          {labelText}
                        </text>
                      );
                    }}
                  />
                </Bar>
                <Line
                  yAxisId="qty"
                  type="linear"
                  dataKey="qtyNos"
                  name="Qty (Nos)"
                  stroke="#F59E0B"
                  strokeWidth={2.5}
                  dot={{ fill: "#F59E0B", stroke: "#ffffff", strokeWidth: 2, r: 4 }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="qtyNos"
                    content={(props: any) => {
                      const { x, y, value, index } = props;
                      if (value === undefined || value === null || x === undefined || y === undefined) return null;
                      const dy = labelPositions[index]?.valDy ?? -13;
                      return (
                        <text
                          x={Number(x)}
                          y={Number(y) + dy}
                          fill="#D97706"
                          stroke="#ffffff"
                          strokeWidth={4}
                          paintOrder="stroke"
                          textAnchor="middle"
                          fontSize={10}
                          fontWeight="bold"
                          style={{ pointerEvents: "none" }}
                        >
                          {Number(value).toLocaleString("en-IN")}
                        </text>
                      );
                    }}
                  />
                </Line>
                <Line
                  yAxisId="ach"
                  type="linear"
                  dataKey="achPct"
                  name="Ach %"
                  stroke="#84CC16"
                  strokeWidth={2.5}
                  dot={{ fill: "#84CC16", stroke: "#ffffff", strokeWidth: 2, r: 4 }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="achPct"
                    content={(props: any) => {
                      const { x, y, value, index } = props;
                      if (value === undefined || value === null || x === undefined || y === undefined) return null;
                      const dy = labelPositions[index]?.achDy ?? -13;
                      return (
                        <text
                          x={Number(x)}
                          y={Number(y) + dy}
                          fill="#15803D"
                          stroke="#ffffff"
                          strokeWidth={4}
                          paintOrder="stroke"
                          textAnchor="middle"
                          fontSize={11}
                          fontWeight="bold"
                          style={{ pointerEvents: "none" }}
                        >
                          {`${value}%`}
                        </text>
                      );
                    }}
                  />
                </Line>
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <span className="text-slate-400 font-medium text-sm">
              No category sales data available.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

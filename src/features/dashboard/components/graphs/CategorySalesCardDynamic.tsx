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

const formatCompactQty = (val: number): string => {
  const n = Number(val) || 0;
  if (n >= 10000000) return `${(n / 10000000).toFixed(2)} Cr`;
  if (n >= 100000) return `${(n / 100000).toFixed(2)} L`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)} K`;
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
};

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
  qtyMax: number,
  valMax: number,
  achMax: number
): CategoryLabelPos[] {
  const toY = (val: number, max: number) =>
    PLOT_HEIGHT * (1 - Math.max(0, Math.min(val, max)) / (max || 1));

  return data.map((d) => {
    const qtyVal = Number(d.qtyNos) || 0;
    const valCr = Number(d.valueCr) || 0;
    const achVal = Number(d.achPct) || 0;

    const yBarTop = toY(qtyVal, qtyMax);
    const estBarH = PLOT_HEIGHT - yBarTop;
    const yVal = toY(valCr, valMax);
    const yAch = toY(achVal, achMax);

    const occupied: number[] = [];
    if (estBarH < 28) {
      occupied.push(yBarTop - 8);
    }

    const pickOffset = (yDot: number, otherDotY: number): number => {
      const offsets = [-13, 18, -26, 30, -39, 42, -54];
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
        if (labelDist >= 17 && dotDist >= 12) {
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

    let valDy = -13;
    let achDy = -13;
    if (yVal <= yAch) {
      valDy = pickOffset(yVal, yAch);
      achDy = pickOffset(yAch, yVal);
    } else {
      achDy = pickOffset(yAch, yVal);
      valDy = pickOffset(yVal, yAch);
    }

    return { valDy, achDy };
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
      .filter((m: any) => {
        const val = typeof m === "object" && m !== null ? (m.value ?? m.label) : m;
        return String(val).trim().toUpperCase() !== "ALL";
      })
      .map((m: any) => ({
        label: String(m?.label || m?.name || m?.value || "").trim().toUpperCase(),
        value: String(m?.value ?? "").trim(),
      }))
      .filter((m: { label: string; value: string }) => m.label && /^\d+$/.test(m.value));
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
              const numVal = parseFloat(
                String(item.total_sales_cr ?? item.valCr ?? item.value ?? 0).replace(
                  /[^0-9.]/g,
                  ""
                )
              );
              return (
                rawTitle &&
                !["0", "", "z", "null", "none", "unknown"].includes(rawTitle.toLowerCase()) &&
                numVal > 0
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
    () => computeCategoryLabelPositions(chartData, qtyMax, valMax, achMax),
    [chartData, qtyMax, valMax, achMax]
  );

  const selectedMonthLabel =
    monthOptions.find((m) => m.value === selectedMonth)?.label || selectedMonth;

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-100 p-6 flex flex-col min-h-[430px]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-3">
          <h3 className="text-slate-800 font-bold text-lg text-left">
            Category Sales
          </h3>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/60 whitespace-nowrap">
            {selectedMonthLabel} {selectedYear}
          </span>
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
              <span>Value (Cr)</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#0EA5E9]">
              <span className="inline-block w-3 h-3 rounded-[2px] bg-[#0EA5E9]" aria-hidden="true" />
              <span>Qty (Nos)</span>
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
            minWidth: chartData.length > 0 ? `${Math.max(620, chartData.length * 78)}px` : "100%",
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
                margin={{ top: MARGIN_TOP, right: 24, bottom: MARGIN_BOTTOM, left: 10 }}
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
                  yAxisId="qty"
                  axisLine={{ stroke: "#0EA5E9" }}
                  tickLine={{ stroke: "#0EA5E9" }}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                  domain={[0, qtyMax]}
                  tickFormatter={(v: any) => formatCompactQty(Number(v))}
                />
                <YAxis yAxisId="val" hide domain={[0, valMax]} />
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
                          Qty (Nos): {Number(row.qtyNos).toLocaleString("en-IN")}
                        </p>
                        <p className="text-[#D97706] font-semibold">
                          Value: ₹{Number(row.valueCr).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr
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
                  yAxisId="qty"
                  dataKey="qtyNos"
                  name="Qty (Nos)"
                  fill="#0EA5E9"
                  barSize={46}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="qtyNos"
                    content={(props: any) => {
                      const { x, y, width, height, value, index } = props;
                      if (value === undefined || value === null || x === undefined || y === undefined) return null;
                      const h = Number(height || 0);
                      const yTop = Number(y);
                      const yBottom = yTop + h;
                      const isInside = h >= 28;
                      const row = chartData[index];
                      const qtyVal = Number(value) || 0;
                      const estPlotH = qtyVal > 0 ? (qtyMax / qtyVal) * h : h;
                      const yValDot = yBottom - ((Number(row?.valueCr) || 0) / (valMax || 1)) * estPlotH;
                      const yAchDot = yBottom - ((Number(row?.achPct) || 0) / (achMax || 1)) * estPlotH;
                      const yValLabel = yValDot + (labelPositions[index]?.valDy ?? -13);
                      const yAchLabel = yAchDot + (labelPositions[index]?.achDy ?? -13);

                      let yPos = yTop - 8;
                      if (isInside) {
                        const candidates = [yBottom - 10, yTop + h / 2 + 4, yTop + 17];
                        let best = candidates[0];
                        let bestDist = -1;
                        for (const c of candidates) {
                          const dist = Math.min(
                            Math.abs(c - yValDot),
                            Math.abs(c - yAchDot),
                            Math.abs(c - yValLabel),
                            Math.abs(c - yAchLabel)
                          );
                          if (dist > bestDist) {
                            bestDist = dist;
                            best = c;
                          }
                        }
                        yPos = best;
                      }

                      const labelText = formatCompactQty(qtyVal);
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
                  yAxisId="val"
                  type="linear"
                  dataKey="valueCr"
                  name="Value (Cr)"
                  stroke="#F59E0B"
                  strokeWidth={2.5}
                  dot={{ fill: "#F59E0B", stroke: "#ffffff", strokeWidth: 2, r: 4 }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="valueCr"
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
                          fontSize={11}
                          fontWeight="bold"
                          style={{ pointerEvents: "none" }}
                        >
                          {`${value}`}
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

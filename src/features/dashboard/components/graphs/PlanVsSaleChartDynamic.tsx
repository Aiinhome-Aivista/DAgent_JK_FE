import React, { useState, useEffect, useMemo } from "react";
import { defaultConfig, API_ENDPOINTS } from "@/src/services/api.config";
import { useSessionId, queuedFetch } from "./dashboardHooks";
import { getUserHierarchy } from "@/src/utils/userHierarchy";
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { Loader2 } from "lucide-react";

interface PlanVsSaleChartProps {
  onZoneClick?: (zone: string) => void;
  initialZone?: string | null;
  lockZone?: boolean;
}

type DrilldownLevel = "zone" | "region" | "territory";

interface SmartLabelPos {
  saleInside: boolean;
  saleDyFromTop: number;
  planDy: number;
  achDy: number;
}

const CHART_HEIGHT = 400;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 12;
const X_AXIS_HEIGHT = 70;
const EST_PLOT_HEIGHT = CHART_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM - X_AXIS_HEIGHT; // 280px exact

function computeSmartLabelPositions(
  data: any[],
  leftMax: number,
  rightMax: number
): SmartLabelPos[] {
  const toY = (val: number, max: number) =>
    EST_PLOT_HEIGHT * (1 - Math.max(0, Math.min(val, max)) / (max || 1));

  return data.map((d) => {
    const saleVal = Number(d.saleValue) || 0;
    const planVal = Number(d.planValue) || 0;
    const achVal = Number(d.achevValue) || 0;

    const yBarTop = toY(saleVal, leftMax);
    const estBarH = EST_PLOT_HEIGHT - yBarTop;
    const yPlan = toY(planVal, leftMax);
    const yAch = toY(achVal, rightMax);

    const occupied: number[] = [];

    // 1. Reserve Sale label position (inside bar if tall enough & clear, else above bar)
    let saleInside = estBarH >= 28;
    let saleY = yBarTop - 8;
    if (saleInside) {
      const candidates = [
        yBarTop + estBarH / 2 + 4,
        yBarTop + 17,
        EST_PLOT_HEIGHT - 10,
      ].filter((cy) => cy >= yBarTop + 13 && cy <= EST_PLOT_HEIGHT - 7);
      let best = candidates[0] ?? yBarTop + estBarH / 2 + 4;
      let bestDist = -1;
      for (const c of candidates) {
        const dist = Math.min(Math.abs(c - yPlan), Math.abs(c - yAch));
        if (dist > bestDist) {
          bestDist = dist;
          best = c;
        }
      }
      if (estBarH < 46 && bestDist < 14 && Math.min(Math.abs(yBarTop - 8 - yPlan), Math.abs(yBarTop - 8 - yAch)) > bestDist) {
        saleInside = false;
        saleY = yBarTop - 8;
      } else {
        saleY = best;
      }
    }
    occupied.push(saleY);

    // 2. Place Plan & Achieved labels avoiding Sale label, each other, and other dot
    const pickOffset = (yDot: number, otherDotY: number): number => {
      const offsets = [-13, 18, -26, 30, -39, 42, -54, -68];
      let bestOff = offsets[0];
      let bestScore = -Infinity;

      for (const off of offsets) {
        const cy = yDot + off;
        if (cy < -24 || cy > EST_PLOT_HEIGHT - 4) continue;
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

    let planDy = -13;
    let achDy = -13;
    if (yPlan <= yAch) {
      planDy = pickOffset(yPlan, yAch);
      achDy = pickOffset(yAch, yPlan);
    } else {
      achDy = pickOffset(yAch, yPlan);
      planDy = pickOffset(yPlan, yAch);
    }

    return { saleInside, saleDyFromTop: 0, planDy, achDy };
  });
}

export const PlanVsSaleChartDynamic: React.FC<PlanVsSaleChartProps> = ({
  onZoneClick,
  initialZone = null,
  lockZone = false
}) => {
  const userHierarchy = useMemo(() => getUserHierarchy(), []);
  const isRestricted = !!userHierarchy?.isZoneRestricted || lockZone;
  const assignedZone = userHierarchy?.zone_code || initialZone || null;
  const assignedRegion = userHierarchy?.region_code || null;

  const [level, setLevel] = useState<DrilldownLevel>("zone");
  const [selectedZone, setSelectedZone] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [dynamicRegionData, setDynamicRegionData] = useState<any[]>([]);
  const [fyLabel, setFyLabel] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const sessionId = useSessionId();

  const getFullName = (shortName: string) => {
    if (!shortName) return "Unknown";
    const map: Record<string, string> = {
      "CZ": "Central Zone",
      "WZ": "West Zone",
      "NP": "Nepal Zone",
      "NZ": "North Zone",
      "TZ": "South Zone II",
      "SZ": "South Zone I",
      "EZ": "East Zone"
    };
    return map[shortName.toUpperCase()] || shortName;
  };

  const getShortCode = (fullName: string) => {
    if (!fullName) return "";
    const map: Record<string, string> = {
      "Central Zone": "CZ",
      "West Zone": "WZ",
      "Nepal Zone": "NP",
      "North Zone": "NZ",
      "South Zone II": "TZ",
      "South Zone I": "SZ",
      "East Zone": "EZ"
    };
    return map[fullName] || fullName;
  };

  useEffect(() => {
    const fetchSalesRevenue = async () => {
      setIsLoading(true);
      try {
        if (!sessionId || sessionId === "null") {
          setIsLoading(false);
          return;
        }

        const uid = localStorage.getItem("DAgent_user_id") || localStorage.getItem("user_id");
        const params = new URLSearchParams();
        params.append("session_id", sessionId);
        params.append("level", level);

        if (level === "zone") {
          // If restricted, filter by assigned zone; if unrestricted, show all zones
          if (isRestricted && assignedZone) {
            params.append("zone", assignedZone);
          }
        } else if (level === "region") {
          // At region level, zone is either selected or user's assigned zone
          const effZone = selectedZone || assignedZone;
          if (effZone) params.append("zone", effZone);

          // If user has specific region access, lock region to assigned region
          if (userHierarchy?.isRegionRestricted && assignedRegion) {
            params.append("region", assignedRegion);
          }
        } else if (level === "territory") {
          // At territory level, pass zone and region
          const effZone = selectedZone || assignedZone;
          if (effZone) params.append("zone", effZone);
          const effRegion = selectedRegion || assignedRegion;
          if (effRegion) params.append("region", effRegion);
        }

        if (uid) params.append("user_id", uid);

        const url = `${defaultConfig.baseUrl}${API_ENDPOINTS.DASHBOARD.SALES_REVENUE}?${params.toString()}`;
        const response = await queuedFetch(url);
        const json = await response.json();
        if (json.fy_label) setFyLabel(json.fy_label);

        const rawList = Array.isArray(json) ? json : (json.data || (json.status === "success" ? json.data : null));

        if (rawList && Array.isArray(rawList)) {
          let listToProcess = rawList;

          // If user is restricted at zone level, guarantee that ONLY the assigned zone bar is shown!
          if (level === "zone" && isRestricted && assignedZone) {
            const shortZ = (getShortCode(assignedZone) || assignedZone).trim().toUpperCase();
            const fullZ = (getFullName(assignedZone) || assignedZone).trim().toUpperCase();
            const singleZoneList = rawList.filter((item: any) => {
              const itemZ = String(item.zone || item.zoneCode || "").trim().toUpperCase();
              const itemCity = String(item.city_or_zone_name || item.city || item.originalZone || "").trim().toUpperCase();
              return itemZ === shortZ || itemZ === fullZ || itemCity === shortZ || itemCity === fullZ;
            });
            if (singleZoneList.length > 0) {
              listToProcess = singleZoneList;
            }
          } else if (level === "region" && userHierarchy?.isRegionRestricted && assignedRegion) {
            // If user is restricted at region level, guarantee that ONLY the assigned region bar is shown!
            const targetR = assignedRegion.trim().toUpperCase();
            const singleRegionList = rawList.filter((item: any) => {
              const itemR = String(item.region || item.regionCode || item.city_or_zone_name || item.city || item.originalZone || "").trim().toUpperCase();
              return itemR === targetR;
            });
            if (singleRegionList.length > 0) {
              listToProcess = singleRegionList;
            }
          }

          const mappedData = listToProcess.map((item: any) => {
            const rawKey = item.zone || item.region || item.territory || item.city_or_zone_name || item.city || "Unknown";
            let displayName = rawKey;

            if (level === "zone") {
              displayName = item.zone ? getFullName(item.zone) : (item.city_or_zone_name || item.city || rawKey);
            } else if (level === "region") {
              displayName = item.region || item.city_or_zone_name || item.city || rawKey;
            } else {
              displayName = item.territory || item.city_or_zone_name || item.city || rawKey;
            }

            return {
              city: displayName,
              originalZone: rawKey,
              zone: item.zone || item.zoneCode || null,
              region: item.region || item.regionCode || null,
              territory: item.territory || item.territoryCode || null,
              planValue: Number(item.planValueCr ?? item.plan_value_cr ?? 0),
              saleValue: Number(item.saleValueCr ?? item.sale_value_cr ?? item.saleV ?? 0),
              achevValue: Number(item.achievValuePct ?? item.achiev_value_pct ?? 0)
            };
          }).sort((a: any, b: any) => String(a.city).localeCompare(String(b.city)));

          setDynamicRegionData(mappedData);
        } else {
          setDynamicRegionData([]);
        }
      } catch (error) {
        console.error("Error fetching dynamic sales revenue data:", error);
        setDynamicRegionData([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSalesRevenue();
  }, [sessionId, level, selectedZone, selectedRegion, isRestricted, assignedZone, assignedRegion]);

  const handleDrilldown = (data: any) => {
    const rawItem = data?.payload || data;
    if (!rawItem) return;
    const item =
      rawItem.zone || rawItem.region || rawItem.city
        ? rawItem
        : typeof data?.index === "number" && dynamicRegionData[data.index]
        ? dynamicRegionData[data.index]
        : { ...rawItem, city: rawItem.value || rawItem.city };

    if (level === "zone") {
      const clickedZone = item.zone || getShortCode(item.city || item.originalZone || item.value || "");
      if (clickedZone) {
        setSelectedZone(clickedZone);
        setLevel("region");
        if (onZoneClick) onZoneClick(clickedZone);
      }
    } else if (level === "region") {
      const clickedRegion = item.region || item.city || item.originalZone || item.value;
      if (clickedRegion) {
        setSelectedRegion(clickedRegion);
        setLevel("territory");
      }
    }
  };

  const handleBack = () => {
    if (level === "territory") {
      setLevel("region");
      setSelectedRegion(null);
    } else if (level === "region") {
      setLevel("zone");
      setSelectedRegion(null);
      setSelectedZone(null);
      if (onZoneClick) onZoneClick("");
    }
  };

  const showBackButton = level !== "zone";
  const backButtonTitle = level === "territory" ? "Back to Regions" : "Back to Zones";

  let titleSuffix = "";
  if (level === "region") {
    const z = selectedZone || assignedZone;
    titleSuffix = z ? (getFullName(z) || z) : "";
  } else if (level === "territory") {
    const z = selectedZone || assignedZone;
    const r = selectedRegion || assignedRegion;
    titleSuffix = r ? `${z ? getFullName(z) + " / " : ""}${r}` : "";
  }

  const { leftMax, rightMax } = useMemo(() => {
    if (!dynamicRegionData.length) return { leftMax: 100, rightMax: 100 };
    const maxL = Math.max(
      ...dynamicRegionData.map((d) =>
        Math.max(Number(d.planValue) || 0, Number(d.saleValue) || 0)
      ),
      1
    );
    const maxR = Math.max(
      ...dynamicRegionData.map((d) => Number(d.achevValue) || 0),
      100
    );
    return {
      leftMax: Math.ceil(maxL * 1.18),
      rightMax: Math.ceil(maxR * 1.18),
    };
  }, [dynamicRegionData]);

  const labelPositions = useMemo(
    () => computeSmartLabelPositions(dynamicRegionData, leftMax, rightMax),
    [dynamicRegionData, leftMax, rightMax]
  );

  const leftDomain: any = [0, leftMax];
  const rightDomain: any = [0, rightMax];

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-100 p-6 flex flex-col min-h-[400px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2">
          {showBackButton && (
            <button
              onClick={handleBack}
              className="bg-[#0070c0] text-white p-1 rounded hover:bg-blue-700 transition-colors flex items-center justify-center cursor-pointer"
              style={{ width: "24px", height: "24px" }}
              title={backButtonTitle}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          )}

          <div className="flex items-center gap-2">
            <h3 className="text-slate-800 font-bold text-lg text-left">
              Sales Revenue (Cr)
            </h3>
            {fyLabel && (
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
                {fyLabel}
              </span>
            )}
            {titleSuffix && (
              <span className="text-sm font-semibold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                - {titleSuffix}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
          <div className="flex items-center gap-1.5 text-[#84CC16]">
            <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
              <line x1="0" y1="6" x2="18" y2="6" stroke="#84CC16" strokeWidth="2" />
              <circle cx="9" cy="6" r="3" fill="#ffffff" stroke="#84CC16" strokeWidth="2" />
            </svg>
            <span>Achieved Value %</span>
          </div>
          <div className="flex items-center gap-1.5 text-[#F59E0B]">
            <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
              <line x1="0" y1="6" x2="18" y2="6" stroke="#F59E0B" strokeWidth="2" />
              <circle cx="9" cy="6" r="3" fill="#ffffff" stroke="#F59E0B" strokeWidth="2" />
            </svg>
            <span>Plan Value (Cr)</span>
          </div>
          <div className="flex items-center gap-1.5 text-[#0EA5E9]">
            <span className="inline-block w-3 h-3 rounded-[2px] bg-[#0EA5E9]" aria-hidden="true" />
            <span>Sale Value (Cr)</span>
          </div>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <div
          className="relative"
          style={{
            height: `${CHART_HEIGHT}px`,
            minWidth: dynamicRegionData.length > 0 ? `${Math.max(600, dynamicRegionData.length * 76)}px` : "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
        {isLoading ? (
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
        ) : dynamicRegionData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={dynamicRegionData}
              margin={{ top: MARGIN_TOP, right: 30, bottom: MARGIN_BOTTOM, left: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E2E8F0"
              />
              <XAxis
                dataKey="city"
                height={X_AXIS_HEIGHT}
                axisLine={{ stroke: "#CBD5E1" }}
                tickLine={false}
                interval={0}
                tick={(tickProps: any) => {
                  const { x, y, payload, index } = tickProps;
                  const canClick = level !== "territory";
                  return (
                    <g transform={`translate(${x},${y + 10})`}>
                      <text
                        x={0}
                        y={0}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize={10}
                        transform="rotate(-30)"
                        className={canClick ? "cursor-pointer hover:fill-[#0284C7] transition-colors" : ""}
                        style={{ cursor: canClick ? "pointer" : "default" }}
                        onClick={(e) => {
                          if (!canClick) return;
                          e.stopPropagation();
                          const target =
                            dynamicRegionData[index] || {
                              value: payload?.value,
                              index,
                            };
                          handleDrilldown(target);
                        }}
                      >
                        {payload?.value}
                      </text>
                    </g>
                  );
                }}
              />
              <YAxis
                yAxisId="left"
                axisLine={{ stroke: "#0EA5E9" }}
                tickLine={{ stroke: "#0EA5E9" }}
                tick={{ fill: "#64748B", fontSize: 12 }}
                domain={leftDomain}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                axisLine={{ stroke: "#84CC16" }}
                tickLine={{ stroke: "#84CC16" }}
                tick={{ fill: "#64748B", fontSize: 12 }}
                domain={rightDomain}
              />
              <Tooltip
                wrapperStyle={{ pointerEvents: "none", zIndex: 50 }}
                isAnimationActive={false}
                formatter={(value: any, name: any) => {
                  if (String(name).includes("%") || String(name).toLowerCase().includes("achiev")) {
                    return [`${value}%`, name];
                  }
                  return [`₹${value} Cr`, name];
                }}
                contentStyle={{
                  backgroundColor: "#fff",
                  borderRadius: "8px",
                  border: "1px solid #e2e8f0",
                  boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                }}
                cursor={{ fill: "rgba(14, 165, 233, 0.06)" }}
              />
              <Line
                yAxisId="left"
                type="linear"
                dataKey="planValue"
                name="Plan Value"
                stroke="#F59E0B"
                strokeWidth={2.5}
                dot={{ fill: "#F59E0B", stroke: "#ffffff", strokeWidth: 2, r: 4 }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="planValue"
                  content={(props: any) => {
                    const { x, y, value, index } = props;
                    if (value === undefined || value === null || x === undefined || y === undefined) return null;
                    const dy = labelPositions[index]?.planDy ?? -13;
                    return (
                      <text
                        x={Number(x)}
                        y={Number(y) + dy}
                        fill="#D97706"
                        stroke="#ffffff"
                        strokeWidth={5}
                        paintOrder="stroke"
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight="bold"
                        style={{ pointerEvents: "none" }}
                      >
                        {value}
                      </text>
                    );
                  }}
                />
              </Line>
              <Bar
                yAxisId="left"
                dataKey="saleValue"
                name="Sale Value"
                fill="#0EA5E9"
                barSize={46}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
                onClick={level !== "territory" ? handleDrilldown : undefined}
                cursor={level !== "territory" ? "pointer" : "default"}
              >
                <LabelList
                  dataKey="saleValue"
                  content={(props: any) => {
                    const { x, y, width, height, value, index } = props;
                    if (value === undefined || value === null || x === undefined || y === undefined) return null;
                    const h = Number(height || 0);
                    const yTop = Number(y);
                    const yBottom = yTop + h;
                    const row = dynamicRegionData[index];
                    const saleVal = Number(value) || 0;
                    const planVal = Number(row?.planValue) || 0;
                    const achVal = Number(row?.achevValue) || 0;
                    const pxPerUnitL = saleVal > 0 ? h / saleVal : 0;
                    const yPlanReal = pxPerUnitL > 0 ? yBottom - planVal * pxPerUnitL : -999;
                    const estPlotH = pxPerUnitL > 0 ? leftMax * pxPerUnitL : h;
                    const yAchReal = yBottom - (achVal / (rightMax || 1)) * estPlotH;
                    const yPlanLabel = yPlanReal + (labelPositions[index]?.planDy ?? -11);
                    const yAchLabel = yAchReal + (labelPositions[index]?.achDy ?? -11);

                    let isInside = h >= 28;
                    let yPos = yTop - 8;

                    if (isInside) {
                      if (h < 46) {
                        const midY = yTop + h / 2 + 4;
                        const aboveY = yTop - 8;
                        const midDist = Math.min(
                          Math.abs(midY - yPlanLabel),
                          Math.abs(midY - yAchLabel)
                        );
                        const aboveDist = Math.min(
                          Math.abs(aboveY - yPlanLabel),
                          Math.abs(aboveY - yAchLabel)
                        );
                        if (midDist < 16 && aboveDist > midDist) {
                          isInside = false;
                          yPos = aboveY;
                        } else {
                          yPos = midY;
                        }
                      } else {
                        const candidates = [yTop + h / 2 + 4, yTop + 17, yBottom - 10];
                        let best = candidates[0];
                        let bestDist = -1;
                        for (const c of candidates) {
                          const d = Math.min(
                            Math.abs(c - yPlanReal),
                            Math.abs(c - yAchReal),
                            Math.abs(c - yPlanLabel),
                            Math.abs(c - yAchLabel)
                          );
                          if (d > bestDist) {
                            bestDist = d;
                            best = c;
                          }
                        }
                        yPos = best;
                      }
                    }

                    const insideFontSize = String(value).length >= 7 ? 10 : 11;
                    return (
                      <text
                        x={Number(x) + Number(width) / 2}
                        y={yPos}
                        fill={isInside ? "#ffffff" : "#0284C7"}
                        stroke={isInside ? "#0EA5E9" : "#ffffff"}
                        strokeWidth={isInside ? 2.5 : 5}
                        paintOrder="stroke"
                        textAnchor="middle"
                        fontSize={isInside ? insideFontSize : 11}
                        fontWeight="bold"
                        style={{ pointerEvents: "none" }}
                      >
                        {value}
                      </text>
                    );
                  }}
                />
              </Bar>
              <Line
                yAxisId="right"
                type="linear"
                dataKey="achevValue"
                name="Achieved Value %"
                stroke="#84CC16"
                strokeWidth={2.5}
                dot={{ fill: "#84CC16", stroke: "#ffffff", strokeWidth: 2, r: 4 }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="achevValue"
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
                        strokeWidth={5}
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
          <span className="text-slate-400 font-medium text-sm">No sales revenue data available.</span>
        )}
        </div>
      </div>
    </div>
  );
};

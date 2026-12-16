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

const CHART_HEIGHT = 380;
const MARGIN_TOP = 35;
const MARGIN_BOTTOM = 40;
const PLOT_HEIGHT = CHART_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM; // 305px

function computeSmartLabelPositions(
  data: any[],
  leftMax: number,
  rightMax: number
): SmartLabelPos[] {
  const toY = (val: number, max: number) =>
    PLOT_HEIGHT * (1 - Math.max(0, Math.min(val, max)) / (max || 1));

  return data.map((d) => {
    const saleVal = Number(d.saleValue) || 0;
    const planVal = Number(d.planValue) || 0;
    const achVal = Number(d.achevValue) || 0;

    const yBarTop = toY(saleVal, leftMax);
    const barH = PLOT_HEIGHT - yBarTop;
    const yPlan = toY(planVal, leftMax);
    const yAch = toY(achVal, rightMax);

    const occupied: number[] = [];

    // 1. Place Sale Value label
    let saleInside = false;
    let saleY = yBarTop - 8;
    let saleDyFromTop = -8;

    if (barH >= 28) {
      saleInside = true;
      const candidates = [
        yBarTop + 16,
        yBarTop + barH - 9,
        yBarTop + barH / 2 + 4,
      ].filter((cy) => cy >= yBarTop + 13 && cy <= PLOT_HEIGHT - 6);

      if (candidates.length > 0) {
        let best = candidates[0];
        let bestScore = -1;
        for (const c of candidates) {
          const score = Math.min(Math.abs(c - yPlan), Math.abs(c - yAch));
          if (score > bestScore) {
            bestScore = score;
            best = c;
          }
        }
        saleY = best;
        saleDyFromTop = best - yBarTop;
      } else {
        saleDyFromTop = 16;
        saleY = yBarTop + 16;
      }
    }
    occupied.push(saleY);

    // 2. Place Plan & Achieved labels without overlapping Sale or each other
    const pickOffset = (yDot: number): number => {
      const offsets = [-11, 17, -24, 29, -37];
      let bestOff = offsets[0];
      let bestMinDist = -1;

      for (const off of offsets) {
        const cy = yDot + off;
        if (cy < -20 || cy > PLOT_HEIGHT - 4) continue;
        const minDist = occupied.reduce(
          (min, oy) => Math.min(min, Math.abs(cy - oy)),
          Infinity
        );
        if (minDist >= 16) {
          occupied.push(cy);
          return off;
        }
        if (minDist > bestMinDist) {
          bestMinDist = minDist;
          bestOff = off;
        }
      }
      occupied.push(yDot + bestOff);
      return bestOff;
    };

    // Upper dot gets first pick (usually above), lower dot adapts
    let planDy = -11;
    let achDy = -11;
    if (yPlan <= yAch) {
      planDy = pickOffset(yPlan);
      achDy = pickOffset(yAch);
    } else {
      achDy = pickOffset(yAch);
      planDy = pickOffset(yPlan);
    }

    return { saleInside, saleDyFromTop, planDy, achDy };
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
    const item = data?.payload || data;
    if (!item) return;

    if (level === "zone") {
      const clickedZone = item.zone || getShortCode(item.city || item.originalZone || "");
      if (clickedZone) {
        setSelectedZone(clickedZone);
        setLevel("region");
        if (onZoneClick) onZoneClick(clickedZone);
      }
    } else if (level === "region") {
      const clickedRegion = item.region || item.city || item.originalZone;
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
            <span className="text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
              2026 YTD
            </span>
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
            <span>Plan Value</span>
          </div>
          <div className="flex items-center gap-1.5 text-[#0EA5E9]">
            <span className="inline-block w-3 h-3 rounded-[2px] bg-[#0EA5E9]" aria-hidden="true" />
            <span>Sale Value</span>
          </div>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <div
          className="relative"
          style={{
            height: `${CHART_HEIGHT}px`,
            minWidth: dynamicRegionData.length > 0 ? `${Math.max(600, dynamicRegionData.length * 68)}px` : "100%",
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
                axisLine={{ stroke: "#CBD5E1" }}
                tickLine={false}
                angle={-30}
                tick={{
                  fill: "#64748B",
                  fontSize: 10,
                  textAnchor: "end",
                  dy: 10,
                  cursor: level !== "territory" ? "pointer" : "default",
                }}
                onClick={level !== "territory" ? handleDrilldown : undefined}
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
                contentStyle={{
                  backgroundColor: "#fff",
                  borderRadius: "8px",
                  border: "1px solid #e2e8f0",
                  boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                }}
                cursor={{ fill: "transparent" }}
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
              >
                <LabelList
                  dataKey="planValue"
                  content={(props: any) => {
                    const { x, y, value, index } = props;
                    if (value === undefined || value === null || x === undefined || y === undefined) return null;
                    const dy = labelPositions[index]?.planDy ?? -11;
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
                barSize={40}
                radius={[4, 4, 0, 0]}
                onClick={level !== "territory" ? handleDrilldown : undefined}
                cursor={level !== "territory" ? "pointer" : "default"}
              >
                <LabelList
                  dataKey="saleValue"
                  content={(props: any) => {
                    const { x, y, width, height, value, index } = props;
                    if (value === undefined || value === null) return null;
                    const pos = labelPositions[index];
                    const isInside = pos ? pos.saleInside : Number(height || 0) >= 28;
                    const yPos = pos
                      ? Number(y) + pos.saleDyFromTop
                      : isInside
                      ? Number(y) + 16
                      : Number(y) - 8;
                    return (
                      <text
                        x={Number(x) + Number(width) / 2}
                        y={yPos}
                        fill={isInside ? "#ffffff" : "#0284C7"}
                        stroke={isInside ? "none" : "#ffffff"}
                        strokeWidth={isInside ? 0 : 4}
                        paintOrder="stroke"
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight="bold"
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
              >
                <LabelList
                  dataKey="achevValue"
                  content={(props: any) => {
                    const { x, y, value, index } = props;
                    if (value === undefined || value === null || x === undefined || y === undefined) return null;
                    const dy = labelPositions[index]?.achDy ?? -11;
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

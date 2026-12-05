import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  RotateCcw,
  Check,
} from "lucide-react";
import { useAvailableYears } from "./dashboardHooks";

export interface PeriodFilterValue {
  mode: "month" | "date_range";
  selectedMonths: number[];
  selectedYear: number;
  startDate?: string;
  endDate?: string;
  label: string;
}

interface SalesSummaryPeriodFilterProps {
  value: PeriodFilterValue;
  onChange: (newValue: PeriodFilterValue) => void;
  disabled?: boolean;
  masterMonths?: Array<{ month_no: number; month_name: string }>;
}

export const SalesSummaryPeriodFilter: React.FC<SalesSummaryPeriodFilterProps> = ({
  value,
  onChange,
  disabled = false,
  masterMonths,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [mode, setMode] = useState<"month" | "date_range">(value.mode || "month");
  
  // Month selection local draft
  const currentYear = value.selectedYear || new Date().getFullYear();
  const [draftMonths, setDraftMonths] = useState<number[]>(
    value.selectedMonths && value.selectedMonths.length > 0 ? value.selectedMonths : [11]
  );

  // Date range local draft
  const [draftStartDate, setDraftStartDate] = useState<string>(value.startDate || "");
  const [draftEndDate, setDraftEndDate] = useState<string>(value.endDate || "");
  const [activePicker, setActivePicker] = useState<"start" | "end" | null>(null);

  // Interactive mini calendar state
  const [calYear, setCalYear] = useState<number>(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(new Date().getMonth() + 1);

  const containerRef = useRef<HTMLDivElement>(null);
  const { availableYears, availableMonths } = useAvailableYears();

  const yearOptions = useMemo(() => {
    const parsed = (availableYears || [])
      .map((y: any) => {
        const val = typeof y === "object" && y !== null ? (y.value ?? y.label) : y;
        return parseInt(String(val).trim(), 10);
      })
      .filter((n: number) => !isNaN(n) && n > 2000);
    return Array.from(new Set(parsed)).sort((a, b) => b - a);
  }, [availableYears]);

  const minYear = yearOptions[yearOptions.length - 1] ?? calYear;
  const maxYear = yearOptions[0] ?? calYear;

  // Synchronize state when popover opens or prop changes
  useEffect(() => {
    if (isOpen) {
      setMode(value.mode || "month");
      setDraftMonths(value.selectedMonths && value.selectedMonths.length > 0 ? value.selectedMonths : [11]);
      setDraftStartDate(value.startDate || "");
      setDraftEndDate(value.endDate || "");
      setActivePicker(null);
    }
  }, [isOpen, value]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Months dictionary (from masterMonths prop or dynamic /available-years API)
  const monthsList = useMemo(() => {
    if (masterMonths && masterMonths.length > 0) {
      return masterMonths;
    }
    return (availableMonths || [])
      .filter((m: any) => {
        if (typeof m === "object" && m !== null) {
          const lbl = String(m.label ?? m.name ?? "").trim().toUpperCase();
          const val = String(m.value ?? "").trim().toUpperCase();
          return lbl !== "ALL" && val !== "ALL";
        }
        return String(m).trim().toUpperCase() !== "ALL";
      })
      .map((m: any, idx: number) => {
        if (typeof m === "object" && m !== null) {
          const month_no = typeof m.value === "number" ? m.value : parseInt(m.value, 10) || idx + 1;
          const month_name = String(m.label || m.name || m.value).toUpperCase();
          return { month_no, month_name };
        }
        return { month_no: idx + 1, month_name: String(m).toUpperCase() };
      });
  }, [masterMonths, availableMonths]);

  // Helper to format label
  const buildLabel = (
    fMode: "month" | "date_range",
    fMonths: number[],
    fYear: number,
    fStart?: string,
    fEnd?: string
  ): string => {
    if (fMode === "date_range") {
      if (fStart && fEnd) {
        return `${fStart} to ${fEnd}`;
      }
      return "Custom Date Range";
    }

    if (fMonths.length === 0 || fMonths.length === 12) {
      return `All Months (${fYear})`;
    }
    if (fMonths.length === 1) {
      const mObj = monthsList.find((m) => m.month_no === fMonths[0]);
      return `${mObj ? mObj.month_name : "Month " + fMonths[0]} ${fYear}`;
    }
    const sorted = [...fMonths].sort((a, b) => a - b);
    if (sorted.length <= 3) {
      const names = sorted
        .map((m) => monthsList.find((item) => item.month_no === m)?.month_name || m)
        .join(", ");
      return `${names} ${fYear}`;
    }
    return `${sorted.length} Months (${fYear})`;
  };

  const handleToggleMonth = (mNum: number) => {
    if (draftMonths.includes(mNum)) {
      if (draftMonths.length > 1) {
        setDraftMonths(draftMonths.filter((m) => m !== mNum));
      }
    } else {
      setDraftMonths([...draftMonths, mNum].sort((a, b) => a - b));
    }
  };

  const handleApplyMonth = () => {
    const newMonths = draftMonths.length > 0 ? draftMonths : [new Date().getMonth() + 1];
    const newLabel = buildLabel("month", newMonths, currentYear);
    onChange({
      mode: "month",
      selectedMonths: newMonths,
      selectedYear: currentYear,
      label: newLabel,
    });
    setIsOpen(false);
  };

  const handleApplyRange = () => {
    if (!draftStartDate || !draftEndDate) return;
    let s = draftStartDate;
    let e = draftEndDate;
    if (s > e) {
      const temp = s;
      s = e;
      e = temp;
    }
    const newLabel = buildLabel("date_range", [], currentYear, s, e);
    onChange({
      mode: "date_range",
      selectedMonths: [],
      selectedYear: parseInt(s.split("-")[0], 10) || currentYear,
      startDate: s,
      endDate: e,
      label: newLabel,
    });
    setIsOpen(false);
  };

  const handleReset = (e: React.MouseEvent) => {
    e.stopPropagation();
    const currM = new Date().getMonth() + 1;
    const currY = new Date().getFullYear();
    const mObj = monthsList.find((m) => m.month_no === currM);
    onChange({
      mode: "month",
      selectedMonths: [currM],
      selectedYear: currY,
      label: `${mObj ? mObj.month_name : "NOV"} ${currY}`,
    });
    setIsOpen(false);
  };

  const isCustom =
    value.mode === "date_range" ||
    (value.selectedMonths && value.selectedMonths.length > 1);

  // Calendar generation helpers
  const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => new Date(year, month - 1, 1).getDay();

  const handlePrevCalMonth = () => {
    if (calMonth > 1) {
      setCalMonth((prev) => prev - 1);
    } else if (calYear > minYear) {
      setCalYear((prev) => prev - 1);
      setCalMonth(12);
    }
  };

  const handleNextCalMonth = () => {
    if (calMonth < 12) {
      setCalMonth((prev) => prev + 1);
    } else if (calYear < maxYear) {
      setCalYear((prev) => prev + 1);
      setCalMonth(1);
    }
  };

  const handleSelectDay = (day: number) => {
    const formatted = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (activePicker === "start") {
      setDraftStartDate(formatted);
      if (draftEndDate && formatted > draftEndDate) {
        setDraftEndDate("");
      }
      setActivePicker("end");
    } else if (activePicker === "end") {
      if (draftStartDate && formatted < draftStartDate) {
        setDraftEndDate(draftStartDate);
        setDraftStartDate(formatted);
      } else {
        setDraftEndDate(formatted);
      }
      setActivePicker(null);
    }
  };

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-2xs transition-all cursor-pointer ${
          isCustom
            ? "bg-indigo-50/90 border-indigo-300 text-indigo-700 hover:bg-indigo-100/80"
            : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-slate-50"
        } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
        title="Filter by Multi-Month or Custom Date Range"
      >
        <CalendarIcon className={`w-3.5 h-3.5 ${isCustom ? "text-indigo-600" : "text-indigo-500"}`} />
        <span className="text-[11px] font-bold tracking-tight">
          {value.label || "Select Period"}
        </span>
        {isCustom && (
          <span
            onClick={handleReset}
            className="p-0.5 hover:bg-indigo-200/60 rounded text-indigo-600 transition-colors ml-0.5"
            title="Reset to default single month"
          >
            <X className="w-3 h-3" />
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 z-[100] w-[270px] bg-white rounded-xl shadow-2xl border border-slate-200 p-2.5 text-slate-700 flex flex-col gap-2.5 animate-in fade-in zoom-in-95 duration-100">
          {/* Mode Switcher Tabs */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => setMode("month")}
              className={`flex-1 py-1 rounded-md text-center transition-all cursor-pointer ${
                mode === "month"
                  ? "bg-white text-indigo-600 shadow-xs font-bold"
                  : "hover:text-slate-900"
              }`}
            >
              Multi-Month
            </button>
            <button
              type="button"
              onClick={() => setMode("date_range")}
              className={`flex-1 py-1 rounded-md text-center transition-all cursor-pointer ${
                mode === "date_range"
                  ? "bg-white text-indigo-600 shadow-xs font-bold"
                  : "hover:text-slate-900"
              }`}
            >
              Custom Date Range
            </button>
          </div>

          {mode === "month" ? (
            /* ================= MONTH MULTI-SELECT TAB ================= */
            <div className="flex flex-col gap-2.5">
              {/* 12-Month Multi-Select Grid */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Select Month(s)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])}
                      className="text-[10px] text-indigo-600 hover:underline font-semibold cursor-pointer"
                    >
                      All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setDraftMonths([new Date().getMonth() + 1])}
                      className="text-[10px] text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                    >
                      Current
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {monthsList.map((m) => {
                    const isSelected = draftMonths.includes(m.month_no);
                    return (
                      <button
                        key={m.month_no}
                        type="button"
                        onClick={() => handleToggleMonth(m.month_no)}
                        className={`py-1.5 text-xs font-semibold rounded-md border text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          isSelected
                            ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                            : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                        }`}
                      >
                        {m.month_name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Apply Button */}
              <button
                type="button"
                onClick={handleApplyMonth}
                className="w-full mt-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-xs font-semibold rounded-lg shadow-xs transition-all cursor-pointer text-center"
              >
                {draftMonths.length === 1
                  ? `Apply ${monthsList.find((m) => m.month_no === draftMonths[0])?.month_name}`
                  : `Apply (${draftMonths.length} Months Selected)`}
              </button>
            </div>
          ) : (
            /* ================= DATE RANGE TAB ================= */
            <div className="flex flex-col gap-2.5">
              {/* Start & End Date Inputs (Stacked Vertically) */}
              <div className="flex flex-col gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    START DATE
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePicker(activePicker === "start" ? null : "start");
                      if (draftStartDate) {
                        const parts = draftStartDate.split("-");
                        setCalYear(parseInt(parts[0], 10));
                        setCalMonth(parseInt(parts[1], 10));
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg border transition-all cursor-pointer ${
                      activePicker === "start"
                        ? "border-indigo-500 ring-2 ring-indigo-100 bg-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <span className={draftStartDate ? "font-semibold text-slate-800" : "text-slate-400"}>
                      {draftStartDate || "YYYY-MM-DD"}
                    </span>
                    <CalendarIcon className={`w-4 h-4 ${activePicker === "start" ? "text-indigo-600" : "text-slate-400"}`} />
                  </button>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    END DATE
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePicker(activePicker === "end" ? null : "end");
                      if (draftEndDate) {
                        const parts = draftEndDate.split("-");
                        setCalYear(parseInt(parts[0], 10));
                        setCalMonth(parseInt(parts[1], 10));
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg border transition-all cursor-pointer ${
                      activePicker === "end"
                        ? "border-indigo-500 ring-2 ring-indigo-100 bg-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <span className={draftEndDate ? "font-semibold text-slate-800" : "text-slate-400"}>
                      {draftEndDate || "YYYY-MM-DD"}
                    </span>
                    <CalendarIcon className={`w-4 h-4 ${activePicker === "end" ? "text-indigo-600" : "text-slate-400"}`} />
                  </button>
                </div>
              </div>

              {/* Interactive Calendar Drop (Matching User Image) */}
              {activePicker && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2.5 shadow-2xs animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">
                      PICK {activePicker === "start" ? "START DATE" : "END DATE"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePicker(null)}
                      className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Header: Month and Year boxes with < and > */}
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      disabled={calYear <= minYear && calMonth <= 1}
                      onClick={handlePrevCalMonth}
                      className="p-1 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed rounded text-slate-600 cursor-pointer"
                      title="Previous Month"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-2">
                      {/* Month Selector Box (Clicking opens month dropdown) */}
                      <div className="relative border border-slate-200 rounded-lg px-3 py-1 bg-white shadow-2xs hover:border-indigo-400 transition-colors flex items-center gap-1.5 cursor-pointer">
                        <select
                          value={calMonth}
                          onChange={(e) => setCalMonth(Number(e.target.value))}
                          className="text-xs font-bold text-slate-800 bg-transparent border-0 focus:outline-none cursor-pointer pr-4 appearance-none"
                          title="Click to select month"
                        >
                          {monthsList.map((m) => (
                            <option key={m.month_no} value={m.month_no}>
                              {m.month_name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
                      </div>

                      {/* Dynamic Year Selector Box (matching Key Metrics) */}
                      <div className="relative border border-slate-200 rounded-lg px-3 py-1 bg-white shadow-2xs hover:border-indigo-400 transition-colors flex items-center gap-1.5 cursor-pointer">
                        <select
                          value={calYear}
                          onChange={(e) => setCalYear(Number(e.target.value))}
                          className="text-xs font-bold text-slate-800 bg-transparent border-0 focus:outline-none cursor-pointer pr-4 appearance-none"
                          title="Click to select year"
                        >
                          {yearOptions.map((yr) => (
                            <option key={yr} value={yr}>
                              {yr}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={calYear >= maxYear && calMonth >= 12}
                      onClick={handleNextCalMonth}
                      className="p-1 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed rounded text-slate-600 cursor-pointer"
                      title="Next Month"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Day Names with divider */}
                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 border-b border-slate-100 pb-1.5">
                    {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>

                  {/* Days Grid */}
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {Array.from({ length: firstDayOfMonth(calYear, calMonth) }).map((_, i) => (
                      <div key={`empty-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth(calYear, calMonth) }).map((_, i) => {
                      const day = i + 1;
                      const dateStr = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                      const isStart = draftStartDate === dateStr;
                      const isEnd = draftEndDate === dateStr;
                      const inRange = draftStartDate && draftEndDate && dateStr >= draftStartDate && dateStr <= draftEndDate;

                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleSelectDay(day)}
                          className={`h-6 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                            isStart || isEnd
                              ? "bg-indigo-600 text-white font-bold"
                              : inRange
                              ? "bg-indigo-100 text-indigo-800"
                              : "hover:bg-slate-100 text-slate-700"
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Apply Range Button */}
              <button
                type="button"
                disabled={!draftStartDate || !draftEndDate}
                onClick={handleApplyRange}
                className={`w-full py-2 text-xs font-semibold rounded-lg shadow-2xs transition-all cursor-pointer text-center ${
                  !draftStartDate || !draftEndDate
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white active:scale-[0.99]"
                }`}
              >
                Apply Range
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};


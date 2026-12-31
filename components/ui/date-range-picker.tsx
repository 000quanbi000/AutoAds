"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface DateRangePickerProps {
  since: string; // YYYY-MM-DD
  until: string; // YYYY-MM-DD
  onChange: (nextSince: string, nextUntil: string) => void;
  className?: string;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function getVnTodayYmd(offsetDays = 0): string {
  const now = new Date();
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 86_400_000);
  return `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, "0")}-${String(
    vn.getUTCDate()
  ).padStart(2, "0")}`;
}

function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const t = getVnTodayYmd();
    return parseYmd(t);
  }
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function toYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function fmtDmy(ymd: string): string {
  const { y, m, d } = parseYmd(ymd);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

export default function DateRangePicker({
  since,
  until,
  onChange,
  className,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Draft range while popover is open
  const [draftStart, setDraftStart] = useState(since);
  const [draftEnd, setDraftEnd] = useState(until);
  const [selectingEnd, setSelectingEnd] = useState(false);
  const [hoverYmd, setHoverYmd] = useState<string | null>(null);
  const anchorRef = useRef<string | null>(null);

  const todayYmd = getVnTodayYmd(0);
  const todayParts = useMemo(() => parseYmd(todayYmd), [todayYmd]);

  const initialMonth = useMemo(() => {
    const p = parseYmd(until || since || todayYmd);
    return { y: p.y, m: p.m };
  }, [since, until, todayYmd]);

  const [viewYear, setViewYear] = useState(initialMonth.y);
  const [viewMonth, setViewMonth] = useState(initialMonth.m);

  useEffect(() => {
    if (open) {
      setDraftStart(since);
      setDraftEnd(until);
      setSelectingEnd(false);
      setHoverYmd(null);
      anchorRef.current = null;
      const p = parseYmd(until || since || todayYmd);
      setViewYear(p.y);
      setViewMonth(p.m);
    }
  }, [open, since, until, todayYmd]);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [open]);

  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = todayParts.y - 3; y <= todayParts.y + 1; y++) {
      list.push(y);
    }
    return list;
  }, [todayParts.y]);

  const presets = useMemo(() => {
    const t = todayParts;
    const firstOfMonth = toYmd(t.y, t.m, 1);
    const prevMonthY = t.m === 1 ? t.y - 1 : t.y;
    const prevMonthM = t.m === 1 ? 12 : t.m - 1;
    const lastDayPrevMonth = new Date(Date.UTC(prevMonthY, prevMonthM, 0)).getUTCDate();
    const quarterStartM = Math.floor((t.m - 1) / 3) * 3 + 1;

    return [
      { label: "Hôm nay", s: todayYmd, e: todayYmd },
      { label: "Hôm qua", s: getVnTodayYmd(-1), e: getVnTodayYmd(-1) },
      { label: "7 ngày qua", s: getVnTodayYmd(-6), e: todayYmd },
      { label: "14 ngày qua", s: getVnTodayYmd(-13), e: todayYmd },
      { label: "30 ngày qua", s: getVnTodayYmd(-29), e: todayYmd },
      { label: "Tháng này", s: firstOfMonth, e: todayYmd },
      {
        label: "Tháng trước",
        s: toYmd(prevMonthY, prevMonthM, 1),
        e: toYmd(prevMonthY, prevMonthM, lastDayPrevMonth),
      },
      { label: "Quý này", s: toYmd(t.y, quarterStartM, 1), e: todayYmd },
      { label: "Năm nay", s: toYmd(t.y, 1, 1), e: todayYmd },
    ];
  }, [todayParts, todayYmd]);

  // Build calendar cells for current viewMonth (Monday-first)
  const calendarDays = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();

    const cells: Array<{ ymd: string | null; day: number | null }> = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push({ ymd: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ ymd: toYmd(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function prevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  // Click 2 bước xuyên tháng/năm: Click 1 chọn ngày đầu -> thoải mái đổi Tháng/Năm -> Click 2 chọn ngày cuối
  function handleDayClick(ymd: string) {
    if (!selectingEnd) {
      anchorRef.current = ymd;
      setDraftStart(ymd);
      setDraftEnd(ymd);
      setSelectingEnd(true);
    } else {
      const anchor = anchorRef.current || draftStart;
      if (ymd < anchor) {
        setDraftStart(ymd);
        setDraftEnd(anchor);
      } else {
        setDraftStart(anchor);
        setDraftEnd(ymd);
      }
      anchorRef.current = null;
      setSelectingEnd(false);
    }
  }

  function handleDirectStartChange(val: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
    setDraftStart(val);
    if (val > draftEnd) setDraftEnd(val);
    setSelectingEnd(false);
    anchorRef.current = null;
    const p = parseYmd(val);
    setViewYear(p.y);
    setViewMonth(p.m);
  }

  function handleDirectEndChange(val: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
    setDraftEnd(val);
    if (val < draftStart) setDraftStart(val);
    setSelectingEnd(false);
    anchorRef.current = null;
    const p = parseYmd(val);
    setViewYear(p.y);
    setViewMonth(p.m);
  }

  // Khoảng hiển thị highlight (bao gồm preview khi di chuột chọn ngày thứ 2 xuyên tháng/năm)
  const [visualStart, visualEnd] = useMemo(() => {
    if (selectingEnd && hoverYmd) {
      const anchor = anchorRef.current || draftStart;
      return hoverYmd < anchor ? [hoverYmd, anchor] : [anchor, hoverYmd];
    }
    return draftStart <= draftEnd ? [draftStart, draftEnd] : [draftEnd, draftStart];
  }, [draftStart, draftEnd, selectingEnd, hoverYmd]);

  function handleApply() {
    const [s, e] = draftStart <= draftEnd ? [draftStart, draftEnd] : [draftEnd, draftStart];
    onChange(s, e);
    setOpen(false);
  }

  function handlePresetClick(s: string, e: string) {
    onChange(s, e);
    setOpen(false);
  }

  const displayLabel =
    since === until ? fmtDmy(since) : `${fmtDmy(since)} – ${fmtDmy(until)}`;

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer",
          open
            ? "border-blue-500 bg-slate-900 text-white ring-2 ring-blue-500/20"
            : "border-slate-700 bg-slate-950 text-slate-100 hover:border-slate-600 hover:bg-slate-900"
        )}
      >
        <Calendar className="h-3.5 w-3.5 text-blue-400" />
        <span>{displayLabel}</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 flex flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f172a] shadow-2xl sm:flex-row">
          {/* Cột chọn nhanh */}
          <div className="flex flex-row flex-wrap gap-1 border-b border-slate-800 bg-slate-950/70 p-2.5 sm:w-36 sm:flex-col sm:border-b-0 sm:border-r">
            {presets.map((p) => {
              const active = since === p.s && until === p.e;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePresetClick(p.s, p.e)}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer",
                    active
                      ? "bg-blue-600 text-white font-semibold"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Lịch click chọn 2 bước xuyên tháng/năm + 2 ô Từ ngày -> Đến ngày */}
          <div className="w-[304px] select-none p-3.5 space-y-3">
            {/* 2 ô chọn trực tiếp Từ ngày -> Đến ngày */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-0.5">
                  Từ ngày
                </label>
                <input
                  type="date"
                  value={draftStart}
                  onChange={(e) => handleDirectStartChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-white [color-scheme:dark] focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-0.5">
                  Đến ngày
                </label>
                <input
                  type="date"
                  value={draftEnd}
                  onChange={(e) => handleDirectEndChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-white [color-scheme:dark] focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Thanh chuyển Tháng / Năm nhanh */}
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Tháng trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1.5">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m} className="bg-slate-900">
                      Tháng {m}
                    </option>
                  ))}
                </select>
                <select
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y} className="bg-slate-900">
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={nextMonth}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Tháng sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div>
              <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slate-500">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
                {calendarDays.map((cell, idx) => {
                  if (!cell.ymd || !cell.day) {
                    return <div key={`b-${idx}`} />;
                  }
                  const isStart = cell.ymd === visualStart;
                  const isEnd = cell.ymd === visualEnd;
                  const isInRange = cell.ymd > visualStart && cell.ymd < visualEnd;
                  const isToday = cell.ymd === todayYmd;

                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={() => handleDayClick(cell.ymd!)}
                      onMouseEnter={() => setHoverYmd(cell.ymd!)}
                      onMouseLeave={() => setHoverYmd(null)}
                      className={cn(
                        "h-8 w-full text-xs font-medium transition cursor-pointer",
                        isStart || isEnd
                          ? "rounded-lg bg-blue-600 font-bold text-white shadow"
                          : isInRange
                          ? "bg-blue-500/25 text-blue-200"
                          : "rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white",
                        isToday && !isStart && !isEnd && "ring-1 ring-emerald-500/60 text-emerald-300"
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer trạng thái + Áp dụng */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
              <div className="text-[11px] leading-tight">
                {selectingEnd ? (
                  <span className="text-amber-300 font-medium">
                    Chọn ngày kết thúc <span className="text-slate-400">(hoặc Áp dụng 1 ngày)</span>
                  </span>
                ) : (
                  <span className="text-slate-300 font-semibold">
                    {visualStart === visualEnd
                      ? fmtDmy(visualStart)
                      : `${fmtDmy(visualStart)} → ${fmtDmy(visualEnd)}`}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleApply}
                className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

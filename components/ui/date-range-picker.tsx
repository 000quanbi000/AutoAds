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
  const [dragging, setDragging] = useState(false);
  const anchorRef = useRef<string | null>(null);
  const dragMovedRef = useRef(false);

  const initialMonth = useMemo(() => {
    const p = parseYmd(until || since || getVnTodayYmd());
    return { y: p.y, m: p.m };
  }, [since, until]);

  const [viewYear, setViewYear] = useState(initialMonth.y);
  const [viewMonth, setViewMonth] = useState(initialMonth.m);

  useEffect(() => {
    if (open) {
      setDraftStart(since);
      setDraftEnd(until);
      setSelectingEnd(false);
      setHoverYmd(null);
      setDragging(false);
      anchorRef.current = null;
      dragMovedRef.current = false;
      const p = parseYmd(until || since || getVnTodayYmd());
      setViewYear(p.y);
      setViewMonth(p.m);
    }
  }, [open, since, until]);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleMouseUp() {
      if (dragging) {
        setDragging(false);
        // Nếu người dùng thực sự giữ chuột kéo sang ngày khác -> chốt khoảng ngay;
        // Nếu chỉ click 1 ngày rồi thả -> giữ selectingEnd = true để có thể click ngày thứ 2 (hoặc bấm Áp dụng cho đúng 1 ngày)
        if (dragMovedRef.current) {
          setSelectingEnd(false);
        }
      }
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [open, dragging]);

  const todayYmd = getVnTodayYmd(0);

  const presets = useMemo(() => {
    const t = parseYmd(todayYmd);
    const firstOfMonth = toYmd(t.y, t.m, 1);
    const prevMonthY = t.m === 1 ? t.y - 1 : t.y;
    const prevMonthM = t.m === 1 ? 12 : t.m - 1;
    const lastDayPrevMonth = new Date(Date.UTC(prevMonthY, prevMonthM, 0)).getUTCDate();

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
    ];
  }, [todayYmd]);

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

  function handleDayMouseDown(e: React.MouseEvent, ymd: string) {
    e.preventDefault(); // Chặn kéo chọn chữ mặc định của trình duyệt để kéo chuột chọn khoảng ngày siêu mượt
    if (!selectingEnd) {
      // Bắt đầu chọn khoảng mới (hoặc chọn 1 ngày duy nhất)
      anchorRef.current = ymd;
      dragMovedRef.current = false;
      setDraftStart(ymd);
      setDraftEnd(ymd);
      setSelectingEnd(true);
      setDragging(true);
    } else {
      // Click lần 2 để chốt ngày kết thúc
      const anchor = anchorRef.current || draftStart;
      if (ymd < anchor) {
        setDraftStart(ymd);
        setDraftEnd(anchor);
      } else {
        setDraftStart(anchor);
        setDraftEnd(ymd);
      }
      anchorRef.current = null;
      dragMovedRef.current = false;
      setSelectingEnd(false);
      setDragging(false);
    }
  }

  function handleDayMouseEnter(ymd: string) {
    setHoverYmd(ymd);
    if (dragging && anchorRef.current) {
      const anchor = anchorRef.current;
      if (ymd !== anchor) {
        dragMovedRef.current = true;
      }
      if (ymd < anchor) {
        setDraftStart(ymd);
        setDraftEnd(anchor);
      } else {
        setDraftStart(anchor);
        setDraftEnd(ymd);
      }
    }
  }

  // Tính khoảng hiển thị highlight (gồm cả preview khi di chuột lúc đang chọn ngày thứ 2)
  const [visualStart, visualEnd] = useMemo(() => {
    if (selectingEnd && hoverYmd && !dragging) {
      return hoverYmd < draftStart ? [hoverYmd, draftStart] : [draftStart, hoverYmd];
    }
    return draftStart <= draftEnd ? [draftStart, draftEnd] : [draftEnd, draftStart];
  }, [draftStart, draftEnd, selectingEnd, hoverYmd, dragging]);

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
          "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition",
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
                    "rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition",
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

          {/* Lịch kéo / click chọn 1 ngày hoặc khoảng ngày */}
          <div className="w-[280px] select-none p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-bold text-white">
                Tháng {viewMonth}, {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slate-500">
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
                    onMouseDown={(e) => handleDayMouseDown(e, cell.ymd!)}
                    onMouseEnter={() => handleDayMouseEnter(cell.ymd!)}
                    className={cn(
                      "h-8 w-full text-xs font-medium transition",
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

            {/* Footer xem trước & Áp dụng */}
            <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-3">
              <span className="text-[11px] text-slate-400">
                {visualStart === visualEnd
                  ? fmtDmy(visualStart)
                  : `${fmtDmy(visualStart)} → ${fmtDmy(visualEnd)}`}
              </span>
              <button
                type="button"
                onClick={handleApply}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500"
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

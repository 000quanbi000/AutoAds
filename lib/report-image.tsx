import { ImageResponse } from "next/og";

export interface ReportImageServiceRow {
  serviceName: string;
  msg: number;
  spend: number;
  purchases: number;
}

export interface ReportImageStaffBlock {
  staffName: string;
  rows: ReportImageServiceRow[];
  totalMsg: number;
  totalSpend: number;
  totalPurchases: number;
}

export interface ReportImagePayload {
  title: string;
  subtitle: string;
  branchLabel: string;
  timeSlot: "17h" | "24h";
  totalByService: ReportImageServiceRow[];
  grandTotal: { msg: number; spend: number; purchases: number };
  staffBlocks: ReportImageStaffBlock[];
}

const STAFF_HEADER_BG = [
  "#15803d", // emerald
  "#1d4ed8", // blue
  "#b45309", // amber
  "#7e22ce", // purple
  "#be123c", // rose
  "#0e7490", // cyan
  "#4338ca", // indigo
];

// Cache font buffers in memory across serverless invocations
let cachedFontRegular: ArrayBuffer | null = null;
let cachedFontBold: ArrayBuffer | null = null;

async function loadVietnameseFonts(): Promise<
  Array<{ name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" }>
> {
  try {
    if (!cachedFontRegular) {
      const res = await fetch(
        "https://cdn.jsdelivr.net/fontsource/fonts/be-vietnam-pro@latest/vietnamese-400-normal.woff"
      );
      if (res.ok) cachedFontRegular = await res.arrayBuffer();
    }
    if (!cachedFontBold) {
      const res = await fetch(
        "https://cdn.jsdelivr.net/fontsource/fonts/be-vietnam-pro@latest/vietnamese-700-normal.woff"
      );
      if (res.ok) cachedFontBold = await res.arrayBuffer();
    }
  } catch {
    // Fallback gracefully if font CDN is unreachable
  }

  const fonts: Array<{ name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" }> = [];
  if (cachedFontRegular) {
    fonts.push({
      name: "BeVietnamPro",
      data: cachedFontRegular,
      weight: 400,
      style: "normal",
    });
  }
  if (cachedFontBold) {
    fonts.push({
      name: "BeVietnamPro",
      data: cachedFontBold,
      weight: 700,
      style: "normal",
    });
  }
  return fonts;
}

function fmtVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN");
}

function fmtPct(purchases: number, msg: number): string {
  if (!msg || msg <= 0) return "0,00%";
  return ((purchases / msg) * 100).toFixed(2).replace(".", ",") + "%";
}

/**
 * Render báo cáo tổng hợp khung giờ (17h / 24h) thành file ảnh PNG sắc nét (1240px)
 * theo đúng bố cục bảng công ty để gửi trực tiếp qua Telegram sendPhoto.
 */
export async function renderHourlyReportPng(payload: ReportImagePayload): Promise<Buffer> {
  const fonts = await loadVietnameseFonts();

  // Tính chiều cao động vừa khít bảng tổng + lưới 2 cột nhân sự
  const mainTableHeight = 90 + (payload.totalByService.length + 2) * 34;
  const pairs: Array<[ReportImageStaffBlock, ReportImageStaffBlock | null]> = [];
  for (let i = 0; i < payload.staffBlocks.length; i += 2) {
    pairs.push([payload.staffBlocks[i], payload.staffBlocks[i + 1] || null]);
  }

  let staffGridHeight = payload.staffBlocks.length > 0 ? 44 : 0;
  for (const [left, right] of pairs) {
    const maxRows = Math.max(left.rows.length, right ? right.rows.length : 0);
    staffGridHeight += 80 + (maxRows + 2) * 32 + 22;
  }

  const width = 1240;
  const height = Math.max(420, 120 + mainTableHeight + staffGridHeight + 40);

  const img = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#ffffff",
          padding: "28px 32px",
          fontFamily: fonts.length > 0 ? "BeVietnamPro" : "sans-serif",
          color: "#0f172a",
        }}
      >
        {/* Header tiêu đề */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "3px solid #15803d",
            paddingBottom: "12px",
            marginBottom: "18px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: "#0f172a" }}>
              {payload.title}
            </div>
            <div style={{ display: "flex", fontSize: 13, color: "#475569", marginTop: 4 }}>
              {payload.subtitle}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              backgroundColor: payload.timeSlot === "17h" ? "#15803d" : "#1d4ed8",
              color: "#ffffff",
              padding: "6px 16px",
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 700,
            }}
          >
            KHUNG GIỜ {payload.timeSlot.toUpperCase()}
          </div>
        </div>

        {/* 1. BẢNG TỔNG KÊNH FACEBOOK */}
        <div
          style={{
            display: "flex",
            fontSize: 14,
            fontWeight: 700,
            color: "#15803d",
            marginBottom: 8,
          }}
        >
          1. BÁO CÁO CHI TIẾT KÊNH FACEBOOK ({payload.branchLabel.toUpperCase()})
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            border: "1px solid #94a3b8",
            borderRadius: 6,
            overflow: "hidden",
            marginBottom: 22,
          }}
        >
          {/* Header Row */}
          <div
            style={{
              display: "flex",
              backgroundColor: "#15803d",
              color: "#ffffff",
              fontSize: 13,
              fontWeight: 700,
              height: 36,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", width: "20%", padding: "0 12px" }}>{payload.branchLabel.toUpperCase()}</div>
            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px" }}>MSG</div>
            <div style={{ display: "flex", width: "18%", justifyContent: "flex-end", padding: "0 10px" }}>Chi phí (đ)</div>
            <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 10px" }}>CP/MSG</div>
            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px" }}>BĐTT</div>
            <div style={{ display: "flex", width: "15%", justifyContent: "flex-end", padding: "0 10px" }}>CP/BĐTT</div>
            <div style={{ display: "flex", width: "13%", justifyContent: "flex-end", padding: "0 12px" }}>% CĐ</div>
          </div>

          {/* Data Rows */}
          {payload.totalByService.map((row, i) => {
            const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
            const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
            return (
              <div
                key={row.serviceName}
                style={{
                  display: "flex",
                  backgroundColor: i % 2 === 0 ? "#ffffff" : "#f8fafc",
                  borderTop: "1px solid #cbd5e1",
                  fontSize: 13,
                  height: 34,
                  alignItems: "center",
                }}
              >
                <div style={{ display: "flex", width: "20%", padding: "0 12px", fontWeight: 700 }}>
                  {row.serviceName.toUpperCase()}
                </div>
                <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px" }}>
                  {row.msg.toLocaleString("vi-VN")}
                </div>
                <div style={{ display: "flex", width: "18%", justifyContent: "flex-end", padding: "0 10px", fontWeight: 700 }}>
                  {fmtVnd(row.spend)}
                </div>
                <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 10px", color: "#334155" }}>
                  {cpMsg > 0 ? fmtVnd(cpMsg) : "0"}
                </div>
                <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px", fontWeight: 700, color: "#15803d" }}>
                  {row.purchases.toLocaleString("vi-VN")}
                </div>
                <div style={{ display: "flex", width: "15%", justifyContent: "flex-end", padding: "0 10px", color: "#b45309" }}>
                  {cpBuy > 0 ? fmtVnd(cpBuy) : "0"}
                </div>
                <div style={{ display: "flex", width: "13%", justifyContent: "flex-end", padding: "0 12px", fontWeight: 700, color: "#dc2626" }}>
                  {fmtPct(row.purchases, row.msg)}
                </div>
              </div>
            );
          })}

          {/* Total Row */}
          <div
            style={{
              display: "flex",
              backgroundColor: "#fef2f2",
              borderTop: "2px solid #15803d",
              fontSize: 13,
              fontWeight: 700,
              color: "#dc2626",
              height: 36,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", width: "20%", padding: "0 12px" }}>TỔNG</div>
            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px" }}>
              {payload.grandTotal.msg.toLocaleString("vi-VN")}
            </div>
            <div style={{ display: "flex", width: "18%", justifyContent: "flex-end", padding: "0 10px" }}>
              {fmtVnd(payload.grandTotal.spend)}
            </div>
            <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 10px" }}>
              {payload.grandTotal.msg > 0
                ? fmtVnd(payload.grandTotal.spend / payload.grandTotal.msg)
                : "0"}
            </div>
            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 10px" }}>
              {payload.grandTotal.purchases.toLocaleString("vi-VN")}
            </div>
            <div style={{ display: "flex", width: "15%", justifyContent: "flex-end", padding: "0 10px" }}>
              {payload.grandTotal.purchases > 0
                ? fmtVnd(payload.grandTotal.spend / payload.grandTotal.purchases)
                : "0"}
            </div>
            <div style={{ display: "flex", width: "13%", justifyContent: "flex-end", padding: "0 12px" }}>
              {fmtPct(payload.grandTotal.purchases, payload.grandTotal.msg)}
            </div>
          </div>
        </div>

        {/* 2. BÁO CÁO CHI TIẾT TỪNG NHÂN VIÊN (LƯỚI 2 CỘT) */}
        {pairs.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                display: "flex",
                fontSize: 14,
                fontWeight: 700,
                color: "#1d4ed8",
                marginBottom: 10,
              }}
            >
              2. BÁO CÁO CHI TIẾT TỪNG NHÂN VIÊN ({payload.staffBlocks.length} NHÂN SỰ)
            </div>

            {pairs.map(([left, right], pairIdx) => (
              <div
                key={pairIdx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 20,
                  marginBottom: 18,
                }}
              >
                {[left, right].map((st, sideIdx) => {
                  if (!st) {
                    return <div key="empty" style={{ display: "flex", width: "49%" }} />;
                  }
                  const colorIdx = pairIdx * 2 + sideIdx;
                  const bg = STAFF_HEADER_BG[colorIdx % STAFF_HEADER_BG.length];
                  return (
                    <div
                      key={st.staffName}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        width: "49%",
                        border: "1px solid #94a3b8",
                        borderRadius: 6,
                        overflow: "hidden",
                      }}
                    >
                      {/* Tên nhân sự */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "center",
                          alignItems: "center",
                          backgroundColor: bg,
                          color: "#ffffff",
                          fontSize: 14,
                          fontWeight: 700,
                          height: 30,
                        }}
                      >
                        {st.staffName}
                      </div>

                      {/* Cột tiêu đề */}
                      <div
                        style={{
                          display: "flex",
                          backgroundColor: "#16a34a",
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: 700,
                          height: 30,
                          alignItems: "center",
                        }}
                      >
                        <div style={{ display: "flex", width: "20%", padding: "0 8px" }}>Dịch vụ</div>
                        <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px" }}>MSG</div>
                        <div style={{ display: "flex", width: "20%", justifyContent: "flex-end", padding: "0 6px" }}>Chi phí</div>
                        <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px" }}>BĐTT</div>
                        <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px" }}>CP/MSG</div>
                        <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px" }}>CP/BĐTT</div>
                        <div style={{ display: "flex", width: "12%", justifyContent: "flex-end", padding: "0 8px" }}>% CĐ</div>
                      </div>

                      {/* Các dòng dịch vụ */}
                      {st.rows.map((r, rIdx) => {
                        const cpMsg = r.msg > 0 ? r.spend / r.msg : 0;
                        const cpBuy = r.purchases > 0 ? r.spend / r.purchases : 0;
                        return (
                          <div
                            key={r.serviceName}
                            style={{
                              display: "flex",
                              backgroundColor: rIdx % 2 === 0 ? "#ffffff" : "#f8fafc",
                              borderTop: "1px solid #e2e8f0",
                              fontSize: 11,
                              height: 30,
                              alignItems: "center",
                            }}
                          >
                            <div style={{ display: "flex", width: "20%", padding: "0 8px", fontWeight: 700 }}>
                              {r.serviceName.toUpperCase()}
                            </div>
                            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px" }}>
                              {r.msg}
                            </div>
                            <div style={{ display: "flex", width: "20%", justifyContent: "flex-end", padding: "0 6px", fontWeight: 700 }}>
                              {fmtVnd(r.spend)}
                            </div>
                            <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px", fontWeight: 700, color: "#15803d" }}>
                              {r.purchases}
                            </div>
                            <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px", color: "#334155" }}>
                              {cpMsg > 0 ? fmtVnd(cpMsg) : "0"}
                            </div>
                            <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px", color: "#b45309" }}>
                              {cpBuy > 0 ? fmtVnd(cpBuy) : "0"}
                            </div>
                            <div style={{ display: "flex", width: "12%", justifyContent: "flex-end", padding: "0 8px", fontWeight: 700 }}>
                              {fmtPct(r.purchases, r.msg)}
                            </div>
                          </div>
                        );
                      })}

                      {/* Dòng TỔNG nhân sự */}
                      <div
                        style={{
                          display: "flex",
                          backgroundColor: "#fef2f2",
                          borderTop: "2px solid #94a3b8",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#dc2626",
                          height: 32,
                          alignItems: "center",
                        }}
                      >
                        <div style={{ display: "flex", width: "20%", padding: "0 8px" }}>TỔNG</div>
                        <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px" }}>
                          {st.totalMsg}
                        </div>
                        <div style={{ display: "flex", width: "20%", justifyContent: "flex-end", padding: "0 6px" }}>
                          {fmtVnd(st.totalSpend)}
                        </div>
                        <div style={{ display: "flex", width: "10%", justifyContent: "flex-end", padding: "0 6px" }}>
                          {st.totalPurchases}
                        </div>
                        <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px" }}>
                          {st.totalMsg > 0 ? fmtVnd(st.totalSpend / st.totalMsg) : "0"}
                        </div>
                        <div style={{ display: "flex", width: "14%", justifyContent: "flex-end", padding: "0 6px" }}>
                          {st.totalPurchases > 0 ? fmtVnd(st.totalSpend / st.totalPurchases) : "0"}
                        </div>
                        <div style={{ display: "flex", width: "12%", justifyContent: "flex-end", padding: "0 8px" }}>
                          {fmtPct(st.totalPurchases, st.totalMsg)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    ),
    {
      width,
      height,
      fonts,
    }
  );

  const arrayBuffer = await img.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

# 🖥️ AutoAds Facebook — Mô tả Ứng dụng & Hướng dẫn Kỹ thuật

> **Phiên bản tài liệu:** Tháng 6 / 2026  
> **Trạng thái:** Hoàn thiện 100% UI/UX & Simulator Engine — Đã kiểm thử và chạy mượt mà local.

---

## 1. Tổng quan

**AutoAds Facebook** là hệ thống quản lý, giám sát và tối ưu hóa quảng cáo tự động chuyên nghiệp dành riêng cho chiến dịch Facebook Ads. Ứng dụng giải quyết bài toán vận hành quảng cáo thủ công dễ sai sót (nhân sự tắt nhầm camp, tăng ngân sách sai thời điểm, quên giới hạn chi tiêu) bằng cách tự động hóa qua quy tắc thông minh (If/Then) và lập lịch chạy.

**Các tính năng cốt lõi:**
- **Bật quảng cáo theo khung giờ**: Chạy tự động theo lịch trình.
- **Tắt quảng cáo theo quy tắc**: Dừng chiến dịch lập tức khi CPA tăng cao hoặc ROAS giảm mạnh.
- **Tăng ngân sách từng bước nhỏ**: Scale tự động 10%-15%-20% ngân sách khi chiến dịch đạt KPI hiệu quả tốt.
- **Giới hạn chi tiêu tối đa**: Dừng khi chi tiêu chạm ngưỡng % ngân sách ngày để tránh cắn thốc tiền.
- **Cảnh báo bất thường**: Thông báo qua Email/Giao diện cảnh báo đỏ khi chi tiêu vượt ngưỡng.
- **Động cơ Giả lập (Simulator Engine)**: Mô phỏng quá trình cắn tiền của camp và chạy tự động quét quy tắc bằng nút bấm tại Dashboard mà không cần API Facebook thật khi chạy demo.

---

## 2. Tech Stack

| Layer | Công nghệ |
|---|---|
| **Framework** | Next.js 16 (App Router, Turbopack) |
| **Ngôn ngữ** | TypeScript |
| **Database** | NeonDB (Serverless PostgreSQL) |
| **ORM** | Prisma |
| **Auth** | NextAuth.js v5 (Google OAuth + Credentials Provider) |
| **Styling** | Tailwind CSS (Dark Mode mặc định) |
| **Charts** | Recharts (Biểu đồ tương tác thời gian thực) |
| **Icons** | Lucide React |

---

## 3. Kiến trúc Database (Schema Models)

Cấu trúc DB trong [schema.prisma](file:///d:/web%20app/marketing-app/prisma/schema.prisma) gồm 7 thực thể chính phục vụ AutoAds:

1. **`AdAccount`**: Các tài khoản quảng cáo (Ví dụ: BM 01 - Chính, BM 02 - Dự phòng).
2. **`Campaign`**: Các chiến dịch quảng cáo gắn với tài khoản quảng cáo. Lưu trữ số liệu chi tiêu hôm nay (`spend`), lượt hiển thị, click, số đơn (`conversions`), doanh thu (`revenue`), CPA và ROAS.
3. **`AutomationRule`**: Các quy tắc tối ưu hóa dạng logic: `If [triggerMetric] [operator] [value] Then [action] [actionValue]`.
4. **`CampaignRule`**: Bảng trung gian liên kết N-N gán Quy tắc tự động cho Chiến dịch quảng cáo.
5. **`SystemSchedule`**: Các tác vụ lập lịch cố định hàng ngày (ví dụ: Bật chiến dịch lúc 07:00, Giới hạn chi tiêu lúc 18:00).
6. **`SystemAlert`**: Cảnh báo hệ thống phân loại màu (`DANGER` đỏ, `WARNING` vàng, `SUCCESS` xanh lá, `INFO` xanh dương).
7. **`SystemLog`**: Nhật ký hoạt động chi tiết lưu lịch sử hệ thống tự động tăng ngân sách, bật/tắt quảng cáo theo quy tắc.

---

## 4. Cơ chế Giả lập & Rule Simulator Engine

Hệ thống cung cấp cơ chế mô phỏng chạy chiến dịch thời gian thực:
- **Đầu vào**: API `/api/simulator/tick` (kích hoạt bằng nút **"Làm mới dữ liệu"** tại Dashboard).
- **Quy trình hoạt động**:
  1. Tăng ngẫu nhiên chỉ số `spend` (5%-15%), lượt hiển thị, clicks và số đơn của các chiến dịch đang chạy (`ACTIVE`).
  2. Tự động tính toán lại doanh thu tương ứng theo tỷ lệ chuyển đổi giả lập.
  3. Tính lại `CPA = spend / conversions` và `ROAS = revenue / spend`.
  4. Quét toàn bộ quy tắc gán trên chiến dịch:
     - Nếu CPA chiến dịch vượt ngưỡng quy tắc đặt (ví dụ: > 50,000 đ) -> Chuyển trạng thái chiến dịch sang `PAUSED`, tạo cảnh báo `DANGER` và ghi nhận lịch sử vào `SystemLog`.
     - Nếu ROAS chiến dịch vượt ngưỡng (ví dụ: > 2.5) -> Tăng ngân sách chiến dịch thêm `actionValue` (ví dụ +15%) và ghi log thành công.

---

## 5. Danh sách các Trang chức năng (Menu Sidebar)

1. **Tổng quan (Dashboard - `/dashboard`)**:
   - Widget KPI: Chi tiêu hôm nay, Doanh thu, ROAS trung bình, CPA trung bình, Biểu đồ tròn tiến độ active camp.
   - Bảng chiến dịch đang chạy hiển thị tiến độ cắn tiền so với ngân sách ngày.
   - Panel bên phải: Danh sách bật/tắt lịch trình hệ thống và danh sách 5 cảnh báo thời gian thực mới nhất.
   - Biểu đồ biến động Spend & ROAS theo 24 giờ.
   - Nhật ký hoạt động thời gian thực ở chân trang.
2. **Chiến dịch (Campaigns - `/campaigns`)**:
   - Quản lý danh sách chiến dịch, hỗ trợ lọc theo BM, trạng thái.
   - Bật/tắt nhanh chiến dịch bằng Toggle và gán/hủy quy tắc cho chiến dịch.
3. **Quy tắc tự động (Automation Rules - `/rules`)**:
   - Quản lý và tạo mới các quy tắc tối ưu hóa bằng Form cấu hình trực quan (Metric, toán tử so sánh, hành động kích hoạt).
4. **Lịch trình (Schedules - `/schedules`)**:
   - Quản lý khung giờ chạy tác vụ tự động hàng ngày, hỗ trợ switch Bật/Tắt lịch trình và Form tạo lịch trình mới.
5. **Ngân sách (Budgets - `/budgets`)**:
   - Theo dõi số dư ví tài khoản BM và số tiền đã chi tiêu trên tổng ngân sách ngày.
   - Biểu đồ Donut thể hiện tỷ lệ phân bổ ngân sách.
   - Hỗ trợ sửa nhanh (inline update) ngân sách ngày của chiến dịch.
6. **Báo cáo (Reports - `/reports`)**:
   - Tổng hợp số liệu KPI và xếp hạng chiến dịch theo ROAS/CPA.
   - Bảng chi tiết đầy đủ tham số báo cáo. Hỗ trợ layout riêng để in/xuất PDF chuẩn đẹp.
7. **Cảnh báo (Alerts - `/alerts`)**:
   - Quản lý chi tiết lịch sử cảnh báo phân loại mức độ, cho phép lọc nhanh và xóa (dismiss) cảnh báo.
8. **Nhật ký hệ thống (Logs - `/logs`)**:
   - Xem toàn bộ lịch sử tự động hóa của hệ thống.
9. **Cài đặt (Settings - `/settings`)**:
   - Thống kê số lượng bản ghi của toàn bộ hệ thống và nút **"Khởi tạo dữ liệu mẫu"** để reset database về mockup gốc.

---

## 6. Cơ chế Xác thực (Auth)

Hệ thống hỗ trợ song song hai hình thức đăng nhập:
1. **Google OAuth**: Xác thực qua Google API.
2. **Đăng nhập nhanh (Credentials Provider - Developer Bypass)**:
   - Dành riêng cho môi trường development/demo local.
   - Tài khoản đăng nhập demo: **`admin@autoads.com` / `admin`**
   - Tài khoản này tự động được cấp quyền `ADMIN` cao nhất để có thể truy cập đầy đủ các cài đặt hệ thống.

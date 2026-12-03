# 📖 HƯỚNG DẪN SỬ DỤNG — AutoAds Facebook

> **Link truy cập hệ thống:** https://auto-ads-xlfd.vercel.app/  
> **Cập nhật:** Tháng 12 / 2026  
> **Chế độ hiện tại:** **Chỉ đọc an toàn (Read-Only Monitoring & Reporting)** — Hệ thống chỉ đọc dữ liệu, tổng hợp báo cáo và gửi cảnh báo, **không** tự ý bật/tắt chiến dịch hay thay đổi ngân sách trên Facebook.

---

## PHẦN A: DÀNH CHO NHÂN SỰ CHẠY ADS (USER)

Mỗi nhân sự khi đăng nhập chỉ nhìn thấy và quản lý **các tài khoản quảng cáo (BM), chiến dịch, báo cáo và cảnh báo của chính mình**, hoàn toàn tách biệt với nhân sự khác.

### Bước 1: Đăng nhập
1. Mở https://auto-ads-xlfd.vercel.app/login
2. Nhập **Email** và **Mật khẩu** do Quản trị viên (Admin) cấp → bấm **Đăng nhập**.

### Bước 2: Chấp nhận lời mời Tester Facebook *(chỉ làm 1 lần đầu tiên)*
1. Báo nick Facebook dùng để cầm tài khoản quảng cáo cho Admin thêm vào ứng dụng Meta.
2. Sau khi Admin thêm xong, mở link sau bằng đúng trình duyệt đang đăng nhập nick Facebook đó:
   👉 https://developers.facebook.com/settings/developer/requests/
3. Bấm **Chấp nhận (Accept)** lời mời cho ứng dụng **AutoAds**.

### Bước 3: Kết nối tài khoản quảng cáo Facebook (1-Click)
1. Trong menu bên trái, vào mục **Cài đặt** (`/settings`).
2. Bấm nút xanh **"Kết nối 1-Click (Facebook OAuth)"** → bấm **Tiếp tục** trên cửa sổ Facebook.
3. Hệ thống sẽ tự động quét toàn bộ tài khoản quảng cáo (`act_xxx`, kể cả trên 50–100 TK trong mọi BM) và lưu Token mã hóa `AES-256-GCM` (sống **60 ngày**).
4. Sau khi quay về trang Cài đặt, bấm **"Đồng bộ nhanh tất cả BM"** để kéo số liệu chiến dịch về.
   *(Lưu ý: Sau 60 ngày khi Token hết hạn, chỉ cần bấm lại nút "Kết nối 1-Click" 1 lần là gia hạn ngay).*

### Bước 4: Xem Báo cáo theo dịch vụ & Xuất Excel/PDF
1. Vào mục **Báo cáo** (`/reports`).
2. **Chọn khung thời gian** muốn xem (`Hôm nay`, `Hôm qua`, `7 ngày qua`, `30 ngày qua`, `Tháng này`, hoặc `Tùy chỉnh ngày...` chọn *Từ ngày → Đến ngày*) → bấm nút xanh **"Đồng bộ FB"** và đợi thanh tiến độ chạy xong (100% khớp Trình quản lý quảng cáo).
3. **Lọc theo từ khóa dịch vụ:**
   - Gõ tên dịch vụ vào ô tìm kiếm (không cần gõ dấu tiếng Việt, ví dụ: `nang mui`, `cat mi`, `hut mo`).
   - Có thể lọc nhiều từ khóa cùng lúc bằng dấu phẩy `,` (ví dụ: `nang mui, sua mui`).
   - Kết hợp chọn riêng từng tài khoản BM hoặc tick *"Chỉ hiện chiến dịch có phát sinh chi tiêu"*.
4. Hệ thống tự động cộng tổng 3 chỉ số chính kèm chi phí đơn vị:
   - **Tổng chi tiêu**
   - **Lượt bắt đầu trò chuyện qua tin nhắn** (+ *Chi phí / Tin nhắn*)
   - **Lượt mua** (+ *Chi phí / Lượt mua*)
5. Bấm **"Xuất Excel (CSV)"** (chuẩn font tiếng Việt UTF-8) hoặc **"Xuất PDF / In"** để gửi báo cáo.

### Bước 5: Đăng ký Gmail nhận cảnh báo CPA cao tự động mỗi 30 phút
1. Vào mục **Cài đặt** (`/settings`) → kéo xuống phần **Giám sát CPA cao & Chi tiêu chưa có lượt mua**.
2. Nhập **Tên gợi nhớ** + **Gmail của bạn** → bấm **`+ Thêm Email`**.
3. Cứ mỗi **30 phút** (24/7), hệ thống tự động quét các chiến dịch **đang hoạt động** thuộc BM của bạn. Nếu phát hiện:
   - **CPA > 700.000 đ / lượt mua**, HOẶC
   - **Chi tiêu > 800.000 đ** mà **0 lượt mua**
   
   → Hệ thống tự động gửi bảng cảnh báo chi tiết về Gmail của bạn (chỉ chứa chiến dịch của riêng bạn, có cooldown 2 giờ/chiến dịch để tránh gửi trùng liên tục).

---

## PHẦN B: DÀNH CHO QUẢN TRỊ VIÊN (ADMIN)

### 1. Cấp & quản lý tài khoản nhân sự (`/users`)
- Vào **Người dùng** (`/users`) → bấm **"Cấp tài khoản nhân sự"**, điền Họ tên, Email, Mật khẩu (≥ 6 ký tự) và chọn vai trò:
  - **`USER` (Nhân sự Ads):** Chỉ thấy dữ liệu & nhận cảnh báo cho các BM mình tự kết nối.
  - **`ADMIN` (Quản trị viên):** Xem tổng hợp toàn công ty, lọc báo cáo theo từng nhân sự, cấp/khóa tài khoản và nhận email cảnh báo tổng hợp toàn công ty.
  - **`VIEWER` (Chỉ xem):** Chỉ được xem số liệu, không chỉnh sửa.
- Khi nhân sự nghỉ việc: bấm nút **Khóa** ngay trên dòng tài khoản đó (hoặc bấm **Đổi MK** khi nhân sự quên mật khẩu).

### 2. Thêm nick Facebook nhân sự mới vào Meta App
1. Mở: https://developers.facebook.com/apps/3028538597504463/roles/roles/
2. Bấm **Thêm người (Add People)** → chọn vai trò **Người thử nghiệm (Tester)** → nhập Facebook nhân sự → bấm **Thêm**.
3. Gửi link https://developers.facebook.com/settings/developer/requests/ để nhân sự bấm **Chấp nhận**.

### 3. Đối chiếu Báo cáo toàn công ty (`/reports`)
- Trên trang **Báo cáo**, tài khoản `ADMIN` có thêm ô chọn **"Tất cả nhân sự"** để xem tổng hợp cả công ty hoặc lọc riêng từng bạn chạy Ads kết hợp từ khóa dịch vụ.

### 4. Danh sách Biến môi trường đang dùng trên Vercel
Quản lý tại: https://vercel.com/000quanbi000s-projects/auto-ads-xlfd/settings/environment-variables

| Biến môi trường | Tác dụng |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối Neon Serverless PostgreSQL |
| `AUTH_SECRET` | Khóa bí mật phiên đăng nhập & mã hóa AES-256-GCM cho Facebook Token |
| `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` | Cấu hình Meta App (`3028538597504463`) cho nút Kết nối 1-Click OAuth |
| `FACEBOOK_MODE` | `live` — kết nối trực tiếp Facebook Marketing API v20.0 |
| `GMAIL_APP_PASSWORD` / `GMAIL_USER` | Gửi email cảnh báo trực tiếp qua Gmail SMTP tới mọi email nhân sự |
| `RESEND_API_KEY` | Kênh gửi email dự phòng (Resend) |
| `CRON_SECRET` | Mã bảo vệ API `/api/cron/cpa-monitor` (phải khớp với GitHub Actions Secret) |
| `ALERT_HIGH_CPA_VND` | Ngưỡng cảnh báo CPA cao (mặc định `700000`) |
| `ALERT_NO_PURCHASE_SPEND_VND` | Ngưỡng cảnh báo chi tiêu cao chưa có đơn (mặc định `800000`) |
| `ENABLE_ADS_MUTATIONS` | Chưa bật (`false`) — giữ hệ thống ở chế độ Chỉ đọc an toàn |

> **Lưu ý:** Mỗi khi thêm hoặc sửa biến môi trường trên Vercel, cần qua tab **Deployments** bấm **Redeploy** 1 lần để áp dụng.

---

## 🔧 Khắc phục sự cố thường gặp

1. **Bấm Kết nối Facebook báo lỗi không đăng nhập được:**
   - Kiểm tra nhân sự đã được thêm vào mục **Tester** trên Meta App và đã bấm **Chấp nhận** tại `developers.facebook.com/settings/developer/requests/` chưa.
2. **Bấm Đồng bộ FB báo lỗi Token hết hạn (sau ~60 ngày):**
   - Vào **Cài đặt (`/settings`)** bấm lại **"Kết nối 1-Click (Facebook OAuth)"** 1 lần để cấp mới Token 60 ngày.
3. **Chưa thấy Gmail cảnh báo gửi sang email nhân sự khác:**
   - Kiểm tra đã thêm `GMAIL_APP_PASSWORD` (Mật khẩu ứng dụng 16 ký tự từ https://myaccount.google.com/apppasswords) vào Vercel và đã bấm **Redeploy** chưa.

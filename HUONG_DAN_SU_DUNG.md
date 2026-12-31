# 📘 HƯỚNG DẪN SỬ DỤNG & KẾT NỐI TOÀN BỘ HỆ THỐNG — AUTOADS FACEBOOK

> **Địa chỉ sử dụng (Production):** https://auto-ads-xlfd.vercel.app/  
> **Cập nhật lần cuối:** 31/12/2026  
> **Chế độ an toàn:** Hệ thống đang chạy chế độ **Chỉ đọc an toàn (Read-Only)** — không tự động bật/tắt hay sửa ngân sách chiến dịch đang chạy thật. Mọi chiến dịch tạo/nhân bản từ `/launcher` đều luôn ở trạng thái **`PAUSED` (Tạm dừng)**.

---

## MỤC LỤC
1. [Đăng nhập, Phân quyền & Bảo mật 2 lớp (2FA)](#1-đăng-nhập-phân-quyền--bảo-mật-2-lớp-2fa)
2. [Kết nối Tài khoản Quảng cáo Facebook (Meta API)](#2-kết-nối-tài-khoản-quảng-cáo-facebook-meta-api)
3. [Kết nối Telegram Bot (Nhận cảnh báo & Ảnh báo cáo 17h/24h)](#3-kết-nối-telegram-bot-nhận-cảnh-báo--ảnh-báo-cáo-17h24h)
4. [Kết nối Google Sheet & Cấu hình Hồ sơ Nhân sự (Báo cáo 17h / 24h)](#4-kết-nối-google-sheet--cấu-hình-hồ-sơ-nhân-sự-báo-cáo-17h--24h)
5. [Kết nối Pancake (pages.fm) & Đối soát Doanh thu thực / Khách đến viện (ROAS thực)](#5-kết-nối-pancake-pagesfm--đối-soát-doanh-thu-thực--khách-đến-viện-roas-thực)
6. [Cấu hình Hệ thống Động (Tỷ giá · Ngưỡng CPA · Tự dọn DB)](#6-cấu-hình-hệ-thống-động-tỷ-giá--ngưỡng-cpa--tự-dọn-db)
7. [Hướng dẫn sử dụng các trang vận hành hàng ngày](#7-hướng-dẫn-sử-dụng-các-trang-vận-hành-hàng-ngày)
8. [Lịch chạy tự động (Cron Jobs)](#8-lịch-chạy-tự-động-cron-jobs)
9. [Xử lý sự cố thường gặp (Troubleshooting)](#9-xử-lý-sự-cố-thường-gặp-troubleshooting)
10. [Hạ tầng Bảo vệ & Giám sát Production (Upstash Redis & Sentry)](#10-hạ-tầng-bảo-vệ--giám-sát-production-upstash-redis--sentry)

---

## 1. Đăng nhập, Phân quyền & Bảo mật 2 lớp (2FA)

### 1.1. Phân quyền tài khoản
Quản trị viên (`ADMIN`) tạo tài khoản cho nhân sự tại mục **Nhân sự (`/users`)** với 3 vai trò:
- **ADMIN (Quản trị viên):** Xem dữ liệu toàn công ty (HN + TP.HCM), quản lý nhân sự, cấu hình hệ thống động, xem Nhật ký kiểm toán (`/audit`).
- **USER (Nhân sự chạy Ads):** Chỉ xem & thao tác trên các TKQC, chiến dịch và báo cáo của chính mình.
- **VIEWER (Chỉ xem):** Chỉ xem báo cáo, không được bấm đồng bộ hay sửa cấu hình.

### 1.2. Quy tắc bảo mật đăng nhập
- Nhập sai mật khẩu **5 lần liên tiếp** → tài khoản tự động **tạm khóa 15 phút** để chống dò mật khẩu.
- **Khuyến nghị bật 2FA (Google Authenticator):**
  1. Vào **Cài đặt (`/settings`)** → mục **Xác thực 2 lớp (Google Authenticator 2FA)**.
  2. Bấm **Bật 2FA** → mở ứng dụng *Google Authenticator* trên điện thoại quét mã QR.
  3. Nhập mã 6 số hiện trên điện thoại → bấm **Xác nhận kích hoạt**. Từ lần sau khi đăng nhập sẽ có bước nhập mã 6 số.

---

## 2. Kết nối Tài khoản Quảng cáo Facebook (Meta API)

Vào **Cài đặt (`/settings`)** → mục **Kết nối tài khoản quảng cáo Facebook**:

### Cách 1: Kết nối 1-Click (Facebook OAuth) *(Khuyên dùng)*
1. Bấm nút xanh **Kết nối 1-Click (Facebook OAuth)**.
2. Đăng nhập tài khoản Facebook quản trị BM/TKQC và cấp quyền đọc quảng cáo.
3. Hệ thống tự động đổi sang **Long-lived Token (~60 ngày)**, mã hóa chuẩn **AES-256-GCM** và quét toàn bộ các TKQC bạn có quyền truy cập (kể cả > 50–100 TK).
4. Trên góc phải thẻ kết nối sẽ hiện huy hiệu đếm ngược **`🔑 Token còn XX ngày`**. Khi còn **≤ 7 ngày**, hệ thống tự động nhắn nhắc qua **Telegram Bot** để bạn bấm kết nối lại, không bao giờ bị gián đoạn báo cáo.

### Cách 2: Dán Access Token thủ công / System User Token
1. Lấy Access Token (hoặc System User Token không hết hạn từ Meta Business Settings).
2. Dán vào ô **Facebook Access Token** → bấm **Quét danh sách TKQC** → tick chọn các TKQC muốn thêm → bấm **Lưu & Đồng bộ**.

---

## 3. Kết nối Telegram Bot (Nhận cảnh báo & Ảnh báo cáo 17h/24h)

*(Toàn bộ cảnh báo Gmail đã được tắt — mọi cảnh báo & báo cáo đều gửi tập trung về Telegram).*

### Bước 1: Tạo Bot & lấy `Bot Token`
1. Mở Telegram, tìm **`@BotFather`** → nhắn `/newbot`.
2. Đặt tên hiển thị và username kết thúc bằng `bot` (VD: `AutoAdsReportBot`).
3. `@BotFather` trả về 1 chuỗi **HTTP API Token** (dạng `123456789:AAH...`) → copy lại.

### Bước 2: Lấy `Chat ID` (Cá nhân hoặc Nhóm công ty)
- **Nhận riêng cá nhân:** Nhắn `/start` cho Bot vừa tạo, sau đó tìm **`@userinfobot`** để lấy dãy số `Id` của bạn.
- **Nhận vào Nhóm (Group):** Thêm Bot vào nhóm Telegram của team, cấp quyền nhắn tin, rồi lấy `Chat ID` của nhóm (thường bắt đầu bằng dấu trừ, VD `-1001234567890`).

### Bước 3: Lưu & Test trên App
1. Vào **Cài đặt (`/settings`)** → mục **Kết nối Telegram Bot**.
2. Dán `Bot Token` và `Chat ID` → tick chọn 3 loại thông báo muốn nhận:
   - **Cảnh báo CPA cao / 0 BĐTT** (quét tự động mỗi 30 phút).
   - **Ảnh báo cáo tổng hợp 17h & 24h** (tự động gửi **2 ảnh PNG riêng: Cơ sở Hà Nội & Cơ sở TP.HCM** lúc `17:00` và `00:05`).
   - **Cảnh báo Sức khỏe TKQC, Mỏi bài & Hạn Token** (quét lúc `09:00` & `15:00`).
3. Bấm **Lưu cấu hình** → bấm **Gửi tin nhắn test ngay**. Nếu Telegram báo `✅ [AutoAds] Kết nối Telegram Bot thành công!` là xong.

---

## 4. Kết nối Google Sheet & Cấu hình Hồ sơ Nhân sự (Báo cáo 17h / 24h)

Vào **Báo cáo (`/reports`)** → chọn tab **Báo cáo khung giờ (17h / 24h) & Google Sheet**.

### Bước 1: Cài đặt Google Apps Script (Chỉ làm 1 lần cho cả file Sheet)
1. Mở file Google Sheet báo cáo của công ty → trên menu chọn **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Trên App AutoAds, bấm nút **Cấu hình Hồ sơ** → bấm **Xem mã Google Apps Script** → copy toàn bộ đoạn code dán vào Apps Script và lưu lại.
3. Trong Apps Script, bấm **Triển khai (Deploy) → Triển khai mới (New deployment)**:
   - Loại: **Ứng dụng web (Web app)**.
   - Thực thi với tư cách: **Tôi (Me)**.
   - Ai có quyền truy cập: **Bất kỳ ai (Anyone)**.
4. Copy đường link `https://script.google.com/macros/s/.../exec` vừa tạo.

### Bước 2: Tạo Hồ sơ cho từng Nhân sự
Trong mục **Cấu hình Hồ sơ**:
1. Bấm **Thêm hồ sơ nhân sự mới** (hoặc chọn hồ sơ có sẵn để sửa).
2. Điền các trường:
   - **Tên hồ sơ / Nhân sự:** VD `Quân`, `Tuấn Anh`, `Đức`, `Nam`, `Khôi`, `Tuan1`.
   - **Từ khóa tên NV trong tên chiến dịch:** VD `Quan, Quân` (để lọc đúng camp của nhân sự đó).
   - **Lọc Cơ sở:** Chọn `Hà Nội (HN)`, `TP.HCM (TC2)` hoặc `Tất cả cơ sở`.
   - **4–5 số cuối ID Bài quảng cáo (Ad ID) của nhân sự:** Dán danh sách đuôi ID bài QC của nhân sự (VD Quân: `0397, 0229`; Đức: `0501, 0722, 0728, ...`) để tự động chia doanh thu thực qua Meta API.
   - **Link Web App Apps Script:** Dán link `https://script.google.com/.../exec` ở Bước 1.
   - **Tên Tab Google Sheet:** Gõ đúng tên sheet của nhân sự đó (VD `QuânHN`, `TuấnAnhHN`).
   - **Bảng Dịch vụ & Từ khóa:** Khai báo các dịch vụ (`Ngực`, `Mũi`, `Mí`, `Căng da`, `Hút mỡ`...) và từ khóa nhận diện (có thể bấm **Gợi ý từ khóa tự động**).
3. Bấm **Lưu hồ sơ**.

### Bước 3: Xem báo cáo & Chốt số hàng ngày
- Chọn nhân sự cần chốt (hoặc `★ TẤT CẢ hồ sơ đang bật`), chọn khung giờ **`17h`** hoặc **`24h`**.
- Chọn **1 ngày** hoặc **kéo chọn khoảng ngày** ở ô lịch (cạnh bộ lọc cơ sở) → bấm **Xác nhận tạo báo cáo** (hoặc **Chốt & Đẩy Google Sheet**).
- Các nút tiện ích trên bảng tổng hợp:
  - **Gửi ảnh về Telegram:** Gửi ngay ảnh PNG bảng tổng hợp về nhóm Telegram.
  - **Xuất Excel:** Tải file `.csv` mở thẳng bằng Excel (có đủ MSG, Chi phí, BĐTT, Khách đến, Doanh thu thực, ROAS thực).
  - **In / PDF:** In hoặc lưu PDF đẹp chuẩn trang ngang.

---

## 5. Kết nối Pancake (`pages.fm`) & Đối soát Doanh thu thực / Khách đến viện (ROAS thực)

Hệ thống cho phép tính **Chi phí / Khách đến** và **ROAS thực (`Doanh thu thực / Chi phí Ads`)** thay cho doanh thu ước lượng, với **3 cách nhập/đồng bộ linh hoạt**:

### Bước 1: Kết nối Fanpage Pancake (Để truy ngược từ SĐT khách → Bài QC → Chiến dịch → Nhân sự)
1. Đăng nhập **Pancake (`pages.fm`)** → chọn Fanpage cần nối → vào **Cài đặt → Công cụ → Public API**.
2. Copy **`Page ID`** và **`Page Access Token`**.
3. Vào **AutoAds → Cài đặt (`/settings`) → mục Kết nối Pancake (pages.fm)**:
   - Điền Tên Fanpage (VD: `TMV Hà Nội`), `Page ID`, `Page Access Token` → bấm **Test & Lưu** (có thể thêm nhiều Fanpage HN + TP.HCM).
   - Bấm **Đồng bộ Pancake (7 ngày)**: App tự kéo toàn bộ hội thoại có **SĐT khách + `ad_id`**, gọi Meta API lấy **Chiến dịch**, tự gán **Nhân sự** (từ 4–5 số cuối ID bài QC) & **Dịch vụ** rồi lưu vào kho đối soát.

### Bước 2: Đối soát Doanh thu thực & Khách đến viện (chọn 1 trong 3 cách)

#### Cách A — Truy ngược theo SĐT khách (Từ Tổng đài / Sale chốt đơn) *(Chính xác nhất — chia thẳng vào từng Chiến dịch + Nhân sự)*
- Tại **Cài đặt (`/settings`) → thẻ Pancake**, chọn ngày và dán danh sách mỗi dòng 1 khách:
  ```text
  0912345678, 35000000
  0987654321, Mũi, 42000000
  ```
- Bấm **Truy ngược Pancake & Chia Doanh thu** → App tự khớp SĐT với dữ liệu Pancake → tự cộng Doanh thu thực & Khách đến vào **cả từng Chiến dịch (`Campaign`) lẫn Báo cáo từng Nhân sự (`HourlyServiceReport`)**.
- *(Kết nối tự động từ Tổng đài/CRM sau này)*: Bắn `POST /api/pancake/reconcile` với header `Authorization: Bearer <CRON_SECRET>` và body:
  ```json
  {
    "mode": "add",
    "rows": [
      { "phone": "0912345678", "reportDate": "2026-12-31", "actualVisits": 1, "actualRevenue": 35000000 }
    ]
  }
  ```

#### Cách B — Chia nhanh theo 4–5 số cuối ID Bài quảng cáo (Ad ID)
- Tại **`/reports?tab=hourly`** → bấm nút cam **Nhập Khách đến / Doanh thu** → chuyển sang tab **Chia tự động theo ID Ads (4 số cuối / Ad ID)**.
- Dán mỗi dòng 1 đơn theo dạng `4 số cuối ID bài QC, Khách đến, Doanh thu` (VD: `0397, 2, 35000000`) → bấm **Truy tìm ID Ads & Chia doanh thu**.
- App tự gọi Meta Batch API truy ra đúng bài quảng cáo & chiến dịch → tự nhận diện **Nhân sự + Dịch vụ** và cộng vào báo cáo.

#### Cách C — Nhập tay trực tiếp từng dòng
- Tại **`/reports?tab=hourly`** → bấm nút cam **Nhập Khách đến / Doanh thu** → ở tab **Điền từng dòng**, gõ trực tiếp số **Khách đến** và **Doanh thu thực (đ)** → bấm **Lưu đối soát & Tính ROAS thực**.
- *(Dữ liệu Khách đến & Doanh thu thực được bảo toàn 100%, không bị mất khi quét lại Facebook Ads).*

---

## 6. Cấu hình Hệ thống Động (Tỷ giá · Ngưỡng CPA · Tự dọn DB)

Chỉ tài khoản **`ADMIN`** nhìn thấy mục **Cấu hình Hệ thống Động** trên **Cài đặt (`/settings`)**:
- **Tỷ giá USD → VNĐ:** Mặc định `25.500`. Tự động quy đổi toàn bộ TKQC chạy tiền USD về VNĐ trên Dashboard, CPA Monitor và Soi bài QC.
- **Ngưỡng CPA cao (VNĐ / BĐTT):** Mặc định `700.000 đ`. Vượt mức này Cron 30p sẽ báo Telegram.
- **Ngưỡng Chi tiêu cao 0 BĐTT (VNĐ):** Mặc định `800.000 đ`. Tiêu quá mức này mà chưa có BĐTT sẽ báo Telegram.
- **Frequency cảnh báo mỏi bài:** Sắp mỏi (`2.2`) / Mỏi nặng (`3.5`).
- **Tự dọn DB cũ (Ngày lưu trữ):** Tự xóa `CampaignSnapshot` (> 90 ngày) & `SystemLog` / `SystemAlert` (> 60 ngày) để giữ Database luôn nhanh.
- **Bộ từ khóa Dịch vụ nhanh:** Danh sách dịch vụ chính của công ty (cách nhau bằng dấu phẩy).

Bấm **Lưu cấu hình** là áp dụng ngay lập tức trên toàn hệ thống, không cần sửa code hay deploy lại.

---

## 7. Hướng dẫn sử dụng các trang vận hành hàng ngày

| Trang | Đường dẫn | Công dụng chính |
| :--- | :--- | :--- |
| **Tổng quan** | `/dashboard` | Xem tổng Chi tiêu (quy đổi VNĐ), BĐTT, ROAS, biểu đồ xu hướng theo giờ/ngày. Bấm **Làm mới dữ liệu** để đồng bộ nhanh bằng Meta Batch API. |
| **Chiến dịch** | `/campaigns` | Xem chi tiết từng chiến dịch, lọc theo **Nhân sự**, **Hạng sức khỏe A/B/C/D**, theo dõi cột `Freq / CTR / CPM`. |
| **Lên Camp nhanh** | `/launcher` | **Nhân bản chiến dịch thắng** (`deep_copy` giữ nguyên AdSet, Target, Pixel, Bài viết) hoặc **Tạo khung chiến dịch mới** chuẩn cú pháp `TênNV_DịchVụ_CơSở_Ngày`. **100% luôn tạo ở trạng thái `PAUSED` an toàn**, kèm link nhảy thẳng sang Facebook Ads Manager để kiểm tra & bật. |
| **Báo cáo** | `/reports` | Gồm 3 tab: **(1) Chi tiết chiến dịch**, **(2) Báo cáo khung giờ 17h/24h & Google Sheet + Đối soát Doanh thu thực**, **(3) Báo cáo theo Cơ sở HN / TP.HCM**. |
| **Cảnh báo & Sức khỏe** | `/alerts` | Chấm điểm sức khỏe chiến dịch **Hạng A (Nên Scale) → D (Cần xử lý)**, phát hiện lỗi thanh toán TKQC, và nút **Soi bài QC (7 ngày)** xem ảnh thumbnail từng bài quảng cáo đang mỏi hay đang thắng. |
| **Nhật ký** | `/logs` | Theo dõi toàn bộ lịch sử đồng bộ, quét CPA, đẩy Sheet và lên camp. |
| **Nhân sự** *(Admin)* | `/users` | Tạo/khóa tài khoản nhân sự, đặt lại mật khẩu, phân quyền `ADMIN / USER / VIEWER`. |
| **Kiểm toán** *(Admin)* | `/audit` | Nhật ký bảo mật các thao tác thay đổi cấu hình, tạo/xóa nhân sự. |

---

## 8. Lịch chạy tự động (Cron Jobs)

Hệ thống chạy tự động trên GitHub Actions (đã cài sẵn `--retry 2` chống lỗi mạng thoáng qua):
- **Mỗi 30 phút:** Quét toàn bộ chiến dịch đang chạy có chi tiêu → phát hiện **CPA cao / 0 BĐTT** → gửi cảnh báo về **Telegram Bot**.
- **09:00 & 15:00 (giờ VN):** Quét **Sức khỏe TKQC (lỗi thẻ/vô hiệu hóa)** + **Mỏi bài (Frequency cao)** + **Cảnh báo Meta Token sắp hết hạn (≤ 7 ngày)** + **Tự dọn dẹp dữ liệu DB cũ**.
- **16:50 (giờ VN):** Tự động chốt mốc **`17h`** cho toàn bộ hồ sơ nhân sự → lưu vào App → đẩy lên Google Sheet → **gửi 2 ảnh PNG báo cáo tổng hợp (Hà Nội & TP.HCM) về Telegram**.
- **00:05 hôm sau (giờ VN):** Tự động chốt trọn vẹn mốc **`24h`** của ngày hôm qua → lưu vào App → đẩy lên Google Sheet → **gửi 2 ảnh PNG báo cáo tổng hợp về Telegram**.

---

## 9. Xử lý sự cố thường gặp (Troubleshooting)

1. **Báo lỗi Token hết hạn / không kéo được số liệu Facebook:**
   - Vào **Cài đặt (`/settings`)** bấm **Kết nối 1-Click (Facebook OAuth)** để cấp lại Token mới (gia hạn thêm 60 ngày).
2. **Không thấy giao diện mới vừa cập nhật:**
   - Nhấn **`Ctrl + Shift + R`** (Windows) hoặc **`Cmd + Shift + R`** (Mac) để trình duyệt tải lại bản mới nhất.
3. **Nút "Nhập Khách đến / Doanh thu" bị mờ:**
   - Kiểm tra xem ở khung giờ (`17h` hoặc `24h`) và khoảng ngày đang chọn đã có dòng dữ liệu chốt nào chưa; nếu chưa, bấm **Xác nhận tạo báo cáo** trước.
4. **Truy ngược SĐT báo "Chưa thấy SĐT này trong Pancake":**
   - Vào `/settings` → mục **Pancake** bấm **Đồng bộ Pancake (7 ngày)** trước để cập nhật khách mới nhắn tin gần đây rồi mới bấm đối soát lại.
5. **Tài khoản bị khóa tạm 15 phút:**
   - Do nhập sai mật khẩu 5 lần liên tiếp — đợi hết 15 phút thử lại, hoặc nhờ `ADMIN` đặt lại mật khẩu tại trang `/users`.

---

## 10. Hạ tầng Bảo vệ & Giám sát Production (Upstash Redis & Sentry)

Hệ thống đã kết nối sẵn 2 dịch vụ hạ tầng chuẩn SaaS trên Vercel Environment Variables:

### 10.1. Upstash Redis — "Người gác cổng dùng chung" (Chống dò mật khẩu & Chống spam API)
- **Tác dụng:** Làm bộ nhớ trung tâm siêu tốc (đặt tại Singapore — `console.upstash.com`, database `autoads-ratelimit`) dùng chung giữa toàn bộ các máy chủ Vercel Serverless.
- **Bảo vệ trực tiếp:** Tự động chặn lập tức (`HTTP 429`) nếu có người hoặc bot spam đăng nhập, spam mã 2FA, hoặc gọi dồn dập các API nhạy cảm (Facebook Discover/Launch, Telegram, Pancake) vượt quá 15–20 lần / 5 phút.
- **Biến môi trường trên Vercel:** `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

### 10.2. Sentry — "Hộp đen tự động bắt lỗi 24/7" (Giám sát sự cố)
- **Tác dụng:** Tự động ghi nhận mọi lỗi phát sinh trên **Server** (`instrumentation.ts`) lẫn **Trình duyệt của nhân sự** (`app/global-error.tsx`) — ghi rõ lỗi gì, ở trang nào, đúng dòng code nào — rồi gửi về bảng điều khiển **`thu-cuc.sentry.io`** (project `autoads-facebook`).
- **Bảo mật tuyệt đối:** Mọi Facebook Token, Telegram Token, Pancake Token và `access_token` đều được tự động che dấu (`[REDACTED]`) trước khi gửi lên Sentry nên không bao giờ lộ API Key.
- **Biến môi trường trên Vercel:** `SENTRY_DSN`.

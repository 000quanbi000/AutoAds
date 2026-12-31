# 📋 CHANGELOG — AutoAds Facebook

> **Cập nhật lần cuối:** 2026-12-07  
> **Production URL:** https://auto-ads-xlfd.vercel.app/  
> **Repository:** https://github.com/000quanbi000/AutoAds  
> **Trạng thái vận hành hiện tại:** **Chế độ Chỉ đọc an toàn (Read-Only Monitoring & Reporting)** — Đang tạm khóa toàn bộ thao tác bật/tắt chiến dịch và tăng/giảm ngân sách lên Facebook (`ENABLE_ADS_MUTATIONS !== "true"`).

---

## ✅ Đã Hoàn Thành

### 1. Hạ tầng & Triển khai Production (Vercel + NeonDB)
- Triển khai thành công lên **Vercel** kết hợp **Neon Serverless PostgreSQL** (`neon-cordovan-mirror`).
- Tạo [scripts/vercel-db-push.mjs](scripts/vercel-db-push.mjs) tự động đồng bộ Prisma Schema lên PostgreSQL cloud mỗi lần deploy (chỉ chạy khi có `DATABASE_URL` cloud).
- Chuẩn hóa Next.js 16: chuyển `middleware.ts` sang [proxy.ts](proxy.ts), tự động giải mã chuỗi kết nối `prisma+postgres://` cho môi trường local trong [lib/db.ts](lib/db.ts).

### 2. Kiến trúc Nội bộ Đa nhân sự & Đa BM (Internal Multi-Tenant)
- **Xác thực nội bộ bảo mật** ([lib/auth.ts](lib/auth.ts), [lib/password.ts](lib/password.ts)):
  - Gỡ bỏ tài khoản demo mặc định và Google OAuth công khai.
  - Tài khoản Owner Admin (`kyquan1506@gmail.com`) xác thực bằng SHA-256 salted hash; tài khoản nhân sự nội bộ dùng `scrypt` salted hash.
- **Trang Quản lý nhân sự (`/users`)** ([users-client.tsx](components/users/users-client.tsx), [api/users/route.ts](app/api/users/route.ts)):
  - Admin cấp tài khoản mới (Họ tên, Email, Mật khẩu, Vai trò `ADMIN` / `USER` / `VIEWER`), đặt lại mật khẩu, khóa/mở khóa tài khoản và theo dõi số BM mỗi nhân sự quản lý.
- **Cô lập dữ liệu theo `ownerId`** ([schema.prisma](prisma/schema.prisma), [lib/api-auth.ts](lib/api-auth.ts)):
  - Nhân sự (`USER`) chỉ nhìn thấy và thao tác trên BM, chiến dịch, quy tắc, lịch trình, cảnh báo, nhật ký của chính mình.
  - Quản trị viên (`ADMIN`) xem được tổng hợp toàn công ty và có bộ lọc theo từng nhân sự.
- Khóa xác thực/phân quyền cho toàn bộ API routes (`/api/campaigns`, `/api/rules`, `/api/schedules`, `/api/ad-accounts`, `/api/alerts`, `/api/logs`, `/api/facebook/*`, `/api/simulator/*`).

### 3. Kết nối Facebook Marketing API v20.0 & Tối ưu quét số lượng lớn BM
- **Mã hóa Access Token chuẩn `AES-256-GCM`** ([lib/crypto.ts](lib/crypto.ts)) trước khi lưu Database và giải mã trong suốt khi gọi Graph API.
- **Hỗ trợ 2 phương thức kết nối** tại `/settings` (mở cho cả `ADMIN` và `USER`):
  - **Kết nối 1-Click (Facebook OAuth)** ([api/facebook/oauth/start](app/api/facebook/oauth/start/route.ts), [callback](app/api/facebook/oauth/callback/route.ts)) — tự động đổi sang Long-lived Token (~60 ngày).
  - **Dán Access Token / System User Token** ([api/facebook/discover](app/api/facebook/discover/route.ts)).
- **Quét toàn bộ tài khoản quảng cáo không giới hạn:** Hỗ trợ phân trang `paging.next` trên `/me/adaccounts` kết hợp quét `owned_ad_accounts` & `client_ad_accounts` trong mọi Business Manager, tự khử trùng lặp.
- **Đồng bộ siêu tốc & khớp 100% Trình quản lý quảng cáo** ([lib/facebook-api.ts](lib/facebook-api.ts), [api/facebook/sync-all](app/api/facebook/sync-all/route.ts)):
  - Chuyển sang gọi trực tiếp `/act_xxx/insights?level=campaign` (phân trang đầy đủ, bao gồm cả chiến dịch đã tắt/xóa có phát sinh chi tiêu trong kỳ).
  - Hỗ trợ tiền tệ không thập phân (`VND`, `JPY`, `KRW`...) và đọc doanh thu thực tế từ `action_values`.
  - Reset sạch số liệu cũ của tài khoản BM trước khi ghi số mới (tránh cộng dồn khung ngày cũ), ghi DB theo lô `$transaction`.
  - Đồng bộ chia lô (**3 tài khoản/lượt**, có tự động **retry** khi đụng Meta Rate Limit, quét đủ 100% tài khoản bao gồm cả `UNSETTLED` / `IN_GRACE_PERIOD` / `DISABLED`) kèm **thanh tiến độ realtime**.

### 4. Báo cáo Quảng cáo theo Dịch vụ (`/reports`)
- Thêm cột `messagingConversations` vào Database lấy chuẩn **Lượt bắt đầu trò chuyện qua tin nhắn** (`onsite_conversion.messaging_conversation_started_7d`) và chuyển chỉ số chuyển đổi toàn hệ thống sang **Lượt bắt đầu thanh toán (BĐTT)** (`omni_initiated_checkout` / `initiate_checkout` / `fb_pixel_initiate_checkout`), vẫn đổ tự động vào cột `Lượt Mua` trên Google Sheet (2026-12-04).
- **Thanh lọc mạnh mẽ** ([reports-client.tsx](components/reports/reports-client.tsx)):
  - Lọc theo **từ khóa dịch vụ** (không phân biệt dấu tiếng Việt, hỗ trợ nhiều từ khóa cách nhau bằng dấu phẩy `,`).
  - Lọc theo **Nhân sự** (cho Admin), **Tài khoản quảng cáo (BM)**, **Trạng thái**, **Chỉ hiện chiến dịch có chi tiêu**.
  - Chọn khung thời gian đồng bộ trực tiếp từ Facebook: **Hôm nay**, **Hôm qua**, **7 ngày qua**, **30 ngày qua**, **Tháng này**, và **Tùy chỉnh ngày (`Từ ngày → Đến ngày`)**.
- Hiển thị đầy đủ **Tổng chi tiêu**, **Lượt bắt đầu trò chuyện (+ Chi phí/Tin nhắn)**, **Lượt mua (+ Chi phí/Lượt mua)**, dòng **TỔNG CỘNG**, biểu đồ cột xếp hạng và xuất **Excel (CSV chuẩn UTF-8 BOM)** / **In PDF**.
- **Sửa lỗi thiếu chi tiêu tài khoản dùng chung khi lọc/quét theo nhân sự (2026-12-04):**
  - Định danh chiến dịch theo khóa riêng của từng tài khoản DB (`${adAccountId}_${fbCampaignId}`) trong [lib/facebook-api.ts](lib/facebook-api.ts), chấm dứt tình trạng 2 nhân sự cùng kết nối chung 1 tài khoản quảng cáo (ví dụ `TK11`, `TK06`) ghi đè quyền sở hữu chiến dịch của nhau khi đồng bộ.
  - Hỗ trợ tham số `?ownerId=...` trong [app/api/facebook/sync-all/route.ts](app/api/facebook/sync-all/route.ts) và [reports-client.tsx](components/reports/reports-client.tsx): khi Admin chọn lọc 1 nhân sự rồi bấm **Đồng bộ FB**, hệ thống chỉ quét đúng các tài khoản của nhân sự đó.
  - Tự động khử trùng lặp chiến dịch trên chế độ xem tổng hợp toàn công ty của Admin (báo cáo & email cảnh báo CPA) để không bị cộng đúp chi tiêu khi nhiều nhân sự dùng chung BM.
  - Tự động nhận lại quyền sở hữu các tài khoản cũ (`ownerId: null`) khi kết nối lại qua OAuth hoặc Token.

### 5. Báo cáo khung giờ (17h / 24h) lưu trực tiếp trên App & Đồng bộ Google Sheet (2026-12-04)
- Gộp chung vào trang `/reports` với 3 tab rõ ràng ([reports-hub.tsx](components/reports/reports-hub.tsx)): **Chi tiết chiến dịch**, **Báo cáo khung giờ (17h / 24h) & Google Sheet** ([hourly-reports-tab.tsx](components/reports/hourly-reports-tab.tsx)), và **Báo cáo theo Cơ sở (HN / HCM)** ([branch-reports-tab.tsx](components/reports/branch-reports-tab.tsx) — tự động phân loại chiến dịch chứa `HN` là Hà Nội và `TC2` là Sài Gòn / TP.HCM, tổng hợp theo từng dịch vụ, so sánh KPI 2 cơ sở, xem chiến dịch con và xuất CSV).
- Thêm 2 bảng `SheetReportConfig` (hỗ trợ **nhiều hồ sơ nhân sự** dưới cùng 1 tài khoản Facebook Admin, lọc theo `staffKeywords` trong tên chiến dịch và `branchFilter` `ALL`/`HN`/`HCM`) và `HourlyServiceReport` trong [prisma/schema.prisma](prisma/schema.prisma):
  - **1-Click "Chốt TẤT CẢ vào App" & "Chốt & Đẩy TẤT CẢ Sheet":** Quét Facebook **1 lần duy nhất** rồi tự chia số liệu cho toàn bộ hồ sơ nhân sự, vừa siêu nhanh vừa chống Rate Limit Meta API.
  - **Tự lưu bảng lịch sử khung giờ ngay trên App** (đầy đủ cột `Ngày | Cơ sở | Khung giờ | Nội dung | MSG | Chi Phí | CP/MSG | BĐTT | CP/BĐTT | TÊN NV | Trạng thái Sheet`), hoạt động độc lập ngay cả khi chưa gắn link Google Sheet, hỗ trợ lọc theo nhân sự/cơ sở/khung giờ/dịch vụ/ngày và xuất Excel (CSV).
  - **Tự quét & Tạo từ khóa thông minh** ([lib/sheet-report.ts](lib/sheet-report.ts)): tự đọc tên chiến dịch Facebook của từng nhân sự để gợi ý danh sách Dịch vụ & Từ khóa khớp.
  - **Đẩy sang Google Sheet tùy chọn** bằng mã Apps Script cài 1 lần ([lib/google-apps-script-template.ts](lib/google-apps-script-template.ts)), chỉ điền đúng 3 cột `MSG`, `Chi Phí`, `Lượt Mua`, giữ nguyên công thức & dropdown.
- Tạo lịch chạy tự động [.github/workflows/sheet-report.yml](.github/workflows/sheet-report.yml): **17:00 hàng ngày** (mốc `17h`, số hôm nay) và **00:05 ngày hôm sau** (mốc `24h`, chốt trọn vẹn số ngày hôm qua).
- **Tối ưu hiệu năng & chống trùng lặp (2026-12-04):**
  - Chống cộng đúp chiến dịch vào 2 dịch vụ khi từ khóa chồng lấn (VD: `Mí` vs `Mắt`) trong cả [branch-reports-tab.tsx](components/reports/branch-reports-tab.tsx) và [lib/sheet-report.ts](lib/sheet-report.ts).
  - Admin tự động quét toàn bộ TKQC đã kết nối của công ty (khử trùng lặp `fbAccountId`, tốc độ 8 TK/lượt, 1 lần quét duy nhất cho mọi hồ sơ) và không ghi đè `0 đ` khi Meta API lỗi.
  - Cập nhật [scripts/vercel-db-push.mjs](scripts/vercel-db-push.mjs) thêm `--accept-data-loss` để đồng bộ schema Prisma mượt trên NeonDB.
- **Trạng thái cuối phiên 2026-12-04:** Đã triển khai và kiểm thử thành công trên Production (`https://auto-ads-xlfd.vercel.app/reports`) đủ 3 tab (**Chi tiết chiến dịch**, **Báo cáo khung giờ 17h/24h & Google Sheet**, **Báo cáo theo Cơ sở HN/HCM**), chạy đồng bộ Google Apps Script thực tế thành công cho các hồ sơ nhân sự (`QuânHN`, `TuấnAnhHN`, `Nam98HN`) với chỉ số **Lượt bắt đầu thanh toán (BĐTT)** đổ thẳng vào cột `Lượt Mua` trên Sheet.

### 6. Dashboard, Lịch sử chỉ số & Trải nghiệm người dùng
- Sửa lỗi nút "Làm mới dữ liệu" trên Dashboard không còn reset DB.
- Thêm bảng `CampaignSnapshot` và API `/api/analytics/snapshots` hỗ trợ bộ lọc biểu đồ lịch sử **`24 giờ` / `7 ngày` / `30 ngày`** cùng `% biến động so với hôm qua` tính từ dữ liệu thật.
- Chuông thông báo tương tác trên Header ([header.tsx](components/shared/header.tsx)), hỗ trợ gửi Email cảnh báo khẩn cấp qua Resend ([lib/notifications.ts](lib/notifications.ts)).
- Dọn sạch các component thừa từ template cũ và cập nhật Breadcrumb/Sidebar chuẩn tiếng Việt.

### 7. Giám sát CPA cao & Chi tiêu cao chưa có BĐTT tự động mỗi 30 phút → Gmail (2026-12-03, cập nhật 2026-12-04)
- Tạo [lib/cpa-monitor.ts](lib/cpa-monitor.ts) và API [app/api/cron/cpa-monitor/route.ts](app/api/cron/cpa-monitor/route.ts):
  - Tự động đồng bộ số liệu hôm nay từ Facebook và quét 2 ngưỡng cảnh báo:
    - **CPA quá cao:** `> 700.000 đ / lượt mua` (tùy chỉnh qua `ALERT_HIGH_CPA_VND`).
    - **Tiêu quá nhiều chưa có lượt mua:** `Chi tiêu > 800.000 đ` và `0 lượt mua` (tùy chỉnh qua `ALERT_NO_PURCHASE_SPEND_VND`).
  - Cơ chế **cooldown 2 giờ/chiến dịch** chống gửi trùng email liên tục.
  - Gửi email bảng HTML chi tiết (tên BM, chiến dịch, Chi tiêu, Tin nhắn, Lượt mua, CPA) về Gmail (`kyquan1506@gmail.com`) qua Resend.
- Cấu hình lịch chạy tự động **mỗi 30 phút 24/7 miễn phí** qua GitHub Actions ([.github/workflows/cpa-monitor.yml](.github/workflows/cpa-monitor.yml)).
- Thêm bảng điều khiển ngưỡng & nút **Quét nhanh / Gửi thử Gmail ngay** trong trang **Cài đặt** (`/settings`).
- Thêm bảng `AlertRecipient` ([schema.prisma](prisma/schema.prisma)) và API `/api/alert-recipients` cho phép thêm, bật/tắt, xóa nhiều địa chỉ email nhận thông báo ngay trên trang **Cài đặt**.
- Tích hợp gửi email trực tiếp qua **Gmail SMTP (`nodemailer`)** khi có biến `GMAIL_APP_PASSWORD` (gửi đồng thời tới mọi email nhân sự mà không cần xác minh tên miền riêng; giữ Resend làm fallback) và chuẩn hóa tiêu đề email chuyên nghiệp.
- Bổ sung xác minh trạng thái hoạt động thực tế (`effective_status === "ACTIVE"`) trực tiếp trên Facebook trước khi gửi cảnh báo CPA / chi tiêu cao — tự động bỏ qua và cập nhật `PAUSED` cho mọi chiến dịch đã tắt.
- Tách luồng gửi email cảnh báo theo từng nhân sự phụ trách (`ownerId`): mỗi nhân sự chỉ nhận thông báo cho các chiến dịch thuộc BM mình quản lý, trong khi Admin nhận bản tổng hợp toàn công ty.
- Viết lại tài liệu hướng dẫn sử dụng chi tiết cho cả Nhân sự (`USER`) và Quản trị viên (`ADMIN`) tại [HUONG_DAN_SU_DUNG.md](HUONG_DAN_SU_DUNG.md).
- **Trạng thái cuối phiên 2026-12-03:** Đã kiểm thử thành công 100% trên Vercel Production (`RESEND_API_KEY` + `CRON_SECRET`), test quét 285 chiến dịch gửi Gmail thật thành công, và GitHub Actions Cron 30 phút chạy tích xanh. *(Phiên sau chỉ cần thêm `GMAIL_APP_PASSWORD` trên Vercel nếu muốn gửi đồng thời sang Gmail nhân sự khác mà không cần xác minh tên miền).*

### 8. Nâng cấp Bảo mật 3 Lớp toàn hệ thống (2026-12-07)
- **HTTP Security Headers chuẩn doanh nghiệp** ([next.config.ts](next.config.ts)): Bật `Strict-Transport-Security (HSTS)`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy (CSP)` và ẩn `X-Powered-By`.
- **Chống dò mật khẩu (Brute-Force) & Rate Limiting** ([lib/rate-limit.ts](lib/rate-limit.ts), [lib/auth.ts](lib/auth.ts), [app/api/auth/login-check/route.ts](app/api/auth/login-check/route.ts)):
  - Giới hạn 15 yêu cầu đăng nhập / 5 phút theo IP.
  - Tự động **tạm khóa tài khoản 15 phút** sau **5 lần nhập sai mật khẩu liên tiếp** (lưu `failedLoginCount`, `lockedUntil` trên NeonDB + ghi nhật ký cảnh báo bảo mật).
- **Xác thực 2 lớp Google Authenticator (TOTP 2FA)** ([lib/totp.ts](lib/totp.ts), [app/api/auth/2fa/route.ts](app/api/auth/2fa/route.ts), [two-factor-card.tsx](components/settings/two-factor-card.tsx), [login/page.tsx](app/(auth)/login/page.tsx)):
  - Cho phép bật/tắt 2FA bằng quét mã QR ngay trong `/settings`; mã bí mật 2FA được mã hóa `AES-256-GCM` trước khi lưu DB; màn hình `/login` tự động chuyển sang bước nhập mã 6 số nếu tài khoản đã bật 2FA.
- **Tự động quét lỗ hổng & chống lộ Token trên GitHub Actions** ([.github/workflows/security-scan.yml](.github/workflows/security-scan.yml)): Tích hợp **Gitleaks** (phát hiện lộ token/secret) và **Semgrep** (SAST OWASP Top 10 / Next.js) chạy tự động mỗi lần push/PR và định kỳ sáng thứ 2 hàng tuần.

### 9. Lên Camp & Nhân Bản Nhanh chuẩn cú pháp công ty (`/launcher`) (2026-12-07)
- Thêm 2 hàm an toàn trong [lib/facebook-api.ts](lib/facebook-api.ts): `cloneFacebookCampaignPaused` (`POST /{id}/copies` hỗ trợ `deep_copy=true` giữ nguyên AdSet, Target, Pixel & Bài viết) và `createFacebookDraftCampaign` (`POST /{act_xxx}/campaigns`) — **100% luôn tạo ở trạng thái `PAUSED`** để đảm bảo an toàn không tự tiêu tiền.
- Tạo API [app/api/facebook/launch/route.ts](app/api/facebook/launch/route.ts) (có rate-limit, kiểm tra quyền `ownerId`, tạo hàng loạt 1–5 camp/lượt, lưu DB & ghi `SystemLog`).
- Tạo trang `/launcher` ([launcher-client.tsx](components/launcher/launcher-client.tsx)) gắn trên Sidebar:
  - **Nhân bản chiến dịch thắng:** chọn nhanh từ danh sách chiến dịch xếp hạng theo BĐTT & Chi tiêu, tự đặt tên chuẩn cú pháp `HN / TC2 - Dịch vụ - Nhân sự - Ngày` (tự động khớp 100% với Báo cáo Khung giờ, Báo cáo Cơ sở và Google Sheet).
  - **Tạo khung chiến dịch mới (Draft):** chọn mục tiêu (`Tin nhắn`, `Doanh số/BĐTT`, `Leads`, `Traffic`), `CBO/ABO`, ngân sách ngày, và link nhảy thẳng sang **Facebook Ads Manager** để duyệt & bật.

- **Tự động cập nhật dữ liệu mới nhất khi mở các chức năng** ([auto-sync-provider.tsx](components/providers/auto-sync-provider.tsx), [layout.tsx](app/(dashboard)/layout.tsx)): Khi vào `/dashboard`, `/campaigns`, `/launcher`, `/budgets`, `/reports`, `/alerts`, hệ thống tự động đồng bộ ngầm toàn bộ TKQC từ Facebook (theo lô 4 TK/lượt, cooldown 3 phút chống Meta Rate Limit, kèm thanh tiến độ góc dưới phải) và tự làm mới dữ liệu ngay lập tức không cần bấm F5.

### 10. Phát hiện Mỏi bài (Creative Fatigue), Sức khỏe TKQC & Cảnh báo Telegram Bot (2026-12-07)
- **Chỉ số Mỏi bài & Sức khỏe TKQC** ([schema.prisma](prisma/schema.prisma), [lib/facebook-api.ts](lib/facebook-api.ts), [app/api/health-scan/route.ts](app/api/health-scan/route.ts), [health-monitor-panel.tsx](components/alerts/health-monitor-panel.tsx)):
  - Tự động kéo thêm `frequency`, `ctr`, `cpm` trong cùng 1 lần gọi Insights (không tốn thêm quota API).
  - Gắn bảng **Sức khỏe TKQC & Phát hiện Mỏi bài** ngay đầu trang `/alerts`: tự động phát hiện chiến dịch tần suất cao (`Frequency ≥ 2.2` / `≥ 3.5`, CTR tụt) và quét nhanh trạng thái TKQC (`DISABLED`, `UNSETTLED`, `IN_GRACE_PERIOD`, `PENDING_RISK_REVIEW`...) theo lô 50 TK/request.
- **Tích hợp Telegram Bot** ([lib/telegram.ts](lib/telegram.ts), [app/api/telegram/route.ts](app/api/telegram/route.ts), [telegram-card.tsx](components/settings/telegram-card.tsx)):
  - Lưu `Bot Token` (mã hóa `AES-256-GCM`) và `Chat ID` ngay tại `/settings` kèm nút **Gửi tin nhắn test ngay** (hỗ trợ fallback biến môi trường `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID`).
  - Tự động bắn tin nhắn Telegram song song cho: **Cảnh báo CPA cao / 0 BĐTT (mỗi 30p)**, **Tóm tắt chốt mốc khung giờ 17h & 24h**, và **Cảnh báo mỏi bài / lỗi thanh toán TKQC**.

- **Chế độ Báo cáo Tổng hợp theo mẫu công ty (chỉ theo mốc 17h hoặc 24h)** ([hourly-executive-view.tsx](components/reports/hourly-executive-view.tsx), [hourly-reports-tab.tsx](components/reports/hourly-reports-tab.tsx)): Tự động cộng gộp theo khoảng ngày (`Từ ngày → Đến ngày`) + Cơ sở (`HN`/`TP.HCM`/`Toàn hệ thống`) đúng duy nhất mốc `17h` hoặc `24h` (không cộng trùng), hiển thị **Bảng 1: Tổng kênh Facebook theo Dịch vụ** và **Bảng 2: Lưới 2 cột chi tiết từng Nhân viên** (đủ `MSG`, `Chi phí`, `CP/MSG`, `BĐTT`, `CP/BĐTT`, `% CĐ`), kèm **Xuất Excel CSV** & **In / PDF**.

- **Tự động xuất & gửi ẢNH PNG Báo cáo Tổng hợp (17h / 24h) về Telegram** ([lib/report-image.tsx](lib/report-image.tsx), [lib/telegram.ts](lib/telegram.ts), [app/api/telegram/send-report-image/route.ts](app/api/telegram/send-report-image/route.ts)): Render ảnh PNG sắc nét (1240px, font tiếng Việt `Be Vietnam Pro`, đúng bố cục bảng xanh lá + dòng TỔNG đỏ + lưới 2 cột từng nhân sự) bằng `next/og`, tự động bắn qua `Telegram sendPhoto` lúc **17:00 & 00:05**, kèm nút **Gửi ảnh về Telegram** 1-click trên `/reports?tab=hourly`.

- **Nâng cấp Chấm điểm Sức khỏe Chiến dịch (A/B/C/D) + Lọc theo Nhân sự + Lịch quét 09:00 & 15:00** ([lib/campaign-health.ts](lib/campaign-health.ts), [lib/health-snapshot.ts](lib/health-snapshot.ts), [health-monitor-panel.tsx](components/alerts/health-monitor-panel.tsx), [campaigns-client.tsx](components/campaigns/campaigns-client.tsx), [.github/workflows/health-scan.yml](.github/workflows/health-scan.yml)): Chấm điểm 0–100 (Hạng `A • Nên Scale`, `B • Khỏe mạnh`, `C • Sắp mỏi`, `D • Cần xử lý`) theo CP/BĐTT, Frequency, CTR, CPM; thêm bộ lọc theo **Nhân sự** & **Hạng sức khỏe** ở cả `/alerts` và `/campaigns` (kèm cột `Freq / CTR / CPM`), và tự động quét gửi Telegram mỗi **09:00 & 15:00**.

### 11. Dọn rác & Tối ưu hệ thống (2026-12-07)
- **Gỡ bỏ 10 thư viện nặng không sử dụng** ([package.json](package.json)): Xóa `@tiptap/*` (5 gói), `html2canvas`, `jspdf`, `@tanstack/react-query`, `class-variance-authority`, `@auth/prisma-adapter` (giảm **95 packages** khỏi `node_modules`) và chuyển `@types/pg`, `@types/qrcode` sang `devDependencies`.
- **Xóa code thừa & nút Reset dữ liệu mẫu rủi ro**:
  - Xóa file chết `components/sheet-reports/sheet-reports-client.tsx` (43 KB) và API `app/api/simulator/seed/route.ts`.
  - Gỡ nút **Reset dữ liệu mẫu** (nguy cơ xóa sạch DB thật) khỏi [settings-client.tsx](components/settings/settings-client.tsx) và [dashboard-client.tsx](components/dashboard/dashboard-client.tsx) (đổi sang nút dẫn vào `/settings` kết nối Facebook Ads).
- **Làm gọn Sidebar** ([sidebar.tsx](components/shared/sidebar.tsx)): Tạm ẩn 3 mục đang khóa Read-Only (`Quy tắc tự động`, `Lịch trình`, `Ngân sách`) khỏi thanh điều hướng (giữ nguyên mã nguồn route để mở lại bất cứ lúc nào).
- **Tăng tốc quét Meta Marketing API gấp 4–5 lần (Meta Graph Batch API + Adaptive Throttling)** ([lib/facebook-api.ts](lib/facebook-api.ts), [app/api/facebook/sync-all/route.ts](app/api/facebook/sync-all/route.ts), [lib/sheet-report.ts](lib/sheet-report.ts), [lib/cpa-monitor.ts](lib/cpa-monitor.ts)):
  - Thêm `syncFacebookCampaignsBatch` (20 TKQC / 1 HTTP POST) và `fetchFacebookCampaignInsightsBatch` (25 TKQC / 1 HTTP POST) qua Meta Batch API, kèm lọc `spend > 0` ngay trên máy chủ Meta (`limit=1000`) và tự động điều tốc theo header `X-Business-Use-Case-Usage` / `X-Ad-Account-Usage`.
  - Vá lỗi truyền sai tên tham số `accountIds` → `adAccountIds` ở [auto-sync-provider.tsx](components/providers/auto-sync-provider.tsx) và [branch-reports-tab.tsx](components/reports/branch-reports-tab.tsx) (trước đó gây đồng bộ lặp lại toàn bộ 46 TKQC nhiều lần liên tiếp), đồng thời nâng lô đồng bộ client lên `20` TK/lượt.
- **Nâng cấp bảo mật chống lộ API & Secret (Lớp 4)** ([lib/facebook-api.ts](lib/facebook-api.ts), [lib/crypto.ts](lib/crypto.ts), [lib/api-auth.ts](lib/api-auth.ts), [next.config.ts](next.config.ts)):
  - Chuyển toàn bộ Facebook Access Token từ query string `?access_token=...` sang HTTP Header `Authorization: Bearer` (tránh lộ token qua server/proxy log) + thêm bộ lọc `redactSecrets()` tự che dấu mọi FB Token / Telegram Token khỏi log & thông báo lỗi.
  - Vá lỗi phân quyền IDOR ở [campaigns/[id]/route.ts](app/api/campaigns/[id]/route.ts) và [rules/[id]/route.ts](app/api/rules/[id]/route.ts) (bắt buộc kiểm tra `ownerId` + ẩn raw Prisma error).
  - Mã hóa `webhookSecret` bằng `AES-256-GCM`, không trả secret gốc ra trình duyệt ở `GET /api/sheet-reports/config` và chặn SSRF (chỉ cho phép `https://script.google.com/...`).
  - Chuẩn hóa xác thực `CRON_SECRET` bằng `crypto.timingSafeEqual` chống Timing Attack, gắn `Cache-Control: no-store` cho toàn bộ `/api/:path*`, và thêm Rate Limit cho `/api/facebook/discover` & `/api/telegram`.
- **Tắt gửi cảnh báo qua Gmail, chuyển 100% sang Telegram Bot** ([lib/notifications.ts](lib/notifications.ts), [lib/cpa-monitor.ts](lib/cpa-monitor.ts), [settings-client.tsx](components/settings/settings-client.tsx)): Thêm cờ `EMAIL_ALERTS_DISABLED` (mặc định tắt, mở lại bằng `ENABLE_EMAIL_ALERTS="true"`), bỏ bước gửi Gmail SMTP/Resend khi cảnh báo CPA/DANGER và dồn toàn bộ cảnh báo (đã khử trùng lặp chiến dịch) về Telegram Bot.
- **Khớp 100% chỉ số MSG & BĐTT với Trình quản lý quảng cáo Facebook (2026-12-08)** ([lib/facebook-api.ts](lib/facebook-api.ts)): Thêm `use_unified_attribution_setting=true` vào toàn bộ 4 truy vấn `/insights` (để lấy đủ lượt chuyển đổi/tin nhắn có chú thích `[2]` theo cửa sổ phân bổ hợp nhất giống Ads Manager) và gỡ bộ lọc `spend > 0` để không bỏ sót các camp 0đ trong ngày vẫn phát sinh MSG/BĐTT phân bổ 7 ngày.

### 12. SaaS Phase 1 — Ổn định Production, Token Expiry Guard & Đa tiền tệ (2026-12-31)
- **Database Indexes & Vòng đời Meta Token 60 ngày** ([prisma/schema.prisma](prisma/schema.prisma), [oauth/callback/route.ts](app/api/facebook/oauth/callback/route.ts), [lib/telegram.ts](lib/telegram.ts), [cron/health-scan/route.ts](app/api/cron/health-scan/route.ts)):
  - Thêm `@@index([adAccountId])`, `@@index([adAccountId, status])` cho `Campaign`, composite index `(ownerId, createdAt)` cho `SystemAlert`/`SystemLog`, và các cột `tokenExpiresAt`, `lastSyncedAt`, `lastSyncError` cho `AdAccount`.
  - Lưu `tokenExpiresAt` (~60 ngày) khi kết nối OAuth và tự động bắn cảnh báo Telegram khi Token còn `≤ 7 ngày` trong lịch quét 09:00 & 15:00.
- **Chống bão Auto-Sync đa tab & đa nhân sự** ([auto-sync-provider.tsx](components/providers/auto-sync-provider.tsx), [sync-all/route.ts](app/api/facebook/sync-all/route.ts), [lib/facebook-api.ts](lib/facebook-api.ts)): Chuyển cooldown client sang `localStorage` (10 phút, dùng chung mọi tab) + khóa server-side `skipIfSyncedWithinMs` (3 phút theo `lastSyncedAt`).
- **Sửa Dashboard Refresh & Đa tiền tệ USD → VND** ([dashboard-client.tsx](components/dashboard/dashboard-client.tsx), [dashboard/page.tsx](app/(dashboard)/dashboard/page.tsx)): Chuyển nút Làm mới dữ liệu từ `/api/simulator/tick` sang Meta Batch API (`/api/facebook/sync-all`, 20 TK/lô) và quy đổi thống nhất `USD → VND` (`25.500đ/USD`).
- **Gia cố độ tin cậy GitHub Actions Cron** (`.github/workflows/health-scan.yml`, `sheet-report.yml`, `cpa-monitor.yml`): Thêm `--retry 2 --retry-delay 5 --retry-all-errors` tránh lỗi mạng thoáng qua.

### 13. SaaS Phase 2 — Cấu hình Động, Tự dọn DB & Soi Mỏi bài cấp Bài quảng cáo (2026-12-31)
- **Cấu hình hệ thống động không cần redeploy (`AppSettings`)** ([prisma/schema.prisma](prisma/schema.prisma), [lib/app-settings.ts](lib/app-settings.ts), [app/api/settings/route.ts](app/api/settings/route.ts), [system-settings-card.tsx](components/settings/system-settings-card.tsx)): Admin chỉnh trực tiếp tỷ giá `USD → VNĐ`, ngưỡng `CPA cao`, ngưỡng `Chi tiêu 0 BĐTT`, ngưỡng `Frequency mỏi bài`, số ngày lưu trữ DB và bộ từ khóa dịch vụ ngay trên `/settings` (tự động ghi `AuditLog` & áp dụng tức thì cho Dashboard, CPA Monitor và Soi bài QC).
- **Tự động dọn dẹp dữ liệu cũ trên NeonDB** ([lib/db-maintenance.ts](lib/db-maintenance.ts), [cron/health-scan/route.ts](app/api/cron/health-scan/route.ts)): Tự động xóa `CampaignSnapshot` (> 90 ngày), `SystemLog` & `SystemAlert` (> 60 ngày) để giữ DB luôn gọn và truy vấn nhanh.
- **Soi Creative Mỏi bài cấp độ Bài quảng cáo (Ad-Level Fatigue Inspector)** ([lib/facebook-api.ts](lib/facebook-api.ts), [app/api/campaigns/[id]/ads/route.ts](app/api/campaigns/[id]/ads/route.ts), [health-monitor-panel.tsx](components/alerts/health-monitor-panel.tsx)): Bấm nút **Soi bài QC (7 ngày)** ngay trên bảng sức khỏe chiến dịch ở `/alerts` để xem thumbnail từng bài quảng cáo, Frequency, CTR, CPM, MSG, BĐTT và nhãn phân loại **Bài thắng — nên nhân bản** / **Mỏi bài — nên thay creative**.
- **Hiển thị đếm ngược hạn Meta Token** ngay trên thẻ Kết nối Facebook ở `/settings`.
- **Đối soát Khách đến viện & Doanh thu chốt thực (2-Way Sheet / CRM & ROAS thực)** ([prisma/schema.prisma](prisma/schema.prisma), [app/api/sheet-reports/actuals/route.ts](app/api/sheet-reports/actuals/route.ts), [hourly-executive-view.tsx](components/reports/hourly-executive-view.tsx)):
  - Thêm `actualVisits`, `actualRevenue`, `actualUpdatedAt` vào `HourlyServiceReport` (giữ nguyên không bị ghi đè khi quét lại Facebook Ads).
  - Bổ sung nút **Nhập Khách đến / Doanh thu** ngay trên Báo cáo Tổng hợp + 4 thẻ KPI (**Khách đến viện**, **Chi phí/Khách đến**, **Doanh thu chốt thực**, **ROAS thực**) + cột `Khách đến / Doanh thu thực / ROAS thực` trên Bảng 1, thẻ từng nhân sự và file Xuất Excel.
  - Hỗ trợ API 2 chiều `POST /api/sheet-reports/actuals` (xác thực `Bearer CRON_SECRET` hoặc Editor) để Google Sheet Chốt Sale / CRM tự động đẩy ngược dữ liệu chốt đơn về App.
- **Chia chiến dịch & Doanh thu thực theo 4–5 số cuối ID Ads / Ad ID Meta API** ([schema.prisma](prisma/schema.prisma), [lib/sheet-report.ts](lib/sheet-report.ts), [lib/facebook-api.ts](lib/facebook-api.ts), [actuals/route.ts](app/api/sheet-reports/actuals/route.ts), [hourly-reports-tab.tsx](components/reports/hourly-reports-tab.tsx), [hourly-executive-view.tsx](components/reports/hourly-executive-view.tsx)):
  - Thêm cột `assignedAdAccountIds` vào Hồ sơ Nhân sự (`SheetReportConfig`) cho phép lưu danh sách 4–5 số cuối ID Ads (VD: `0397, 0229`), cơ chế Hybrid tự xử lý cả đuôi ID dùng chung (`0589`) kết hợp `staffKeywords`.
  - Thêm `resolveFacebookAdIdsBatch` truy tìm `ad_id` qua Meta API và tab **Chia tự động theo ID Ads (4 số cuối / Ad ID)** ngay trong modal nhập Doanh thu thực.
- **Tích hợp Pancake (`pages.fm`) & Kho truy ngược Doanh thu theo SĐT → Từng Chiến dịch + Từng Nhân sự** ([prisma/schema.prisma](prisma/schema.prisma), [lib/pancake.ts](lib/pancake.ts), [app/api/pancake/route.ts](app/api/pancake/route.ts), [sync/route.ts](app/api/pancake/sync/route.ts), [reconcile/route.ts](app/api/pancake/reconcile/route.ts), [pancake-card.tsx](components/settings/pancake-card.tsx)):
  - Thêm bảng `PancakePageConfig` (mã hóa `pageAccessToken` bằng `AES-256-GCM`), `CustomerAttribution` (lưu `SĐT ↔ ad_id ↔ campaignId ↔ staffLabel ↔ serviceName`), và thêm `actualVisits`/`actualRevenue` trực tiếp trên `Campaign`.
  - Đồng bộ SĐT + `ad_id` từ Pancake → truy ngược Meta API lấy Chiến dịch + tự gán Nhân sự (từ danh sách 4–5 số cuối ID bài QC) & Dịch vụ; cung cấp cả khung dán nhanh `SĐT, Doanh thu` trên `/settings` lẫn Webhook `POST /api/pancake/reconcile` sẵn sàng cắm Tổng đài tự động sau này.
- **Quét trực tiếp khoảng nhiều ngày từ Meta API (khớp 100% Trình quản lý quảng cáo)** ([lib/sheet-report.ts](lib/sheet-report.ts), [live-range/route.ts](app/api/sheet-reports/live-range/route.ts), [hourly-reports-tab.tsx](components/reports/hourly-reports-tab.tsx)): Khi chọn khoảng nhiều ngày (VD `01/10 → 31/12` hoặc cả năm) và bấm **Xác nhận tạo báo cáo (Live Meta)**, hệ thống gọi thẳng Meta Graph Batch API 1 lượt cho toàn bộ khoảng ngày (kể cả những tháng trước khi cài App) thay vì cộng thiếu từ lịch sử DB.
- **Nâng cấp Hạ tầng Production — Upstash Redis Distributed Rate Limiter & Sentry Error Tracking** ([lib/rate-limit.ts](lib/rate-limit.ts), [lib/sentry.ts](lib/sentry.ts), [instrumentation.ts](instrumentation.ts), [app/global-error.tsx](app/global-error.tsx), [app/api/telemetry/error/route.ts](app/api/telemetry/error/route.ts)):
  - Nâng cấp `checkRateLimitAsync` dùng **Upstash Redis REST Pipeline** (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) chia sẻ chuẩn giữa mọi serverless lambda Vercel (tự fallback in-memory khi chưa cấu hình), áp dụng cho toàn bộ 6 endpoint nhạy cảm.
  - Gắn **Sentry Envelope API** (`SENTRY_DSN`) tự động bắt 100% lỗi Server qua Next.js 16 `instrumentation.ts` (`onRequestError`) và lỗi Client qua `app/global-error.tsx` (tự động che dấu secret bằng `redactSecrets()` trước khi gửi).

---

## 🔒 Tính năng đang tạm khóa (Read-Only Safety Lock)

> Đã khóa ở cả **3 lớp** (Facebook Graph API, Backend API, và giao diện UI) để đảm bảo an toàn tuyệt đối cho các tài khoản quảng cáo đang chạy thật của công ty:

- [ ] **Bật / Tắt chiến dịch quảng cáo** (Dashboard, trang Chiến dịch, API `PUT /api/campaigns/[id]`)
- [ ] **Tăng / Giảm ngân sách chiến dịch** (trang Chiến dịch, trang Ngân sách, API `PUT /api/campaigns/[id]`)
- [ ] **Tự động thực thi Quy tắc & Lịch trình có thay đổi trạng thái/ngân sách** (`TURN_ON`, `TURN_OFF`, `INCREASE_BUDGET`, `DECREASE_BUDGET`, `AUTO_SCALE`, nút "Chạy ngay" Lịch trình)

**Cách mở lại sau này:**
1. Thêm biến môi trường `ENABLE_ADS_MUTATIONS="true"` trên Vercel (hoặc `.env.local`).
2. Mở lại các nút thao tác trên UI tại `dashboard-client.tsx`, `campaigns-client.tsx`, `budgets-client.tsx`, `schedules-client.tsx`.

---

## 💡 Backlog — Ý tưởng nâng cấp tiếp theo

- [ ] **Tách tổng chi tiêu theo từng loại tiền tệ (`VND` / `USD`)** trên Dashboard & Báo cáo (hoặc tự động quy đổi tỷ giá USD → VND) khi công ty chạy song song cả TK tiền Việt và tiền Đô.
- [ ] **Lưu bộ từ khóa dịch vụ cố định (Saved Service Presets)** như `Nâng mũi`, `Cắt mí`, `Hút mỡ`, `Nâng ngực` thành các nút bấm lọc 1-click trên trang Báo cáo.
- [ ] **Cảnh báo qua Telegram / Zalo Bot** khi chi tiêu vượt ngưỡng hoặc giá Tin nhắn / CPA tăng đột biến.
- [ ] **Báo cáo lịch sử theo ngày cho từng tài khoản/dịch vụ** (lưu snapshot tự động cuối mỗi ngày qua Cron Job).
- [ ] **Gửi duyệt Meta App Review (Live Mode)** nếu sau này muốn mở cho đối tác/khách hàng ngoài công ty dùng mà không cần add vào mục Tester.

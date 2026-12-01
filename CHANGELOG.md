# 📋 CHANGELOG — Marketing Admin App

> Cập nhật lần cuối: 2026-04-21

---

## ✅ Đã Hoàn Thành

### Phase 1–4 (Core App)
- Auth (NextAuth JWT), phân quyền ADMIN/USER
- Calendar — lịch nội dung theo tháng/tuần
- Posts — quản lý bài đăng
- Scripts — kịch bản video, version history
- Analytics — charts, metrics (Impressions, Clicks, Chi tiêu, ROAS)
- User Management — invite, phân quyền
- Audit Log — lịch sử hoạt động

### Phase 5 (Automation)
- Vercel cron `sync-ads` (daily) — đồng bộ dữ liệu quảng cáo
- Script version history UI + API restore

### Phase 6 (Mobile)
- Responsive layout — hamburger menu, sidebar overlay
- Mobile-friendly header

### Phase 7 (TikTok Integration)
- TikTok Marketing API — OAuth flow
- Real data sync từ TikTok API
- TikTok connection banner trên Analytics (cho admin)

### Phase 8 (Video Plan Enhancements)
- Mini dashboard thống kê theo trạng thái, người viết, mảng
- Filter Author / Category
- Color-coded dropdowns (Tiến độ, Mảng, Note)

### Phase 9 (i18n)
- Multi-language support (Tiếng Việt / English)
- Cookie-based language switching
- Vietnamese as default

---

## 🔴 TODO — UI/UX Fixes (từ audit 2026-04-21)

### HIGH PRIORITY (Làm trước)

- [x] **Fix header title** — đã fix: `DashboardShell` tự map route → tên trang tiếng Việt

- [x] **Đồng nhất ngôn ngữ sidebar** — đã đổi toàn bộ sang Tiếng Việt trong `vi.json`

### MEDIUM PRIORITY

- [x] **Video Plan — ẩn/hiện cột** — đã thêm dropdown "Cột" với checkbox từng cột, badge đếm số cột đang ẩn

- [x] **Kịch bản — cải thiện empty state** — đã thêm illustration, gradient icon, CTA "Tạo kịch bản đầu tiên"

- [ ] **Analytics — ẩn nút "Tạo mock data" với user thường**
  - Button này chỉ dành cho dev/admin
  - Ẩn nếu không phải ADMIN hoặc không phải môi trường dev

- [x] **Dashboard — lấp đầy whitespace dưới** — thêm 3 widget: Tiến độ tháng (progress bar), Deadline 7 ngày, Hoạt động gần đây + Quick access card đẹp hơn

### LOW PRIORITY

- [x] **Mobile — metric cards 2 cột** — đã fix: dashboard KPI grid dùng `grid-cols-2` trên mobile

- [x] **Calendar — cải thiện event styling** — đã tăng font chip (11px), tăng chiều cao ô (150px/200px), thêm emoji kênh vào chip, status dot lớn hơn, SidePanel card thêm category badge + shadow

- [x] **Breadcrumb navigation** — đã tạo component tự động từ pathname, tiếng Việt, tự ẩn ở trang gốc /dashboard

- [x] **Sidebar hover animation** — đã thêm `duration-150` + `hover:translate-x-0.5` smooth

---

## 💡 Ý Tưởng Tính Năng Mới (Backlog)

- [ ] Notification center (bell icon hiện tại chưa có chức năng)
- [ ] Export báo cáo PDF/Excel từ Analytics
- [ ] Dark mode toggle
- [ ] Dashboard widgets tùy chỉnh (drag & drop)
- [ ] Bulk actions trong bảng Video Plan (xóa nhiều, đổi trạng thái hàng loạt)

---

## 🔧 Technical Debt

- [ ] Chuẩn hóa error handling — một số API chưa có proper error messages
- [ ] Thêm loading skeletons cho tất cả các trang (hiện chỉ có một số)
- [ ] Unit tests cho API routes quan trọng

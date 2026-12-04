import { execSync } from "child_process";

const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || "";

if (!dbUrl || dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1")) {
  console.log("[Build] Bỏ qua prisma db push (chưa có DATABASE_URL cloud hoặc đang ở local).");
  process.exit(0);
}

console.log("[Build] Phát hiện DATABASE_URL cloud — đang tự động đồng bộ Prisma schema...");
try {
  execSync("npx prisma db push --accept-data-loss", { stdio: "inherit" });
  console.log("[Build] Đồng bộ bảng dữ liệu lên PostgreSQL cloud thành công!");
} catch (err) {
  console.error("[Build] Cảnh báo: không thể chạy prisma db push tự động:", err?.message || err);
  // Không chặn build nếu DB tạm thời chưa mở kết nối
  process.exit(0);
}

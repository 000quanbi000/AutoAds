// Script tạo mock kịch bản (scripts) + posts cho 6 mảng y tế
// Chạy: node scripts/seed-mock.mjs

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const db = new PrismaClient({ adapter });

const CATEGORIES = ["Cắt bao quy đầu", "Cắt túi mật", "Rò hậu môn", "Sỏi", "Trĩ", "Nội soi tiêu hóa"];
const CHANNELS = ["TIKTOK", "FACEBOOK", "YOUTUBE", "INSTAGRAM"];
const STATUSES = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED"];

const MOCK_SCRIPTS = [
  {
    title: "Kịch bản: Cắt bao quy đầu - Giải đáp 5 câu hỏi thường gặp",
    category: "Cắt bao quy đầu",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK (0-3s)" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Bạn đang lo lắng về phẫu thuật cắt bao quy đầu? Xem ngay 5 câu hỏi thường gặp nhất mà bác sĩ BV Bình Dân giải đáp!\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG CHÍNH (3-45s)" }] },
        { type: "paragraph", content: [{ type: "text", text: "1. Phẫu thuật có đau không? → Gây tê, không đau trong lúc mổ\n2. Bao lâu thì lành? → 7-10 ngày\n3. Chi phí bao nhiêu? → Từ 3-5 triệu\n4. Có cần nhập viện? → Phẫu thuật ngoại trú, về trong ngày\n5. Biến chứng gì? → Tỉ lệ biến chứng < 1% nếu phẫu thuật đúng kỹ thuật" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA (45-60s)" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Đặt lịch tư vấn miễn phí TẠI ĐÂY hoặc gọi hotline 0909-XXX-XXX. Link bio nhé!\"" }] },
      ],
    },
  },
  {
    title: "Kịch bản: Trĩ - Dấu hiệu nhận biết và khi nào cần phẫu thuật",
    category: "Trĩ",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK (0-3s)" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Đi vệ sinh ra máu? Đừng chủ quan! Đây là dấu hiệu bệnh trĩ cần điều trị ngay.\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG CHÍNH" }] },
        { type: "paragraph", content: [{ type: "text", text: "Trĩ độ 1-2: Điều trị nội khoa, thuốc đặt hậu môn\nTrĩ độ 3: Thắt vòng cao su\nTrĩ độ 4: Phẫu thuật cắt trĩ\nThời gian phục hồi: 1-2 tuần\nChế độ ăn sau mổ: Nhiều chất xơ, uống đủ nước" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Book ngay lịch khám với chuyên gia. Chi phí khám từ 200k. Link đặt lịch trong bio!\"" }] },
      ],
    },
  },
  {
    title: "Kịch bản: Sỏi thận - Vì sao đau dữ dội và cách điều trị không cần mổ",
    category: "Sỏi",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Đau hông lưng từng cơn, buồn nôn? Cẩn thận sỏi thận đang tấn công bạn!\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG" }] },
        { type: "paragraph", content: [{ type: "text", text: "Sỏi < 5mm: Tự ra được với nước uống nhiều\nSỏi 5-10mm: Tán sỏi ngoài cơ thể (ESWL)\nSỏi > 10mm: Tán sỏi nội soi hoặc mổ\nThời gian điều trị: 1 buổi, về nhà trong ngày" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Siêu âm kiểm tra sỏi chỉ từ 150k. Đặt lịch ngay hôm nay!\"" }] },
      ],
    },
  },
  {
    title: "Kịch bản: Nội soi tiêu hóa - Tại sao nên tầm soát ung thư định kỳ",
    category: "Nội soi tiêu hóa",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Bạn trên 40 tuổi chưa nội soi dạ dày? Đây là lý do bạn cần làm NGAY!\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG" }] },
        { type: "paragraph", content: [{ type: "text", text: "Nội soi dạ dày: Phát hiện sớm ung thư dạ dày, polyp\nNội soi đại tràng: Tầm soát ung thư đại trực tràng\nGây mê nhẹ: Không đau, 15-20 phút\nChỉ định: ≥ 40 tuổi hoặc có triệu chứng tiêu hóa" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Gói nội soi toàn diện từ 1.2 triệu. Đặt lịch hôm nay giảm 20%!\"" }] },
      ],
    },
  },
  {
    title: "Kịch bản: Rò hậu môn - Khác biệt với trĩ và cách điều trị dứt điểm",
    category: "Rò hậu môn",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Vùng hậu môn chảy dịch, đau khi ngồi? Đây KHÔNG phải trĩ - đây là rò hậu môn!\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG" }] },
        { type: "paragraph", content: [{ type: "text", text: "Rò hậu môn khác trĩ:\n- Trĩ: búi tĩnh mạch, chảy máu khi đi vệ sinh\n- Rò: đường hầm nhiễm trùng, chảy mủ/dịch liên tục\nĐiều trị: Phẫu thuật là duy nhất, thuốc chỉ tạm thời\nTỉ lệ tái phát sau mổ đúng kỹ thuật: < 5%" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Khám chuyên khoa hậu môn - trực tràng. Đặt ngay để được tư vấn!\"" }] },
      ],
    },
  },
  {
    title: "Kịch bản: Cắt túi mật - Mổ nội soi hay mổ hở? Bệnh nhân cần biết gì",
    category: "Cắt túi mật",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "HOOK" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Bác sĩ bảo cắt túi mật nhưng bạn sợ mổ? Sự thật là 95% ca mổ nội soi, về nhà ngay hôm sau!\"" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "NỘI DUNG" }] },
        { type: "paragraph", content: [{ type: "text", text: "Mổ nội soi:\n- 4 lỗ nhỏ 0.5-1cm, không vết mổ lớn\n- Xuất viện sau 1 ngày\n- Phục hồi: 3-5 ngày\nMổ hở: Chỉ khi có biến chứng nặng (< 5% ca)\nSống không có túi mật: Hoàn toàn bình thường" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "CTA" }] },
        { type: "paragraph", content: [{ type: "text", text: "\"Tư vấn miễn phí với bác sĩ ngoại khoa. Gọi hoặc nhắn tin ngay!\"" }] },
      ],
    },
  },
];

// Tạo mock posts cho tháng hiện tại và tháng trước
function randomDate(daysAgoMin, daysAgoMax) {
  const d = new Date();
  const offset = Math.floor(Math.random() * (daysAgoMax - daysAgoMin)) + daysAgoMin;
  d.setDate(d.getDate() - offset);
  d.setHours(Math.floor(Math.random() * 10) + 8, 0, 0, 0); // 8:00 - 18:00
  return d;
}

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function main() {
  console.log("🔍 Tìm admin user...");
  const adminUser = await db.user.findFirst({
    where: { role: { in: ["ADMIN", "USER"] } },
    orderBy: { createdAt: "asc" },
  });

  if (!adminUser) {
    console.error("❌ Không tìm thấy user nào. Hãy đăng nhập ứng dụng trước.");
    process.exit(1);
  }
  console.log(`✅ Dùng user: ${adminUser.name} (${adminUser.email})`);

  // 1. Tạo Scripts
  console.log("\n📄 Tạo kịch bản mock...");
  const createdScripts = [];
  for (const s of MOCK_SCRIPTS) {
    const existing = await db.script.findFirst({ where: { title: s.title } });
    if (existing) {
      console.log(`  ⏭️  Bỏ qua (đã tồn tại): ${s.title}`);
      createdScripts.push(existing);
      continue;
    }
    const script = await db.script.create({
      data: {
        title: s.title,
        content: s.content,
        authorId: adminUser.id,
      },
    });
    await db.scriptVersion.create({
      data: { scriptId: script.id, content: s.content },
    });
    createdScripts.push(script);
    console.log(`  ✅ Tạo: ${s.title}`);
  }

  // 2. Tạo Posts (30 posts trong 2 tháng)
  console.log("\n📝 Tạo bài đăng mock...");
  const topicsByCategory = {
    "Cắt bao quy đầu": ["Giải đáp thắc mắc về phẫu thuật", "Chi phí và quy trình phẫu thuật", "Phục hồi sau phẫu thuật"],
    "Cắt túi mật":     ["Mổ nội soi vs mổ hở", "Chế độ ăn sau cắt túi mật", "Sỏi túi mật - Khi nào cần mổ"],
    "Rò hậu môn":      ["Rò hậu môn khác trĩ như thế nào", "Điều trị rò hậu môn dứt điểm", "Phục hồi sau phẫu thuật"],
    "Sỏi":             ["Tán sỏi không cần mổ", "Phòng ngừa sỏi thận tái phát", "Sỏi mật và sỏi thận khác nhau thế nào"],
    "Trĩ":             ["Phân biệt trĩ 4 độ", "Điều trị trĩ tại nhà có hiệu quả không", "Thắt vòng cao su - Không đau không nghỉ làm"],
    "Nội soi tiêu hóa": ["Tầm soát ung thư dạ dày", "Nội soi có đau không", "Bao lâu nên nội soi một lần"],
  };

  let postCount = 0;
  for (const [cat, topics] of Object.entries(topicsByCategory)) {
    for (let i = 0; i < 5; i++) {
      const topic = topics[i % topics.length];
      const channel = randomItem(CHANNELS);
      const daysAgo = i < 3 ? Math.floor(Math.random() * 30) : 30 + Math.floor(Math.random() * 30);
      const scheduledAt = randomDate(daysAgo, daysAgo + 5);
      const status = scheduledAt < new Date() 
        ? randomItem(["PUBLISHED", "PUBLISHED", "SCHEDULED"]) 
        : randomItem(["DRAFT", "IN_REVIEW", "SCHEDULED"]);
      
      const relatedScript = createdScripts.find(s => s.title.includes(cat.split(" ")[0]));

      await db.post.create({
        data: {
          title: `[${cat}] ${topic} - ${channel}`,
          channel,
          scheduledAt,
          status,
          category: cat,
          topicDirection: topic,
          authorId: adminUser.id,
          scriptId: relatedScript?.id ?? null,
          notes: randomItem(["LAM_CHO_ORDER_THANG", "NGOAI_ORDER_VIET_THEM", null, null]),
          progress: status === "PUBLISHED" ? "DA_CHECK" : randomItem(["DA_ORDER", "DA_DUNG_DOI_CHECK", null]),
        },
      });
      postCount++;
    }
  }
  console.log(`  ✅ Tạo ${postCount} bài đăng`);

  console.log("\n🎉 Seed hoàn tất!");
  console.log(`   - ${createdScripts.length} kịch bản`);
  console.log(`   - ${postCount} bài đăng`);

  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  db.$disconnect();
  process.exit(1);
});

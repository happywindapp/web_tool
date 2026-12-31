// Kho 15 bài văn khấn truyền thống ngắn gọn, trang trọng (tham khảo dân gian, dữ liệu nằm trong js/i18n/).
// Các placeholder tự điền: {namAm}, {canChiNam}, {thangAm}, {ngayAm}, {canChiNgay}, {ngayDuong}, {tinChu}, {diaChi}, {nguoiGio}.
const RitualData = (() => {
  const ITEMS = [
    {
      id: "mung1",
      title: "Văn khấn Mùng 1 (Sóc nhật)",
      titleEn: "New Moon Prayer (1st Lunar Day)",
      summaryEn: "Traditional offering to local deities and ancestors on the 1st day of a lunar month.",
      checklist: ["Hương, hoa tươi, đèn nến", "Trầu cau, rượu trắng, nước sạch", "Đĩa hoa quả ngũ quả", "Bánh kẹo, tiền vàng (tùy tâm)"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chín phương trời, mười phương chư Phật, chư Phật mười phương.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy ngài Đông Trù Tư mệnh Táo phủ Thần quân, ngài Bản gia Thổ địa Long mạch Tôn thần.
Con kính lạy các cụ Tổ tiên nội ngoại, chư vị Hương linh gia tiên.

Hôm nay là ngày {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân ngày Sóc nhật đầu tháng, tín chủ con thành tâm sửa biện hương hoa, lễ vật, dâng lên trước án. Cúi xin chư vị Tôn thần và Tổ tiên nội ngoại giáng lâm trước án, chứng giám lòng thành, thụ hưởng lễ vật, phù hộ độ trì cho toàn gia chúng con thân tâm an lạc, vạn sự hanh thông, bình an cát tường.

Chúng con lễ bạc tâm thành, cúi xin được phù hộ độ trì.
Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "ram",
      title: "Văn khấn Ngày Rằm (Vọng nhật)",
      titleEn: "Full Moon Prayer (15th Lunar Day)",
      summaryEn: "Traditional prayer to household deities and ancestors on the 15th day of a lunar month.",
      checklist: ["Hương, hoa tươi, nến/đèn", "Nước sạch, trà, trầu cau", "Hoa quả tươi", "Lễ chay hoặc lễ mặn tùy gia phong"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chín phương trời, mười phương chư Phật, chư Phật mười phương.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản gia Thổ công, Thổ địa.
Con kính lạy liệt vị Tổ tiên nội ngoại họ gia tiên.

Hôm nay là ngày Rằm ({ngayAm} tháng {thangAm}) năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân ngày Vọng nhật rằm tháng {thangAm}, tín chủ con thành tâm sắm sửa hương hoa lễ vật, trà quả, kính dâng trước án. Kính mời chư vị Tôn thần cùng Gia tiên nội ngoại về chứng giám lòng thành, thụ hưởng lễ vật, độ cho gia đạo bình an, công việc thuận lợi, sức khỏe dồi dào.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "tao-quan",
      title: "Văn khấn Ông Công Ông Táo (23 tháng Chạp)",
      titleEn: "Kitchen Gods Farewell Prayer (23rd of 12th Lunar Month)",
      summaryEn: "Farewell prayer sending the Kitchen Gods to report to Heaven before Lunar New Year.",
      checklist: ["Hương, hoa tươi, trà, trầu cau", "Mâm ngũ quả, xôi gà hoặc lễ chay", "Ba bộ mũ áo hia hài Táo quân (tùy phong tục)", "Cá chép giấy hoặc cá chép sống phóng sinh đúng nơi"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy ngài Đông Trù Tư mệnh Táo phủ Thần quân.
Hôm nay là ngày 23 tháng Chạp năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Hôm nay nhân ngày Tết Táo quân, các ngài sửa soạn lên chầu Thượng đế, tín chủ con thành tâm sửa biện hương hoa lễ vật, kính dâng trước án để tiễn đưa chư vị Tôn thần.
Cúi xin các ngài tâu bày những việc lành trong năm qua, lượng thứ bỏ qua những điều sơ sót; phù hộ độ trì cho toàn gia chúng con sang năm mới bình an, ấm no, hòa thuận và gặp nhiều may mắn.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "giao-thua-ngoai",
      title: "Văn khấn Giao thừa ngoài trời (Trừ tịch)",
      titleEn: "New Year's Eve Outdoor Prayer",
      summaryEn: "Midnight outdoor offering welcoming the incoming year's ruling deities.",
      checklist: ["Bàn lễ đặt ngoài sân/ban công sạch sẽ", "Hương, hoa tươi, đèn nến", "Gà luộc hoặc xôi chè/bánh chưng", "Trầu cau, rượu, trà, hoa quả"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Đức Đương lai hạ sinh Di Lặc Tôn Phật.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy ngài Cựu niên Đương cai Hành khiển cùng chư vị Tôn thần năm cũ.
Con kính lạy ngài Tân niên Đương cai Hành khiển năm {canChiNam} cùng chư vị Tôn thần.

Nay là phút giao thừa chuyển năm cũ sang năm mới {canChiNam} ({namAm} âm lịch), ngày {ngayDuong} dương lịch.
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Phút giao thừa thiêng liêng đã tới, chúng con thành tâm kính tiễn ngài Cựu niên, cung nghênh ngài Tân niên giáng lâm cai quản. Cúi xin chư vị chứng giám lòng thành, ban cho toàn gia một năm mới an khang, thịnh vượng, sức khỏe bền lâu, vạn sự cát lành.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "giao-thua-trong",
      title: "Văn khấn Giao thừa trong nhà (Gia tiên)",
      titleEn: "New Year's Eve Indoor Ancestor Prayer",
      summaryEn: "Midnight indoor prayer inviting ancestors to celebrate Tet with the family.",
      checklist: ["Bàn thờ gia tiên dọn sạch, thay nước và hoa", "Mâm ngũ quả, bánh chưng/bánh tét", "Hương, nến, trầu cau, rượu, trà", "Mâm cỗ mặn hoặc chay tùy gia phong"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản gia Thổ công, Táo quân, Long mạch Tôn thần.
Con kính lạy Cao tằng Tổ khảo, Cao tằng Tổ tỷ, chư vị Tiên linh nội ngoại gia tiên.

Nay là thời khắc Giao thừa, bước sang năm mới {canChiNam} ({namAm} âm lịch), ngày {ngayDuong} dương lịch.
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Kính mời chư vị Tôn thần cùng liệt vị Tổ tiên nội ngoại giáng lâm trước án, thụ hưởng hương hoa lễ vật, sum vầy cùng con cháu đón năm mới. Cúi xin Tổ tiên phù hộ độ trì cho con cháu bốn mùa bình an, học hành tấn tới, làm ăn phát đạt, gia đình hòa thuận.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "tet-m1",
      title: "Văn khấn Mùng 1 Tết Nguyên Đán",
      titleEn: "Lunar New Year Day 1 Prayer",
      summaryEn: "Morning offering on the 1st day of Tet to deities and ancestors.",
      checklist: ["Hương, hoa tươi, đèn nến", "Bánh chưng/bánh tét, dưa hành/củ kiệu", "Mâm ngũ quả, mứt Tết, trà thơm", "Trầu cau, rượu trắng, nước sạch"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chín phương trời, mười phương chư Phật.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản gia Đông Trù Tư mệnh Táo phủ Thần quân, ngài Bản gia Thổ địa.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày Mùng 1 tháng Giêng năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân ngày đầu xuân năm mới, toàn gia chúng con thành tâm kính dâng hương hoa trà quả, mâm lễ ngày Tết trước án. Cúi xin chư vị Tôn thần và Gia tiên chứng giám lòng thành, ban phước lành cho gia đình năm {canChiNam} mạnh khỏe, bình an, tài lộc dồi dào, vạn sự như ý.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "hoa-vang",
      title: "Văn khấn Lễ Hóa vàng (Tạ năm mới)",
      titleEn: "Tet Closing Prayer (Hoa Vang)",
      summaryEn: "Prayer concluding the Lunar New Year celebration and thanking ancestors.",
      checklist: ["Hương, hoa tươi, đèn nến", "Mâm cỗ mặn hoặc chay, bánh chưng", "Trầu cau, rượu, trà, ngũ quả", "Lễ giấy tượng trưng (hóa gọn an toàn)"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Kỳ nghỉ Tết nguyên đán đã mãn, nay tín chủ con thành tâm sửa biện lễ bạc kính dâng, xin phép làm lễ Hóa vàng tạ năm mới, kính tiễn chư vị Tiên linh trở về cõi âm. Cúi xin chư vị tiếp tục chở che, phù hộ cho con cháu một năm mới hanh thông, bình an, thịnh vượng.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "ram-thang-gieng",
      title: "Văn khấn Tết Nguyên Tiêu (Rằm tháng Giêng)",
      titleEn: "First Full Moon Prayer (Lantern Festival)",
      summaryEn: "Traditional prayer on the 15th day of the 1st lunar month for peace all year.",
      checklist: ["Hương, hoa tươi, đèn nến", "Hoa quả, chè trôi nước/bánh trôi", "Trầu cau, nước sạch, trà", "Lễ chay hoặc mặn tùy gia phong"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chín phương trời, mười phương chư Phật.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản gia Thổ công, Thổ địa.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày Rằm tháng Giêng (Tết Nguyên Tiêu) năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân tiết Thượng nguyên rằm đầu năm, tín chủ con thành tâm kính dâng hương hoa trà quả, cúi xin chư Phật, chư vị Tôn thần và Gia tiên chứng giám, phù hộ cho gia đình cả năm bình an, khỏe mạnh, làm ăn phát đạt, tâm sáng chí bền.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "thanh-minh",
      title: "Văn khấn Tiết Thanh minh (Tảo mộ / Tại gia)",
      titleEn: "Qingming (Tomb Sweeping) Prayer",
      summaryEn: "Respectful remembrance prayer for ancestors during the Thanh Minh solar term.",
      checklist: ["Hương, hoa tươi (hoa cúc vàng/trắng)", "Trầu cau, rượu, nước sạch, trà", "Hoa quả, xôi gà hoặc bánh trái", "Dụng cụ dọn dẹp sạch cỏ quanh mộ"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chư vị Tôn thần cai quản khu vực bản thổ.
Con kính lạy Hương linh Cao tằng Tổ khảo, Cao tằng Tổ tỷ, các bậc Tiên linh nội ngoại.

Hôm nay là ngày {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch), nhân tiết Thanh minh.
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Con cháu chúng con thành tâm sắm sửa hương hoa lễ vật, hướng về tiên tổ bày tỏ lòng thành kính và tri ân công đức sinh thành dưỡng dục. Cúi xin chư vị Tôn thần hộ trì, cho hương linh Tổ tiên an nghỉ thanh thản, phù hộ con cháu hiếu thuận, bình an, mạnh khỏe.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "doan-ngo",
      title: "Văn khấn Tết Đoan Ngọ (5/5 âm lịch)",
      titleEn: "Doan Ngo Festival Prayer (5/5 Lunar)",
      summaryEn: "Mid-year offering on the 5th day of the 5th lunar month.",
      checklist: ["Hương, hoa tươi, nước sạch", "Cơm rượu nếp, bánh ú tro", "Hoa quả theo mùa (vải, mận, dưa hấu)", "Trà thơm, trầu cau"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày mùng 5 tháng 5 năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch), nhân tiết Đoan Ngọ giữa năm.
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Chúng con thành tâm sửa biện cơm rượu, trái cây mùa hạ, hương hoa trà quả dâng lên trước án. Cúi xin chư vị Tôn thần và Gia tiên chứng giám, phù hộ cho toàn gia xua tan bệnh tật, tiêu trừ phiền não, bình an mạnh khỏe trong nửa năm sắp tới.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "vu-lan",
      title: "Văn khấn Lễ Vu Lan (Rằm tháng Bảy)",
      titleEn: "Vu Lan Festival Prayer (15/7 Lunar)",
      summaryEn: "Filial piety prayer honoring parents and ancestors on the 15th of the 7th lunar month.",
      checklist: ["Hương, hoa tươi, đèn nến", "Lễ chay (xôi chè, ngũ quả, bánh trái)", "Nước sạch, trà thơm", "Cúng gia tiên riêng và thí thực ngoài trời (tùy tục)"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy chín phương trời, mười phương chư Phật, chư vị Bồ tát.
Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày Rằm tháng Bảy (mùa Vu Lan báo hiếu) năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân mùa Vu Lan thắng hội, con cháu chúng con thành tâm sắm sửa hương hoa lễ vật, tưởng nhớ công ơn cha mẹ, tổ tiên nhiều đời. Kính nguyện mười phương chư Phật gia hộ cho cha mẹ hiện tiền tăng long phước thọ, cửu huyền thất tổ siêu sinh cõi lành; gia đạo bình an, hiếu thuận.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "trung-thu",
      title: "Văn khấn Tết Trung Thu (15/8 âm lịch)",
      titleEn: "Mid-Autumn Festival Prayer (15/8 Lunar)",
      summaryEn: "Autumn harvest and family reunion prayer on the 15th day of the 8th lunar month.",
      checklist: ["Hương, hoa tươi, đèn nến", "Bánh nướng, bánh dẻo", "Mâm ngũ quả mùa thu (bưởi, hồng, na, chuối…)", "Trà thơm, cốm (nếu có)"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày Rằm tháng Tám (Tết Trung Thu) năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Nhân tiết thu tròn trăng, gia đình chúng con thành tâm dâng bánh trái mùa thu, hương hoa trà quả trước án. Cúi xin chư vị chứng giám, phù hộ cho gia đình đoàn viên ấm áp, trẻ nhỏ chăm ngoan khỏe mạnh, người lớn bình an thuận lợi.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "gio",
      title: "Văn khấn Ngày Giỗ (Gia tiên)",
      titleEn: "Memorial Day (Death Anniversary) Prayer",
      summaryEn: "Family prayer honoring a departed loved one on their lunar anniversary.",
      checklist: ["Bàn thờ lau dọn sạch sẽ, thay nước", "Hương, hoa tươi, đèn nến", "Mâm cơm giỗ hợp khẩu vị người đã khuất", "Trầu cau, rượu trắng, trà, hoa quả"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.
Kính thưa Hương linh: {nguoiGio}.

Hôm nay là ngày {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch), đúng ngày kỵ nhật (ngày giỗ) của {nguoiGio}.
Tín chủ con là: {tinChu}
Ngụ tại: {diaChi}

Toàn thể con cháu thành tâm sắm sửa hương hoa trà quả, mâm cơm đạm bạc kính dâng trước linh vị. Kính mời Hương linh {nguoiGio} cùng chư vị Tổ tiên nội ngoại giáng lâm trước án, chứng giám lòng thành, thụ hưởng lễ vật. Con cháu nguyện ghi nhớ công đức, giữ gìn gia phong và luôn cầu chúc Hương linh an yên siêu thoát, phù hộ gia đạo bình an.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "nhap-trach",
      title: "Văn khấn Lễ Nhập trạch (Về nhà mới)",
      titleEn: "Housewarming (Moving-In) Prayer",
      summaryEn: "Prayer reporting to local deities and welcoming ancestors into a new home.",
      checklist: ["Hương, hoa tươi, đèn nến", "Mâm ngũ quả, trầu cau, rượu, trà, gạo, muối", "Bếp đun ấm nước sôi pha trà tượng trưng khai hỏa", "Mâm lễ mặn hoặc chay"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản gia Thổ địa, Long mạch, Táo phủ Thần quân cai quản xứ này.
Con kính lạy liệt vị Tổ tiên nội ngoại gia tiên.

Hôm nay là ngày lành {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Chuyển về cư ngụ tại ngôi nhà mới: {diaChi}

Chúng con thành tâm sắm sửa hương hoa lễ vật, xin phép chư vị Tôn thần cho gia đình được nhập trạch, khai bếp đón sinh khí, an cư lạc nghiệp; đồng thời kính rước chư vị Gia tiên về an tọa nơi bàn thờ mới. Cúi xin độ trì cho gia chủ vạn sự bình an, tài lộc hưng thịnh, con cháu hòa thuận.

Nam mô A Di Đà Phật! (3 lần)`,
    },
    {
      id: "khai-truong",
      title: "Văn khấn Lễ Khai trương / Mở đầu công việc",
      titleEn: "Grand Opening / Business Launch Prayer",
      summaryEn: "Prayer wishing smooth operations and prosperity for a new business or project.",
      checklist: ["Hương, hoa tươi (đồng tiền, cúc, ly…)", "Mâm ngũ quả, trầu cau, rượu, trà", "Xôi chè, bánh kẹo (hoặc lễ mặn tùy quy mô)", "Giữ không gian gọn gàng, sáng sủa"],
      body: `Nam mô A Di Đà Phật! (3 lần)

Con kính lạy Hoàng Thiên Hậu Thổ chư vị Tôn thần, ngài Bản cảnh Thành hoàng, ngài Bản xứ Thổ địa, ngài Tài thần, ngài Đông Trù Tư mệnh Táo phủ Thần quân.

Hôm nay là ngày {ngayAm} tháng {thangAm} năm {canChiNam} ({namAm} âm lịch), tức ngày {canChiNgay} ({ngayDuong} dương lịch).
Tín chủ con là: {tinChu}
Tại địa điểm: {diaChi}

Nhân ngày lành tháng tốt, tín chủ con thành tâm kính dâng hương hoa lễ vật, làm lễ khai trương mở đầu công việc/cửa hàng. Cúi xin chư vị Tôn thần chứng giám lòng thành, phù hộ cho việc làm ăn thuận buồm xuôi gió, khách hàng quý mến, đối tác bền lâu, chữ tín vẹn toàn, tài lộc hưng vượng.

Nam mô A Di Đà Phật! (3 lần)`,
    },
  ];
  return { ITEMS };
})();

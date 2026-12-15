/* ============================================================
   MẪU LỜI CHÚC & LỜI CẢM ƠN
   File này là nơi bạn thêm, sửa, xóa các mẫu soạn sẵn.

   CÁCH SỬA
   - Mỗi mẫu là một dòng nằm trong dấu nháy kép "..." và kết thúc bằng dấu phẩy.
   - Dùng {n} ở chỗ muốn chèn tên người quyên góp. Ví dụ: "Chúc {n} thật nhiều niềm vui!"
   - Muốn thêm mẫu: chép một dòng, sửa nội dung rồi dán thêm bên dưới.
   - Muốn xóa mẫu: xóa cả dòng đó.
   - Trong nội dung không dùng dấu nháy kép ". Cần trích dẫn thì dùng dấu nháy đơn ' hoặc “ ”.
   - Sửa xong lưu file, chạy: git add . && git commit -m "mau loi chuc" && git push

   MẪU ĐƯỢC DÙNG Ở ĐÂU
   - MAU_LOI_CHUC: gợi ý sẵn trong ô “Điều ước / lời chúc” của form (nút 🎲 Đổi mẫu
     sẽ chọn ngẫu nhiên mẫu khác). Khi người dùng để trống lời chúc, thẻ quả cầu
     và hộp quà tự chọn một mẫu trong danh sách này.
   - MAU_LOI_CAM_ON: dùng khi thẻ chưa có lời cảm ơn riêng.
   ============================================================ */

window.MAU_LOI_CHUC = [
  "Chúc {n} một mùa Giáng Sinh ấm áp, an lành và ngập tràn niềm vui bên người thân yêu!",
  "Mong những điều tốt đẹp nhất sẽ đến với {n} trong dịp Noel và suốt năm mới!",
  "Chúc {n} luôn mạnh khỏe, hạnh phúc và may mắn. Merry Christmas! 🎅",
  "Giáng Sinh vui vẻ! Chúc {n} và gia đình một năm mới bình an, thịnh vượng.",
  "Chúc {n} có một đêm Noel thật lung linh, nhận được thật nhiều yêu thương!",
  "Cầu mong mọi điều ước của {n} đều trở thành hiện thực trong năm mới. 🌟",
  "Chúc {n} luôn tràn đầy năng lượng, nụ cười không bao giờ tắt!",
  "Giáng Sinh này, chúc {n} bình yên, đủ đầy và luôn được bao bọc bởi những người thương yêu.",
  "Chúc {n} công việc thuận lợi, sức khỏe dồi dào và gia đình luôn quây quần hạnh phúc.",
  "Gửi {n} ngàn lời chúc ấm áp từ trái tim. Merry Christmas và Happy New Year! 🎄",
  "Chúc {n} một mùa lễ hội rộn ràng, mỗi ngày đều là một món quà.",
  "Mong {n} luôn tìm thấy niềm vui trong những điều giản dị và được yêu thương thật nhiều.",
  "Chúc {n} và những người thân yêu một Giáng Sinh đầm ấm, một năm mới an khang.",
  "Cảm ơn {n} đã thắp lên ánh sáng yêu thương. Chúc bạn luôn rạng rỡ và hạnh phúc! ✨"
];

window.MAU_LOI_CAM_ON = [
  "Chân thành cảm ơn {n} đã chung tay sẻ chia yêu thương. Tấm lòng của bạn thắp sáng mùa đông này!",
  "Thay mặt mọi người, xin gửi lời cảm ơn sâu sắc đến {n} vì sự đóng góp quý báu.",
  "Cảm ơn {n} rất nhiều! Mỗi sự sẻ chia của bạn là một món quà ý nghĩa cho mùa Giáng Sinh này.",
  "Tấm lòng của {n} đã làm cho cây thông thêm lung linh. Xin cảm ơn bạn!",
  "Xin cảm ơn {n} đã đồng hành cùng chương trình. Sự giúp đỡ của bạn thật đáng trân trọng.",
  "Ban tổ chức xin gửi lời tri ân đến {n}. Cảm ơn bạn đã góp một điều ước đẹp.",
  "{n} ơi, cảm ơn bạn đã lan tỏa yêu thương. Chúc bạn luôn bình an và hạnh phúc!",
  "Một món quà nhỏ từ {n}, một niềm vui lớn cho mọi người. Xin cảm ơn bạn thật nhiều!"
];
# Spec Việt hóa — \<game và phiên bản>

## Khảo sát

- **Engine game** — \<tên engine, phiên bản và nơi game nạp chữ>
- **Môi trường chạy desktop** — \<runtime hoặc nền tảng chạy, phiên bản nếu có và đường dẫn bản cài>
- **Nguyên văn dùng để dịch** — \<ngôn ngữ và bằng chứng>
- **Ngôn ngữ game đã có** — \<các lựa chọn và chất lượng nguồn tham chiếu nếu ảnh hưởng bản dịch>
- **Phạm vi** — \<thoại, UI, phụ đề, ảnh hoặc nhóm khác. Ghi phần ngoài phạm vi hoặc chưa kiểm kê>

## Độ khả thi và ô ngôn ngữ

- **Đánh giá** — \<khả thi, cần xác minh hoặc đang vướng. Nêu bằng chứng ngắn về trích xuất, dựng lại, font hoặc giới hạn engine>
- **Cách đưa tiếng Việt vào game** — \<thêm ô Tiếng Việt, thay ô nào, hoặc cần thử thêm>
- **Lý do và ảnh hưởng** — \<game hỗ trợ thêm ô đến đâu, ngôn ngữ nào bị thay, ảnh hưởng UI và lưu/tải cần kiểm tra>

## Các nội dung cần người dùng quyết định

Ghi từ một câu hỏi trở lên. Với mỗi câu, giải thích vì sao cần quyết định, đưa ít nhất hai lựa chọn có ký hiệu a, b, c… và gắn nhãn `[recommend]` cho phương án được đề xuất, kèm lý do ngắn. Điều chỉnh đề xuất theo từng game và ghi riêng lựa chọn do người dùng duyệt. Thêm câu hỏi theo phạm vi của game.

### Có thêm tùy chọn Tiếng Việt vào Preferences không?

- **Vì sao cần quyết định** — Việc thêm tùy chọn thay đổi giao diện. Nếu được duyệt, người chơi có thể tự chọn Tiếng Việt trong Preferences. Ghi cơ chế kích hoạt đề xuất trong mục ô ngôn ngữ.
- **a. Có** `[recommend]` — Thêm tùy chọn Tiếng Việt vào Preferences theo cách đã mô tả trong spec để người chơi có thể tự chuyển ngôn ngữ.
- **b. Không** — Giữ Preferences hiện tại. Nếu cần cách kích hoạt khác, trình phương án đó để người dùng duyệt.
- **Lựa chọn đã duyệt** — \<chờ người dùng chọn>

### Có cho phép agent playtest sau khi dịch xong toàn bộ phạm vi đã duyệt không?

- **Vì sao cần quyết định** — Playtest mở game trên bản sao để xác minh hiển thị và hành vi thực tế. Kiểm tra tĩnh và đóng gói vẫn thực hiện được nếu chọn Không.
- **a. Có** `[recommend]` — Agent được playtest trên bản sao sau khi kiểm kê đủ và dịch xong toàn bộ nội dung trong phạm vi đã duyệt để kiểm tra hiển thị và hành vi trong game.
- **b. Không** — Agent thực hiện QA tĩnh, kiểm tra gói và ghi nhận rằng playtest chưa được thực hiện.
- **Lựa chọn đã duyệt** — \<chờ người dùng chọn>

# Spec Việt hóa — \<game và phiên bản>

## Khảo sát

- **Engine game** — \<tên và phiên bản engine>
- **Môi trường** — \<hệ điều hành hoặc nền tảng đã xác định>
- **Nguyên văn dùng để dịch** — \<ngôn ngữ nguồn>
- **Ngôn ngữ game đã có** — \<liệt kê locale. Với bản tham chiếu đã khảo sát, ghi tỷ lệ có đối chiếu và tỷ lệ đạt trong mẫu đã rà, kèm số dòng, cảnh và một ví dụ nếu có nhận xét đáng chú ý. Ghi chưa đánh giá nếu thiếu dữ liệu>
- **Phạm vi** — Đã trích **\<tổng số> mục**. \<nêu ngắn cách tính các cột nếu cần>

| Nguồn | Mục thoại và lời dẫn | Khóa chuỗi |
| --- | ---: | ---: |
| \<chương, phần hoặc tệp nguồn> | \<số> | \<số> |
| \<nhóm UI, tên nhân vật hoặc dữ liệu khác> | \<số> | \<số> |
| **Tổng** | **\<số>** | **\<số>** |

\<Điều chỉnh nhóm và cột theo dữ liệu game. Ghi dưới bảng phần ngoài phạm vi hoặc chưa kiểm kê, như chữ động, UI ngoài template, phụ đề, chữ trong ảnh hoặc video.>

## Độ khả thi và ô ngôn ngữ

- **Đánh giá**: **\<Khả thi / Cần xác minh / Đang vướng>** \<đường trích xuất và nạp bản dịch, bằng chứng ngắn và giới hạn engine đã gặp>
  - \<Kết quả kiểm tra glyph tiếng Việt của font gốc hoặc font dùng ở locale khác. Nêu font nên giữ hoặc dự kiến dùng và lý do.>
- **Ảnh hưởng**: \<đề xuất thêm locale hay dùng lại một locale, ngôn ngữ bị thay nếu có, thay đổi giao diện và hành vi chọn ngôn ngữ. Nêu những gì cần kiểm tra về đổi ngôn ngữ, khởi động lại và lưu/tải nếu playtest được duyệt.>

## Các nội dung cần quyết định

Ghi từ một câu hỏi trở lên. Đánh số câu hỏi và dùng tiêu đề ngắn. Với mỗi câu, giải thích lý do, đưa ít nhất hai lựa chọn có ký hiệu a, b, c… và gắn nhãn `[recommend]` cho phương án được đề xuất, kèm lý do ngắn. Điều chỉnh đề xuất theo game và ghi riêng lựa chọn do người dùng duyệt. Bỏ dòng hướng dẫn này trong spec đã điền.

### 1. Thêm tùy chọn Tiếng Việt vào Preferences (hoặc setting)?

- **Lý do:** \<game có mục chọn ngôn ngữ ở đâu, việc thêm lựa chọn sẽ đổi giao diện thế nào>
- **a. Có** `[recommend]` \<nêu vị trí sẽ thêm tùy chọn và cách người chơi bật hoặc đổi ngôn ngữ>
- **b. Không** Giữ giao diện cài đặt hiện tại. \<nêu cách bật tiếng Việt khả thi cho game này. Nếu dùng lại một locale, ghi rõ chọn mục nào để thấy tiếng Việt và bản dịch gốc nào sẽ bị thay. Nếu chưa có phương án đã xác minh, ghi điểm cần làm rõ.>
- **Lựa chọn đã duyệt**: \<chờ người dùng chọn>

### 2. Cho phép playtest sau khi dịch xong toàn bộ phạm vi đã duyệt?

- **Lý do:** \<nêu các hành vi cần xác minh trên bản sao game>
- **a. Có** `[recommend]` Agent được playtest trên bản sao sau khi kiểm kê đủ và dịch xong toàn bộ nội dung trong phạm vi đã duyệt.
- **b. Không** Agent thực hiện QA tĩnh, kiểm tra gói và ghi nhận rằng playtest chưa được thực hiện.
- **Lựa chọn đã duyệt**: \<chờ người dùng chọn>

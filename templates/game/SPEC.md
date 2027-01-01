# SPEC Việt hóa — {{game}} · {{version}}

## 1. Tổng quan game

| Thuộc tính | Kết quả khảo sát |
| --- | --- |
| Engine và phiên bản | {{engine}} |
| Môi trường | {{platform}} |
| Thể loại | {{genre}} |
| Bối cảnh | {{setting}} |
| Tóm tắt cốt truyện | {{story}} |
| Đặc điểm hội thoại và phân nhánh | {{dialogue}} |
| Độ phức tạp ngôn ngữ | {{complexity}} |
| Ngôn ngữ nguồn và lý do chọn | {{source}} |
| Các ngôn ngữ hiện có | {{locales}} |

## 2. Phạm vi và dữ liệu cần dịch

### 2.1. Kiểm kê văn bản

| Loại nội dung | Số mục | Trạng thái |
| --- | ---: | --- |
{{inventory}}
| **Tổng trong corpus** | **{{total}}** | Theo ID có nguyên văn |

| Chỉ số | Kết quả |
| --- | --- |
| Ký tự nguồn | {{characters}} |
| Lượt lặp sau lần đầu | {{duplicates}} |
| Mục có biến hoặc thẻ được nhận diện | {{tokens}} |
| Mã người nói và cảnh | {{speakers}} |
| Có sẵn / còn thiếu trong cột vi | {{coverage}} |
| Phạm vi đề xuất | {{scope}} |
| Chưa kiểm kê hoặc ngoài phạm vi | {{excluded}} |

### 2.2. Đánh giá bản dịch có sẵn

| Tiêu chí | Kết quả và bằng chứng |
| --- | --- |
| Bản tham chiếu và độ phủ | {{reference}} |
| Số dòng, cảnh và tỷ lệ đạt trong mẫu | {{sample}} |
| Độ chính xác và độ tự nhiên | {{accuracy}} |
| Xưng hô và thuật ngữ | {{consistency}} |
| Lỗi kỹ thuật | {{defects}} |
| Khả năng tái sử dụng và phương án | {{strategy}} |

## 3. Đánh giá kỹ thuật

### 3.1. Khả thi và ô ngôn ngữ

| Hạng mục | Kết quả và phương án |
| --- | --- |
| Độ khả thi và giới hạn | {{feasibility}} |
| Trích xuất, ghi lại và bằng chứng đọc lại | {{roundtrip}} |
| Đường nạp và ô ngôn ngữ | {{locale}} |
| Font và độ phủ dấu tiếng Việt | {{font}} |
| Ảnh hưởng đến UI, ngôn ngữ khác, khởi động lại và lưu/tải | {{impact}} |
| Hành vi cần kiểm tra trên bản sao | {{runtime}} |

### 3.2. Rủi ro

| Rủi ro | Mức độ | Cách xử lý |
| --- | --- | --- |
{{risks}}

## 4. Định hướng bản dịch

| Nhóm | Quy ước đề xuất |
| --- | --- |
| Văn phong | {{pref.style}} |
| Tên nhân vật, biệt danh và chức danh | {{pref.names}} |
| Địa danh, quốc gia và châu lục | {{pref.places}} |
| Tổ chức, phe phái và chủng tộc | {{pref.factions}} |
| Gameplay, vật phẩm, kỹ năng và nhiệm vụ | {{pref.gameplay}} |
| Xưng hô và vai tùy chỉnh | {{pref.address}} |
| Kính ngữ và hậu tố | {{pref.honorifics}} |
| Sắc thái ngôn ngữ | {{pref.tone}} |
| Quy ước khác | {{pref.conventions}} |
| Bản dịch cũ | {{pref.reuse}} |
| Ví dụ và ngoại lệ của game | {{examples}} |

Lựa chọn đã duyệt ở mục 6 được ưu tiên nếu khác với đề xuất.

## 5. Kế hoạch kiểm soát chất lượng

### 5.1. Mức hiệu đính

**Mức áp dụng** — {{level}}

| Công việc | Cơ bản | Tiêu chuẩn | Chuyên sâu |
| --- | :---: | :---: | :---: |
| Dịch theo ngữ cảnh, rà kỹ thuật, thuật ngữ và xưng hô | Có | Có | Có |
| Đọc lại toàn bộ theo cảnh, đối chiếu nhánh và kiểm tra hồi quy | — | Có | Có |
| Rà độc lập các mục rủi ro | — | Có | Có |
| Đọc độc lập toàn bộ lần hai và biên tập sâu | — | — | Có |

### 5.2. Tiêu chí nghiệm thu

- Dịch đủ ID trong phạm vi đã duyệt và ghi rõ phần chưa thể xác minh.
- Xử lý lỗi kỹ thuật, kiểm tra thuật ngữ đã khóa, giải quyết vấn đề xưng hô hoặc ghi ngoại lệ có bằng chứng.
- Hoàn thành mức hiệu đính đã chọn, báo cáo riêng từng lớp chất lượng và đọc lại gói đầu ra.
- Chỉ playtest trên bản sao khi đã dịch đủ phạm vi và được duyệt. Cài đặt theo lựa chọn riêng ở mục 6.
- Nếu được duyệt cài đặt, đóng game, sao lưu và xác minh các tệp cần thay trước khi cài, sau đó kiểm tra tệp đã cài và ghi cách khôi phục. Phát hành cần yêu cầu riêng.

## 6. Các quyết định cần người dùng duyệt

**Trạng thái** — {{status}}

{{questions}}

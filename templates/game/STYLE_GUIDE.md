# Cẩm nang Việt hóa

Trạng thái — Cần nghiên cứu trước khi dịch.

## Bối cảnh và giọng văn

Ghi thể loại, thời đại, giọng kể, mức độ trang trọng và cách xử lý hài hước/chửi thề theo bản gốc.

## Xưng hô

Ghi quy ước chung ở đây. Tra `relationships.md` để lấy xưng hô theo cặp và theo cảnh. Khi thiếu bằng chứng về giới tính hoặc quan hệ, dùng tên, chức danh hoặc lược chủ ngữ. Ghi câu cần xác minh vào `followups.md`.

## Tên và thuật ngữ

Tra `glossary <project>` trước khi dịch. Ghi lựa chọn riêng của game trong `glossary.tsv` để ưu tiên hơn quy ước engine và từ điển chung. Dùng `match=label` cho nhãn UI, `match=phrase` cho thuật ngữ trong câu. Ưu tiên động từ ngắn cho nút, danh từ cho màn hình và viết hoa đầu câu. Ghi rõ mục nào giữ nguyên, dịch nghĩa hoặc phiên âm. Dùng `chúng ta` khi bao gồm người nghe và `chúng tôi` khi không bao gồm người nghe. Tách giọng thoại, tài liệu và UI.

## Kỹ thuật

Giữ đúng ID, biến, mã điều khiển, thẻ, mốc phụ đề và xuống dòng theo qa.json. Trong JSONL, xuống dòng thật ghi bằng escape JSON `\n`; chuỗi hai ký tự backslash+n ghi `\\n`. Thêm mã riêng của engine vào qa.json hoặc trường tokens của dòng nguồn trước lô thử.

## Ví dụ từ game

Ghi câu gốc, bản dịch đã duyệt, ngữ cảnh và lý do để các lô sau làm theo.

## Quyết định bổ sung

| Ngày | Quyết định | ID/cảnh liên quan | Lý do |
| --- | --- | --- | --- |

## Biên tập tiếng Việt

Đọc riêng lời Việt theo cảnh rồi so lại với nguồn. Xác định ý định, thành ngữ, chủ thể, đối tượng, phủ định và hàm ý. Đảo trật tự hoặc lược đại từ lặp nếu câu vẫn rõ nghĩa. Phân biệt lời kể, độc thoại, đối thoại, hướng dẫn và nhãn giao diện. Ghi các mẫu dịch sát chữ cần tránh cùng ví dụ đã duyệt.

Phân biệt tên riêng với danh từ chung, biệt danh với nghề nghiệp. Ghi biến thể, cách dịch cấm, trường hợp xét ngữ cảnh, bằng chứng và quyết định đã chốt vào `glossary.tsv`. Đối chiếu cả tên hiển thị, bản đồ, lựa chọn, nhật ký, thư viện, vật phẩm và thành tựu.

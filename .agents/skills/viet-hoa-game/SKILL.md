---
name: viet-hoa-game
description: Việt hóa game từ ngôn ngữ khác sang tiếng Việt, biên tập bản dịch hoặc tiếp tục các lô dịch trong ViLocalization. Dùng khi làm việc với corpus, xưng hô, thuật ngữ, QA và đóng gói bản dịch game; không dùng cho dịch văn bản ngoài game.
---

# Việt hóa game

Các đường dẫn dưới đây tính từ root repository, ba cấp trên thư mục skill này.
Đọc [workflow](../../../docs/workflow.md) khi bắt đầu một game hoặc cần hợp đồng corpus/lệnh.
Khi chọn engine/công cụ, đọc [engine routing](references/engine-routing.md).
Khi kiểm kê, thử đường nạp chữ, rà bản dịch, fitting hoặc bàn giao, đọc mục tương ứng
trong [các mốc kiểm chứng bản dịch](references/translation-workflow.md).

Codex dịch và biên tập trực tiếp từ nguyên văn. Dùng công cụ cho trích xuất, chia lô,
QA và đóng gói. Chỉ dùng model hoặc dịch vụ dịch khác khi người dùng yêu cầu hoặc
chấp thuận rõ ràng, kể cả khi chạy cục bộ.

1. Xác định game, phiên bản, ngôn ngữ nguồn, engine, thư mục text và phạm vi.
   Lập hoặc cập nhật `SPEC.md` theo [mẫu spec](../../../templates/game/SPEC.md)
   khi bắt đầu game, mở rộng phạm vi hoặc đổi cách đưa tiếng Việt vào game.
   Khi tiếp tục, dùng project hiện có, đọc mốc trong `PROGRESS.md` và chạy `status`
   để vào đúng lô. Tra `ENGINE.md` khi cần đối chiếu nguồn hoặc lệnh writer.
2. Trích xuất bằng adapter phù hợp. Giữ source bytes, hash và ID theo vị trí xuất hiện.
   Chứng minh identity round trip trước khi dịch. Adapter flat JSON có sẵn chỉ xử lý
   object UTF-8 với mọi value là string. Với định dạng khác, đọc mục adapter trong workflow.
   Chia lô theo cảnh và loại text. Khi reader riêng tìm thêm chữ đã xác minh,
   dùng `append-batch` theo workflow. Gửi spec mới hoặc cập nhật cùng
   `dialogue.source.txt` từ `export-dialogue` nếu có thoại. Ghi phần nguồn chưa xuất
   được nếu có. Chờ người dùng duyệt spec rõ ràng trước khi dịch thử hoặc ghi bản
   dịch vào `E/`. Khi tiếp tục đúng phạm vi đã duyệt, dùng lại quyết định đó.
3. Nghiên cứu corpus và nguồn đáng tin, ghi research_story.md và character_bible.md.
   Bằng chứng trong game ưu tiên hơn tóm tắt web. Tách xác nhận, suy luận và chưa rõ.
   Ghi quan hệ và xưng hô theo cặp vào `relationships.md`. Ghi quy ước chung vào
   STYLE_GUIDE.md và thuật ngữ vào glossary.tsv.
   Giữ danh tính/giới tính chưa rõ là unknown, dùng tên/chức danh hoặc lược chủ ngữ khi thích hợp.
4. Dịch thử một cảnh và UI có biến hoặc mã nếu có.
   Chỉ dịch hàng loạt từ một đường nạp chữ sau khi bản thử qua đọc ngược và hoàn tất
   [kiểm font của đường đó](references/translation-workflow.md#kiểm-font-trước-khi-dịch-hàng-loạt).
   Đọc nguyên văn từ `B/<lô>.txt`. Khi cần thêm ngữ cảnh, tra `corpus.jsonl` theo ID
   hoặc theo cảnh, gồm phần liền kề nếu cảnh bị chia lô.
   Nạp cẩm nang, hồ sơ, `relationships.md` và glossary ở phần liên quan đến lô.
   Đọc lại khi đổi tuyến nhân vật hoặc khi hướng dẫn thay đổi. Giữ đúng giọng,
   văn phong và các token kỹ thuật theo qa.json và ENGINE.md.
   Trường `en` là text nguồn từ bất kỳ ngôn ngữ nào, không phải yêu cầu dịch qua tiếng Anh.
5. Ghi mỗi ID của lô một dòng JSON `{"id":"...","vi":"..."}` vào
   `E/<batch>.part01.jsonl`. Sửa bằng revision có số đệm như part02, part03;
   file sắp xếp sau ghi đè bản cũ. Giữ câu cần xác minh trong followups.md.
   Dịch tuần tự mặc định. Nếu được yêu cầu dùng subagent, giao file/lô riêng,
   chia sẻ cẩm nang; người phụ trách rà lại các câu ảnh hưởng quan hệ/cốt truyện.
6. Rà ngôn ngữ theo cảnh và đối chiếu chỉ dẫn giữa nhiệm vụ, UI và thoại. Nếu có
   phép thử renderer cho phần đổi, chạy trước khi đóng gói. Dùng `build` với
   adapter tích hợp hoặc `finalize` rồi writer trong `ENGINE.md`. Lấy số đếm, ID
   lỗi và log liên quan khi chẩn đoán. Xem [công cụ hỗ trợ](../../../docs/tools.md)
   khi cần fitting hoặc giải nén ASAR.
7. Xuất patch vào build/ và đối chiếu phạm vi thay đổi. Thử font dấu Việt, tràn chữ,
   UI, phụ đề và lưu/tải trên bản sao khi việc chạy game nằm trong phạm vi yêu cầu.
   Giữ backup, hash và cách rollback theo ENGINE.md. Chỉ cài hoặc publish theo yêu cầu.
   Bàn giao `relationships.md` cạnh `dialogue.txt` ở root project. Ghi PROGRESS.md
   và báo riêng số mục đã dịch, phần đã rà ngôn ngữ, phần đã playtest và nguồn chữ
   còn ngoài gói hoặc chưa kiểm kê. Sau khi chốt mốc đã xác minh, xem trước
   [dọn bản thử cũ](../../../docs/workflow.md#dọn-bản-thử-cũ). Chỉ xóa payload theo
   yêu cầu người dùng.

Nguồn phương pháp và license: [docs/sources.md](../../../docs/sources.md).

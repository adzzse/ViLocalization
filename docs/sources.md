# Quản lý công cụ và giấy phép

Công cụ được lưu trực tiếp trong vendor/. sources.lock.json nhóm file theo chức
năng, ghi đường dẫn local và SHA256; `npm run check:sources` kiểm tra offline.
Manifest dùng kiểm tra nguồn offline; cầu nối WOLF cũng đọc `asset_sha256`
để xác minh executable trước khi chạy. Nó không chọn engine hoặc thay quy trình dịch.

## Công cụ hiện có

| Thành phần | File | Giấy phép |
| --- | --- | --- |
| Chia lô | vendor/vh-workflow/build_batches.cjs | [MIT](../vendor/licenses/VH-Workflow-Skill.txt) |
| Fitting chữ | vendor/text-fitting/layout.py và test_layout.py | [MIT](../vendor/licenses/python-tools-MIT.txt) |
| Giải nén ASAR | vendor/asar/unpack_asar.py | [MIT](../vendor/licenses/python-tools-MIT.txt) |
| WOLF RPG binary reader/writer | vendor/wolftl/WolfTL.exe | [MIT](../vendor/licenses/WolfTL.txt), kèm notices [CLI11](../vendor/licenses/WolfTL-CLI11.txt), [LZ4](../vendor/licenses/WolfTL-lz4.txt), [JSON](../vendor/licenses/WolfTL-json.txt) |

Thông báo bản quyền và toàn văn license phải được giữ khi phân phối mã có nguồn
gốc bên thứ ba. Giấy phép công cụ không cấp quyền đối với tài sản game.
Batch builder giữ thông tin nguồn riêng trong manifest; công cụ Python được quản
lý bằng phiên bản file local, hash và license.

## Hành vi cần bảo toàn

- Batch builder gom thoại theo cảnh và giữ ID; trường en chứa ngôn ngữ nguồn bất kỳ.
  Bản local bỏ một BOM ở đầu corpus và escape backslash/CR/LF trong bản đọc để phân
  biệt xuống dòng thật với ký tự literal; corpus vẫn là nguồn chính xác.
- ASAR kiểm tra header, đường dẫn, vùng dữ liệu, tên trùng, link và size sidecar trước
  khi ghi; chỉ chấp nhận thư mục output mới và giữ archive nguồn. Bản local yêu cầu
  `size`/`offset` tường minh, ghi độc quyền để không đè tệp, và chỉ công bố thư mục
  output sau khi mọi tệp giải nén xong; lỗi giữa chừng dọn vùng tạm và có thể chạy lại.
- Fitting chỉ xuất đề xuất. CLI thử các số hàng cho phép khi ước lượng ban đầu bỏ
  sót phương án vừa hộp; module lõi được kiểm bằng bộ regression đi kèm. Bản local
  gộp các đoạn phân cách liền nhau để giữ khoảng trắng toàn chiều rộng giữa dòng.
- Gate Node giữ token đúng hoa/thường, coverage, revision và cấu trúc trước rebuild.
- Tuyến Unity nạp [UnityPy 1.25.4](https://pypi.org/project/UnityPy/1.25.4/) (MIT)
  từ môi trường Python riêng. Repo giữ pin tại `scripts/engines/requirements-unity.txt`.
  Các script Ren’Py, Godot và Unity trong repo triển khai theo định dạng đã đối chiếu và dùng fixture tổng hợp.

## Cập nhật

Giữ thay đổi local, đọc diff/dependency/license rồi cập nhật SHA256 của file được
đổi trong manifest. `upstream_sha256` là hash phiên bản nhập ban đầu;
`modified: false` yêu cầu file vẫn trùng hash đó. Giữ bytes vendor nguyên qua
checkout để kết quả nhất quán trên Windows/Linux.

Chạy npm test, npm run demo và npm run test:tools. Nếu đổi adapter, chứng minh round
trip và kiểm lại phần game bị ảnh hưởng. Xem [cách dùng công cụ](tools.md) và
[quy trình kiểm chứng](../.agents/skills/viet-hoa-game/references/translation-workflow.md).

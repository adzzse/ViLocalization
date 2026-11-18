# Chọn công cụ theo bằng chứng engine

Ghi dấu hiệu, version, định dạng text quan sát được và hợp đồng extract/rebuild vào ENGINE.md.
Chọn đúng nhánh trong [hướng dẫn dùng công cụ](../../../../docs/tools.md) trước khi chuẩn bị nguồn.

| Dấu hiệu | Hướng khảo sát | Khả năng có sẵn trong ViLocalization |
| --- | --- | --- |
| Bảng JSON UTF-8 phẳng, mọi value là string | Đối chiếu key và nơi game nạp file | Adapter extract/rebuild hiện có |
| BasicData/CommonEvent.dat, database .dat/.project và MapData/*.mps | WOLF RPG. Truyền Data đã giải nén | `extract-engine <project> wolf-rpg <Data>`, WolfTL v0.6.2 trên Windows. Rà chọn database/runtime theo game |
| resources/app.asar, Electron/Tyrano | ASAR chứa data/scenario/scripts; theo resource loader | Script giải nén offline; parser/repack vẫn theo game |
| data/System.json hoặc www/data, js/rpg_core.js/rmmz_core.js | RPG Maker MV/MZ. Xác nhận tên engine trong core | `extract-engine <project> mv <www>` hoặc `extract-engine <project> mz <root>`. Đọc mv-report.json/mz-report.json để thấy nguồn ngoài corpus |
| Data/*.rvdata2, Game.rgss3a | RPG Maker VX Ace/Marshal/archive | Chọn đúng reader/writer theo format sau khi khảo sát |
| game/tl/, .rpy, .rpyc, .rpa | Ren’Py. Tạo template locale vi với runtime tương thích | `extract-engine <project> renpy <staging>` cho template game/tl/vi/. Khảo sát riêng script compiled/archive và các block tùy biến |
| *_Data/Managed hoặc GameAssembly.dll + metadata | Unity. Xác định bảng text hoặc asset/loader | `inspect-unity` và `extract-engine <project> unity <staging>` cho TextAsset JSON phẳng đã chọn trong .assets. AssetBundle/StringTable theo build |
| project.godot, .tscn/.tres, .pck | Godot. Xác định source project hay bản xuất đóng PCK | `extract-engine <project> godot <staging>` cho text property trong scene/resource dạng text Godot 4. Bản chỉ có PCK cần writer theo game |
| Engine/, pak/utoc/ucas | Unreal | Xác định version/container và text locres/uasset |
| data.win/game.unx với FORM, GEN8, STRG | GameMaker | Điều tra literal theo occurrence; không đổi mọi chuỗi giống nhau |
| xp3, ypf/ystb, Scene.pck | VN engines | Xác định container, encoding và byte spans trước khi chọn extractor |

Chỉ thêm tool/module đúng engine khi game cần, ghi nguồn, phiên bản, license và
dependency. [Công cụ có sẵn](../../../../docs/tools.md) là điểm bắt đầu;
chọn thêm extractor/repacker theo format và phiên bản đã quan sát được.

Đọc source trước khi đưa script mẫu vào project: thay đường dẫn hardcode bằng input
của game, kiểm import/dependency, output và identity round trip. Giữ license cho
từng tool, đặc biệt module bên thứ ba; không tải toàn app chỉ để lấy một script.

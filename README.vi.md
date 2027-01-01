# ViLocalization

[English](README.md)

Workspace để dịch game từ ngôn ngữ khác sang tiếng Việt cùng coding agent. Mỗi game có cẩm nang xưng hô, hồ sơ nhân vật, thuật ngữ, các lô dịch và QA riêng. Mặc định dịch trực tiếp bằng agent đang dùng, không cần thêm API key. Các công cụ chia lô, QA, fitting và giải nén được quản lý ngay trong repo.

Luồng **khảo sát → chuẩn bị nguồn → duyệt spec → research → cẩm nang → lô thử → dịch → QA → rebuild → playtest → patch**.

## Cài đặt

- **Node.js 22+**
- **Python 3.10+** để đóng gói ZIP, dùng fitting, ASAR hoặc WOLF RPG

Tải repo rồi mở thư mục `ViLocalization`.

```powershell
git clone https://github.com/adzzse/ViLocalization.git
cd ViLocalization
```
Workflow lõi chạy với Node và Python có sẵn. Tuyến Unity `.assets` cần cài riêng UnityPy theo [hướng dẫn Unity](docs/tools.md#unity-textasset). Đường dịch mặc định dùng trực tiếp agent, không yêu cầu API key riêng.

## Bắt đầu game đầu tiên

Mở project ViLocalization rồi gửi yêu cầu sau.

```text
Dùng $viet-hoa-game để Việt hóa game <tên + phiên bản> từ <ngôn ngữ> <đường dẫn>.
```

Skill nằm tại [`.agents/skills/viet-hoa-game/SKILL.md`](.agents/skills/viet-hoa-game/SKILL.md), theo [vị trí skill riêng của repo trong tài liệu OpenAI](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills). Nếu chưa thấy skill, mở chat mới tại repo hoặc yêu cầu agent đọc trực tiếp file đó. Dùng các lệnh sau để thử quy trình thủ công với bảng JSON phẳng.

```powershell
node scripts/workflow.mjs init my-game en
node scripts/workflow.mjs extract projects/my-game examples/flat-json/strings.en.json
node scripts/workflow.mjs batch projects/my-game
node scripts/workflow.mjs status projects/my-game
```

Điền research/cẩm nang trước khi dịch. Với dữ liệu demo, có thể dùng bản dịch mẫu.

```powershell
Copy-Item examples/flat-json/b001_text.part01.jsonl projects/my-game/E/
node scripts/workflow.mjs build projects/my-game
```

Kết quả ở `projects/my-game/build/strings.vi.json`; nguồn trong `original/` không bị thay. `en` trong corpus là tên trường kế thừa của VH, chứa nguyên văn ngôn ngữ nguồn bất kỳ. Thay `en` ở lệnh init bằng `ja`, `ko`, `zh-CN`… theo game.

## Workflow theo engine

Sau `init`, trích xuất bằng `node scripts/workflow.mjs extract-engine <project> <engine> <source-directory>`. Chạy `batch`, [tạo và duyệt SPEC theo mẫu](docs/spec.md) với [sở thích dịch chung](translation-preferences.json) rồi dịch trong `E/`, rồi dùng `build` để kiểm QA, dựng lại và tạo ZIP trong `build/preview-r<N>/`.

| `<engine>` | Đầu vào đã hỗ trợ |
| --- | --- |
| `mv`, `mz` | Thư mục `www` của [RPG Maker MV](docs/tools.md#rpg-maker-mv) hoặc root chứa `data/`, `js/` của [RPG Maker MZ](docs/tools.md#rpg-maker-mz). |
| `wolf-rpg` | [WOLF RPG](docs/tools.md#wolf-rpg-on-windows). Thư mục `Data` đã giải nén trên Windows. |
| `renpy` | [Ren’Py](docs/tools.md#renpy). Template native trong `game/tl/vi/`. |
| `renpy-game` | [Thư mục game Ren’Py](docs/tools.md#renpy-game-overlay). Đọc script rời hoặc archive được hỗ trợ và sinh overlay tiếng Việt. |
| `godot` | [Godot 4](docs/tools.md#godot-4). Scene/resource text đã chọn trong bản sao project nguồn. |
| `unity` | [Unity](docs/tools.md#unity-textasset). JSON phẳng UTF-8 trong TextAsset đã chọn của tệp `.assets`. |
| `unity-game` | [Thư mục game Unity](docs/tools.md#unity-game-candidates-and-writeback). Chọn nhóm chữ từ tài nguyên hoặc literal trong mã được hỗ trợ. |

Đối chiếu phạm vi và thử bản dựng trong engine trước khi dịch hàng loạt. Với định dạng khác, dùng [reader/writer riêng](docs/workflow.md#add-an-engine-adapter) và giữ chung corpus, batch, QA.

## Công cụ hỗ trợ

Các công cụ nằm trong `vendor/`, kèm license và SHA256 ở `sources.lock.json` để đối chiếu file local.

Skill hiện tại dùng thêm census/coverage, canary, rà thoại theo cảnh, fitting, kiểm tra save/load và kiểm chứng patch. Các công cụ hỗ trợ:

- `scripts/fit_text.py`: gợi ý ngắt dòng theo width/số hàng, không sửa file đầu vào.
- `vendor/asar/unpack_asar.py`: giải nén ASAR offline ra thư mục mới, giữ archive nguồn.
- `scripts/wolf_rpg.py` dùng WolfTL đã ghim phiên bản. `scripts/engines/` chứa reader/writer Ren’Py, Godot và Unity.

- [Workflow, schema và adapter engine](docs/workflow.md)
- [Giữ bản rollback và dọn preview cũ](docs/workflow.md#clean-up-old-previews)
- [Dùng các công cụ hỗ trợ](docs/tools.md)
- [Nguồn, thay đổi so với upstream và license](docs/sources.md)

## Bàn giao và tiếp tục bản dịch

- **Clone repo chỉ nhận workflow, không nhận bản dịch đang làm.** Muốn người khác tiếp tục, gửi riêng toàn bộ `projects/<slug>/`, gồm nguồn, bản dịch trong `E/`, cẩm nang và tiến độ; giữ backup độc lập của thư mục này.
- Người nhận cần đúng phiên bản game và cập nhật đường dẫn theo máy mình. Mở repo, chỉ rõ thư mục project cần tiếp tục và yêu cầu dùng `$viet-hoa-game`.
- `tools/` bị Git bỏ qua; bàn giao riêng công cụ bổ sung cần cho game nếu có, kèm hướng dẫn và license tương ứng. Giữ `.agents/`, `vendor/` và các license đi kèm khi chia sẻ repo.
- Không gửi cấu hình cá nhân hay API key. Kiểm tra kết quả trong `build/` và backup file game trước khi cài bản Việt hóa.

## Giấy phép

Mã nguồn và tài liệu của ViLocalization dùng [giấy phép MIT](LICENSE). Các công cụ đi kèm có [giấy phép và thông báo bản quyền riêng](docs/sources.md).

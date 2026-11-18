# Ren'Py và Unity: trích xuất, dịch offline, đưa lại vào game

Nghiên cứu ngày 2026-11-05. Các tuyến đã triển khai sau đó được ghi ở
[Ren’Py](../tools.md#renpy) và [Unity TextAsset](../tools.md#unity-textasset).
Dùng báo cáo này để khảo sát các định dạng nằm ngoài phạm vi hai adapter.

## Quyết định đề xuất

Phạm vi đã chốt: **file game -> trích xuất corpus -> agent dịch offline -> QA ->
rebuild file dịch/asset -> xuất patch -> backup và áp lại game theo yêu cầu**.
Bản dịch được tạo trước khi chơi. Không đưa capture lúc chơi, hook thay chữ hoặc
dịch qua API trong game vào tuyến xử lý này. Chạy game chỉ để kiểm chứng bản vá.

Tập trung Ren'Py trước, Unity theo cách lưu text thực tế. Giữ corpus/E/ và QA chung.
Với Ren'Py, ưu tiên file dịch native đã tạo sẵn; với Unity, đọc/ghi bảng text rời
hoặc asset chứa text. Mỗi game chỉ chọn một đường chính và một fallback có lý do.
Các engine khác giữ ở mức khảo sát khi người dùng yêu cầu.

"Nhẹ" cần xét riêng dependency, dung lượng và lượng output agent phải đọc.
Tool không có GUI vẫn có thể có nhiều dependency; chỉ tải thành phần cần cho file đích.

## Bộ tool và điều kiện dùng

| Tool | Khi dùng | Chi phí, giới hạn và nguồn |
| --- | --- | --- |
| Ren'Py runtime/CLI tương thích | Có source hoặc template dịch | Ưu tiên runner đã có; CLI phụ thuộc version. Dùng hệ `game/tl/<language>/`. [Translation](https://www.renpy.org/doc/html/translation.html), [CLI](https://www.renpy.org/doc/html/cli.html#translation-and-localization). |
| rpatool | Có `.rpa/.rpi`, cần liệt kê/lấy script | Bản source tác giả đã kiểm dùng Python stdlib trên Python >=3.8; WTFPL. GitHub đã archive và chuyển sang Codeberg; cần chốt bản/hash trước khi dùng. [GitHub của tác giả](https://github.com/shizmob/rpatool), [source](https://raw.githubusercontent.com/Shizmob/rpatool/master/rpatool), [nguồn mới](https://codeberg.org/shiz/rpatool). |
| unrpyc v2 | Chỉ còn `.rpyc/.rpymc` cần đọc | Python >=3.9, cần cả module đi kèm. MIT, phần codegen BSD-3-Clause. CLI và injector có phạm vi hỗ trợ khác nhau; không lấy injector làm mặc định. [README/license](https://github.com/CensoredUsername/unrpyc). |
| UnityPy | TextAsset hoặc field/table trong asset cần extract/edit | MIT; có nhiều dependency nén, ảnh và audio, không phải stdlib-only. Dùng môi trường riêng, chốt version; chỉ đọc object cần thiết. [Khả năng đọc/ghi](https://github.com/K0lb3/UnityPy), [dependencies](https://github.com/K0lb3/UnityPy/blob/master/pyproject.toml). |
| UnityDataTool | Khảo sát bundle/object có TypeTree, cần output có bộ lọc | CLI chính thức, bản release self-contained không cần Editor/.NET cài riêng; chỉ là đường khảo sát, không thay writer bản dịch. Unity Companion License. [README](https://github.com/Unity-Technologies/UnityDataTools), [license](https://github.com/Unity-Technologies/UnityDataTools/blob/main/LICENSE.md). |

Metadata release đã kiểm: [UnityDataTool v2.4.0](https://github.com/Unity-Technologies/UnityDataTools/releases/tag/v2.4.0)
có ZIP Windows x64 34.911.042 byte. Đây là kích thước archive, không phải tổng cài đặt/RAM.
Chưa đo dung lượng môi trường UnityPy sau cài.

Chỉ dự phòng: [unrpa](https://github.com/Lattyware/unrpa) khi RPA không đọc được
bằng extractor đã chọn; Python >=3.7, GPLv3+, không thay decompiler.
[UABEA](https://github.com/nesrak1/UABEA) / [UABEANext](https://github.com/nesrak1/UABEANext)
là hướng kiểm tra asset thủ công; nhánh Next vẫn được tác giả mô tả đang hoàn thiện.
Không đưa cả GUI, SDK hoặc môi trường build tool vào mọi project dịch.

## Ren'Py: tuyến mặc định

1. Probe tên file/count: runtime/version, `tl/`, `.rpy/.rpym`, `.rpyc/.rpymc`, `.rpa` và font.
2. Đã có template thì tái sử dụng. Có source rời thì dùng native generation.
   Có archive thì list index trước, lấy script; chỉ decompile script thiếu source.
3. Tạo corpus giữ native translation ID, speaker, vị trí và token; agent dịch vào E/,
   QA rồi writer xuất file dịch đã hoàn thành vào `tl/vietnamese/` ở staging/build.
   Đây là dữ liệu dịch native mà game nạp, không phải dịch câu mới lúc chơi.
   Giữ script nguồn và identifier.
4. Đóng gói patch file dịch/font/cấu hình ngôn ngữ cần thiết; không mặc định repack
   toàn bộ archive. Kiểm một cảnh + UI có biến/markup, font và save/load trước bulk.

Các lệnh dưới là mẫu từ tài liệu/source, chưa chạy; xác nhận `--help` đúng version:

```text
python rpatool -l archive.rpa
python rpatool -o staging/scripts -x archive.rpa script.rpyc
python unrpyc.py staging/scripts/script.rpyc
<renpy-runner> <staging-project> translate vietnamese --empty
<renpy-runner> <staging-project> dialogue None --strings
```

`<renpy-runner>` là runner tương thích, không phải executable được cài bởi repo này.
`translate` tạo/cập nhật template; `dialogue` chỉ xuất bảng. Đối chiếu
[CLI](https://www.renpy.org/doc/html/cli.html#translation-and-localization) và
[dialogue.py](https://github.com/renpy/renpy/blob/master/renpy/translation/dialogue.py).
Không dùng export đã bỏ markup làm dữ liệu QA.

Không coi native command thành census hoàn chỉnh khi game chỉ có compiled/archive:
source hiện tại của [generation.py](https://github.com/renpy/renpy/blob/master/renpy/translation/generation.py)
bỏ entry trong archive và chọn source rời. Đối chiếu count sau extract/decompile.
Giữ các ID hội thoại; string lookup theo text có giới hạn phân biệt ngữ cảnh.
Native translation hỗ trợ style/font riêng theo ngôn ngữ. Không dùng
`RENPY_UPDATE_STRINGS` làm extractor của pipeline này vì nó thu chuỗi qua lượt chơi.
[Translation docs](https://www.renpy.org/doc/html/translation.html).

## Unity: chọn theo dữ liệu, không chỉ theo nhãn engine

| Dữ liệu quan sát được | Đường đi đề xuất |
| --- | --- |
| JSON/CSV/TSV/XML hoặc scenario rời | Reader/writer đúng schema. Dùng stdlib trước, xuất file đã dịch vào vị trí loader của game đọc. |
| TextAsset chứa text | UnityPy extract/edit đúng object; parser riêng cho payload. TextAsset cũng có thể là binary, không coi mọi m_Script là văn bản. |
| Unity Localization StringTable | Giữ table/entry ID, locale và Smart String; xác định schema/loader thực tế trước khi ghi. |
| MonoBehaviour có field chữ | Chỉ đọc/ghi field đã xác định. Thiếu TypeTree là giới hạn cần xử lý riêng. |
| Text chưa tìm thấy trong file, được tạo/tải lúc chạy | Ghi rõ khoảng trống; điều tra nguồn dữ liệu/loader đúng phần đó. Không tự đổi sang hook dịch lúc chơi hoặc tuyên bố đã extract hết. |

UnityPy có đường đọc/ghi TextAsset và TypeTree; không tự chọn field có nghĩa cho người chơi.
[README](https://github.com/K0lb3/UnityPy). Unity Localization có entry/table và chuỗi định dạng
riêng: [String Tables](https://docs.unity3d.com/Packages/com.unity.localization@1.5/manual/StringTables.html),
[Smart Strings](https://docs.unity3d.com/Packages/com.unity.localization@1.5/manual/Smart/SmartStrings.html).
Việc Unity game dùng một trong các dạng này phải được xác minh trên game đó.

ID corpus đề xuất cho asset: đường bundle + SerializedFile + path ID + field/key.
Không dùng tên asset hoặc nguyên câu làm ID duy nhất. Chỉ chỉnh text, đọc ngược output
và so field ngoài phạm vi; round trip của writer phải được chứng minh riêng.
Đây là hợp đồng đề xuất cho phạm vi Unity rộng hơn. Adapter hiện tại triển khai
phần TextAsset JSON phẳng trong tệp `.assets`.

### Unity: writer đưa text đã dịch trở lại file game

1. Lập mapping file/container, SerializedFile, path ID, field/key và source hash.
   Chỉ parse payload hoặc object đã xác định; metadata/inventory đầy đủ để trên disk.
2. Reader tạo corpus theo vị trí; agent dịch E/ theo cảnh/nhóm UI, giữ token và ID.
3. Writer đọc final đã qua QA, thay đúng field, lưu `.assets`/AssetBundle hoặc bảng
   text mới trong build/. Với container nén/catalog/reference, giữ hoặc cập nhật
   metadata đúng cơ chế loader đã quan sát; không chỉ đổi extension của file export.
4. Mở lại output bằng reader, so toàn bộ bản dịch và field ngoài phạm vi. Sau đó
   xuất patch file đã đổi, backup và áp vào game trong phạm vi được yêu cầu.

UnityPy cung cấp thao tác sửa object và save file/container; parser payload, mapping,
format nén và hợp đồng writer vẫn phải được xác định theo game.
[Ví dụ đọc/sửa/lưu](https://github.com/K0lb3/UnityPy#usage).
Nhận diện Mono/IL2CPP hỗ trợ khảo sát, không thay thế việc xác định format asset.
Không thêm BepInEx/XUnity vào tuyến này. Font UGUI/TMP vẫn cần kiểm trong bản vá;
không giả định đổi một file TTF là đủ cho mọi renderer.

### UnityDataTool: khảo sát có bộ lọc, không dump hàng loạt

Ví dụ được kiểm trong tài liệu tag v2.4.0, chưa chạy:

```text
UnityDataTool serialized-file metadata candidate.assets
UnityDataTool dump candidate.bundle -t TextAsset -o staging/text-dump
UnityDataTool dump candidate.bundle -e <serialized-file> -i <object-id> -o staging/one-object
```

`-e` chọn file trong archive; `-i` là object ID cục bộ, không phải row ID database.
`dump` cần TypeTree; nhiều Player build thiếu nó. Database rỗng hoặc command kết thúc
không chứng minh game không có text. Không yêu cầu người dùng rebuild game thương mại
để bật TypeTree. [dump v2.4.0](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/command-dump.md),
[agent guide](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/agent-guide.md).
Chỉ tạo SQLite index khi một nhóm file khó khảo sát đáng để tái sử dụng; bảng text rời
không cần bước này. Không bật xuất mảng binary/texture lớn để tìm hội thoại.

## Cách làm đáng học từ project khác

| Project | Hành vi đã xác minh | Áp dụng vào ViLocalization |
| --- | --- | --- |
| [UnRen](https://github.com/huchukato/UnRen) | Ghép extractor, decompiler và thao tác bổ sung thành từng bước | Tái sử dụng công cụ nhỏ theo loại file; không lấy cả menu, developer mode hay xử lý media làm mặc định. Wrapper được kiểm dành cho Bash/macOS/Linux, không phải dependency Windows cần thiết. |
| [UnityPy](https://github.com/K0lb3/UnityPy) | Đọc object, sửa dữ liệu và save lại file/container | Tạo reader/writer mỏng đúng format, giữ identity và vị trí để đưa bản dịch offline trở lại asset. |
| [UnityDataTools agent guide](https://github.com/Unity-Technologies/UnityDataTools/blob/v2.4.0/Documentation/agent-guide.md) | Index trên disk, query view rồi đi vào object cụ thể | Lưu dữ liệu lớn ra file/database, chỉ đưa kết quả liên quan vào context. Dùng Python sqlite3 có sẵn khi cần query. |

## Giới hạn khảo sát để agent sớm dịch

Đây là đề xuất tổ chức, không phải benchmark hay option đã thêm vào CLI.

1. **Một lần probe:** inventory metadata/count vào disk; trả một trang gồm engine,
   version, nhóm text, adapter/tool chọn, hash, phần chưa đọc được và bước kế tiếp.
   Chỉ in tối đa khoảng 20 tên file tiêu biểu, không đổ directory tree/source game.
2. **Nạp theo nhánh:** skill lõi ngắn + một reference Ren'Py hoặc Unity. Báo cáo nghiên
   cứu/tool README chỉ mở đúng mục khi tool lỗi hoặc format mới; không tra web lại
   cho mỗi game khi recipe/version còn phù hợp.
3. **Khảo sát ngôn ngữ đủ cho pilot:** đọc một cảnh và vài mục UI; ghi speaker,
   tên riêng, xưng hô có bằng chứng và unknown. Không bắt buộc đọc toàn bộ wiki/cốt
   truyện trước câu dịch đầu tiên. Trước bulk, hoàn tất kiểm kê cấu trúc trong phạm vi
   và quy tắc token; nghiên cứu tiếp khi cảnh mới cần, rà lại quyết định bị ảnh hưởng.
4. **Pilot trước bulk:** round trip, một câu có token, dấu Việt/layout và đường nạp.
   Nếu native QA chưa chạy được, ghi pending và chỉ tiếp tục phần độc lập đã kiểm;
   không đổi tên static check thành playtest hoặc bắt agent đọc thêm repo vô hạn.
5. **Mỗi batch chỉ nhận phần cần dùng:** cảnh hiện tại, lân cận cần thiết, hồ sơ nhân
   vật đang xuất hiện và thuật ngữ liên quan. Cẩm nang đầy đủ vẫn là nguồn chuẩn trên
   disk; cập nhật bản tóm tắt khi cẩm nang thay đổi. Không nạp cả corpus hay toàn bộ
   hồ sơ nhân vật cho mỗi lô, không cắt cảnh cứng chỉ để đạt số token.
6. **Không quay lại khảo sát vô cớ:** nguồn/tool/config còn nguyên thì dùng manifest
   và kết quả đã kiểm. Một đường chính + một fallback thường đủ cho intake; lỗi còn
   lại phải ghi nguyên nhân cụ thể, chỉ mở rộng điều tra theo bằng chứng.

Mục tiêu vận hành ban đầu: báo cáo intake khoảng 500–1.000 token; reference engine
khoảng 1.000 token; context cẩm nang mỗi batch khoảng 500–1.000 token nếu cảnh cho phép.
Các mức này là ước lượng để thiết kế, chưa đo bằng tokenizer và không phải hạn mức
để bỏ qua bằng chứng, kiểm chứng hay ngữ cảnh quan trọng.

## Phần triển khai nhỏ nhất tiếp theo

- Viết hai reference ngắn Ren'Py/Unity và cho skill chỉ nạp nhánh đã nhận diện.
- Thêm probe trả summary/manifest; tái sử dụng ENGINE.md và PROGRESS.md, không thêm
  một hệ quản lý trạng thái khác.
- Làm adapter template Ren'Py trước; Unity bắt đầu từ text/TextAsset đã quan sát,
  có cả extract và rebuild. Mỗi writer có fixture round trip và pilot game.
- Chỉ tải tool theo nhu cầu; ghi source/version/hash/license trong cơ chế hiện có.
  Không vendor cả app, cài API backend, tải model hoặc xây framework mọi engine.

## Giới hạn của nghiên cứu

Không có game đích để chứng minh tương thích, font, coverage hay chất lượng bản dịch.
Codeberg của rpatool chưa fetch được trong lượt này; đã kiểm snapshot GitHub của tác giả,
không khẳng định đó là HEAD Codeberg. Tài liệu/source master có thể khác runtime game;
phải đối chiếu version trước khi dùng. Chưa cài tool, benchmark token hoặc sửa workflow.

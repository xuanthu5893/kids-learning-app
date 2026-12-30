# Gói bài học (lesson packs)

App chạy trên iPad như một web app: mở bằng Safari, chọn Chia sẻ → **Thêm vào Màn hình chính**
(nút **📲 Tạo biểu tượng** trên trang chủ hướng dẫn từng bước). Mở bằng biểu tượng **Bé Học** thì app chạy toàn màn hình,
không có thanh Safari. Khi đang ở Safari, nút **⛶ Toàn màn hình** dùng Fullscreen API và có khoá trẻ em: nếu bé vuốt
xuống thoát, app che màn hình bằng lớp "Chạm để học tiếp" và lần chạm sau đưa app vào lại toàn màn hình. Người lớn thoát bằng
cách giữ ngón tay yên 3 giây ngoài vùng viết/vẽ, rồi kéo 🔓 vào vòng tròn. Các nút này tự ẩn khi đang toàn màn hình hoặc
khi app đã mở từ biểu tượng. Vuốt từ đáy lên (về màn hình chính) là thao tác của iPadOS, chỉ khoá được bằng
**Truy cập được hướng dẫn** (hướng dẫn nằm trong ⚙️ Phụ huynh). Logo gốc là `web/icons/logo.svg`; các file PNG trong `web/icons/` được xuất từ nó.
Bài học được tải từ máy chủ một lần, lưu trên máy (localStorage) rồi dùng offline.

## Máy chủ

Các file bài học nằm trong `web/lessons/` và được Vercel phục vụ cùng với app.

- `manifest.json` liệt kê các gói bài: `{ "packs": [{ "id", "title", "subject", "version", "file" }] }`.
- Mỗi gói bài là một file JSON (ví dụ `chu-co-ban.json`).

Để cập nhật bài: sửa hoặc thêm file gói bài, **tăng `version`** trong cả file gói bài và trong `manifest.json`,
chạy `node scripts/generate-lesson-audio.js` trên Mac (xem phần Ghi âm), rồi deploy.
Trên iPad, phụ huynh vào ⚙️ Phụ huynh → **Cập nhật bài**. App chỉ tải những gói mới hoặc đã đổi version.
Gói nào bị bỏ khỏi manifest sẽ bị gỡ khỏi máy. Lần mở app đầu tiên (khi có mạng) app tự tải bài.

## Định dạng gói bài

```json
{
  "id": "chu-co-ban", "title": "Chữ cơ bản", "subject": "chu", "version": 1,
  "lessons": [
    { "id": "nguyen-am", "title": "Âm đơn", "icon": "🅰️", "exercises": [ ... ] }
  ]
}
```

`subject` là `chu` (hiện trong Học chữ) hoặc `toan` (hiện trong Học toán).

| `type` | Trường | Bé làm gì |
|---|---|---|
| `letter` | `letter`, `say` (cách đọc, ví dụ "bờ") | Viết chữ bằng bút lên ô ly, có chữ mờ để tô theo |
| `word` | `parts` (mảnh ghép theo thứ tự), `word`, `extra` (mảnh gây nhiễu), `emoji` | Kéo (hoặc chạm) các mảnh vào khay theo đúng thứ tự, rồi bấm "Kiểm tra" |
| `sentence` | `words` (từ theo thứ tự), `emoji` | Kéo (hoặc chạm) các từ vào khay theo đúng thứ tự, rồi bấm "Kiểm tra" |
| `sort` | `numbers`, `order`: `asc` hoặc `desc` | Kéo thả các thẻ số cho đúng thứ tự, rồi bấm "Kiểm tra" (thẻ sai chỗ sẽ đỏ lên) |
| `pick` | `numbers`, `mode`: `max` hoặc `min` (đáp án phải là duy nhất) | Chọn số lớn nhất hoặc bé nhất |
| `arith` | `question` ("3 + 2" hoặc "7 - 4"), tuỳ chọn `answer` và `choices` | Chọn đáp án; app tự tính đáp án và tự tạo các lựa chọn nếu không có |

**Bài ngẫu nhiên:** thay `exercises` bằng `random`, app sẽ ra số mới mỗi lần bé mở bài
(trong một lượt không lặp lại câu nào):

```json
{ "id": "phep-cong", "title": "Phép cộng", "random": { "type": "arith", "op": "+", "count": 8, "max": 10 } }
{ "id": "xep-tang", "title": "Xếp từ bé đến lớn", "random": { "type": "sort", "order": "asc", "count": 5, "max": 10, "size": [3, 5] } }
{ "id": "lon-nhat", "title": "Chọn số lớn nhất", "random": { "type": "pick", "mode": "max", "count": 5, "max": 10, "size": [3, 4] } }
```

- `arith` `+`: hai số từ 1, tổng không quá `max`. `arith` `-`: số bị trừ không quá `max`, kết quả không âm.
- `sort`, `pick`: mỗi câu có từ `size[0]` đến `size[1]` số khác nhau, lấy trong khoảng 1 đến `max`.
- Script ghi âm ghi sẵn **mọi phép tính có thể ra** và các số từ 1 đến `max`. Câu đọc đáp án dãy số
  (ví dụ "10, 7, 3") được ghép từ ghi âm từng số. Vì vậy nên giữ `max` nhỏ (mặc định 10):
  với `max` 10, phép cộng có 45 phép tính, phép trừ có 55.

**Trang đếm (gói `tap-dem.json`):** các quyển phiếu "Tập đếm" được làm lại thành trang tương tác, mỗi bài tập là một trang:

| `type` | Trường | Bé làm gì |
|---|---|---|
| `count` | `groups: [{ emoji, n, choices }]`, `ask`: `choose` hoặc `write`, `layout`: `cells` hoặc `scene` | Đếm từng nhóm hình rồi chọn số (hoặc điền số bằng bàn phím số); `scene` rải tất cả hình vào một tranh |
| `match` | `groups: [{ emoji, n }]` (các `n` khác nhau), `numbers` (thứ tự cột số) | Kéo đường nối nhóm hình với số đúng (hoặc chạm hình rồi chạm số) |
| `fill` | `sequence` (dãy số), `blanks` (vị trí trống) | Điền số còn thiếu, đếm xuôi hoặc ngược |
| `odd` | `items` (mỗi hình xuất hiện 2 lần, đúng một hình 1 lần) | Tìm hình không có đôi |

**Trang phiếu toán (gói `vao-lop-1`, `noi-so`, `tu-duy`, `lam-quen-so`):**

| `type` | Trường | Bé làm gì |
|---|---|---|
| `compare` | `items: [{ left, right }]` (số hoặc phép cộng, tối đa 10 dòng) | Chạm ô, chọn dấu > < = |
| `calc` | `items: ["1 + 2", "1 + □ = 3", "2 + 1 + 5"]` | Chạm ô, chọn số trên bàn phím số |
| `bond` | `items: [{ whole, parts: [a, b], hide: 0/1/2 }]` (tối đa 4) | Điền số còn thiếu trong sơ đồ tách – gộp |
| `listen` | `n`, `choices` | Nghe số rồi chạm số đó |
| `dots` | `name`, `emoji`, `points: [[x, y], …]` (0–1, 3–30 điểm), `closed` | Dùng bút nối 1 → 2 → 3… (ngón tay không vẽ, trừ khi bật trong Phụ huynh) |
| `pattern` | `sequence`, `answer`, `choices` | Tìm hình hoặc số tiếp theo |
| `shape` | `target` (circle, square, triangle, rect, star, heart), `items: [{ kind, color }]` | Chạm hết các hình cùng loại |
| `arith` + `emoji` | như `arith` | Phép cộng kèm hình để đếm |

`odd` cũng nhận trang "tìm hình khác" (một hình khác, còn lại giống nhau). Các gói này do
`node scripts/build-worksheet-packs.js` tạo. Bài của "Hành trang vào lớp 1 – phần 2" lấy đúng
từ sách (`scripts/data/vao-lop-1-p2.json`). Vì vậy hai quyển P1/P2 dạng ảnh đã được bỏ khỏi
danh sách phiếu.

Nội dung do `node scripts/build-counting-pack.js` tạo (cố định theo seed, như một quyển sách; tự tăng `version` khi đổi),
sau đó chạy `node scripts/generate-lesson-audio.js`. Đây là nội dung của app nên được deploy bình thường, khác với ảnh PDF.

App sẽ bỏ qua bài tập nào sai định dạng (và không làm hỏng cả gói).
Chạy `node --test tests/*.test.js` để kiểm tra các gói bài trong `web/lessons/` trước khi deploy.

## Ghi âm

Giọng tiếng Việt có sẵn trên iPad đọc sai một số chữ (ví dụ "bé" thành "bớ"), kể cả bản Nâng cao.
Vì vậy mọi câu mà màn bài học đọc (đề bài, đáp án, lời khen, "Chưa đúng rồi…") được ghi âm sẵn trên Mac
bằng giọng Linh và tải về cùng gói bài.

- `node scripts/generate-lesson-audio.js` (chỉ chạy trên macOS) ghi âm các câu chưa có vào `web/lessons/audio/*.m4a`,
  ghi bảng `"audio": { "<câu viết thường>": "audio/<mã>.m4a" }` vào gói bài, và tự tăng `version` khi bảng đổi.
  Thêm `--prune` để xoá file không còn dùng. Có thể đổi giọng hoặc tốc độ bằng biến môi trường `LESSON_VOICE`, `LESSON_RATE`.
- Câu được đọc lấy từ `speechFor()` và `PHRASES` trong `web/lessons-engine.js`, nên script và app luôn khớp nhau.
- Giọng Linh (cả Mac và iPad) đọc riêng chữ "bé" thành "bớ" (đo âm sắc giống hệt "bớ"; "mé", "vé", "bè" vẫn đúng).
  `ttsSpell()` viết lại chữ đó thành "bé" + thêm một dấu sắc ẩn trước khi gửi cho giọng đọc; màn hình vẫn hiện "bé".
  Gặp chữ khác bị đọc sai thì thêm vào `TTS_RESPELL` rồi chạy lại script.
  Test `shipped packs have a recording…` báo lỗi nếu quên chạy script sau khi sửa bài.
- App lưu file ghi âm trong IndexedDB (dùng được offline, kể cả khi mở qua http trong mạng LAN).
  Câu nào không có ghi âm thì app dùng giọng đọc của máy. Các mục luyện tập cũ ngoài Học chữ / Học toán vẫn dùng giọng của máy.

## Bút cảm ứng

Chỉ Apple Pencil (`pointerType === "pen"`) mới tạo nét, nên tay đè lên màn hình không vẽ.
Phụ huynh có thể bật "Cho phép vẽ bằng ngón tay / chuột" trong ⚙️ Phụ huynh (để thử trên Mac, hoặc khi không có bút).

## Tiếng Anh (môn `anh`)

`node scripts/build-english-packs.js` tạo 3 gói, rồi chạy `generate-lesson-audio.js` để ghi âm:

| Gói | Kiểu trang | Bé làm gì |
|---|---|---|
| `tieng-anh-tu` Từ mới quanh bé | `say`, `hear` | Con vật, đồ vật, phương tiện, đồ ăn, màu sắc, cơ thể: nghe rồi nói theo (có nghe chậm), nghe rồi chọn hình |
| `tieng-anh-cau` Câu đơn giản | `say`, `hear` | Chào hỏi, giới thiệu bản thân, sở thích, cảm xúc |
| `tieng-anh-noi` Trò chuyện cùng bạn thú | `chat` | Bot kịch bản hỏi, bé trả lời bằng micro hoặc chạm câu gợi ý |

- `say` `{en, vi, emoji}` và `hear` `{en, choices:[{en, emoji}]}` không dùng micro, chạy offline.
- `chat` `{bot, name, end, steps:[{bot, vi, other, replies:[{say, emoji, match:[...], reply}]}]}`:
  `LessonEngine.chatAnswer` chọn câu trả lời có nhiều từ khoá `match` khớp nhất (khớp nguyên từ),
  không khớp thì bot nói `other`, không có `other` thì hỏi lại.
- Micro chỉ chạy trên trang **https** (ví dụ bản Vercel). Link LAN `http://` không có micro, bé chạm câu gợi ý thay cho nói.
- Nhận giọng ngay trên iPad (không cần mạng): [tinyasr](https://github.com/dkaraush/tinyasr) (Apache-2.0), các file
  trong `web/stt/` (bản WebAssembly một luồng, mô hình `en-ru-uk` và `vi`, Silero VAD; nguồn và commit ở `web/stt/SOURCE.txt`).
  Phụ huynh tải từng thứ tiếng (~36–40 MB) trong ⚙️ Phụ huynh → 🎤 Nghe bé nói; file lưu trong IndexedDB (`OfflineFiles`),
  service worker không cache thư mục `stt/`. `stt-local.js` mở micro, đổi về 16 kHz, gửi cho `stt-worker.js`;
  các câu `say` và `match` của bước hiện tại được đưa vào làm ngữ cảnh ưu tiên. Lượt nghe tự kết thúc khi bé ngừng
  nói 1,3 giây (hoặc bé bấm 🎤 lần nữa), tối đa 12 giây.
- Chưa tải bộ nghe thì micro dùng nhận giọng của Safari (`webkitSpeechRecognition`): cần mạng và cần bật Đọc chính tả.
- Ghi âm tiếng Anh dùng giọng `Samantha` (đổi bằng `LESSON_VOICE_EN`), khoá `en:<câu>` và `enslow:<câu>` (bản chậm cho trang `say`).

## Tập đọc tiếng Việt

- Phụ huynh thêm bài trong ⚙️ Phụ huynh → 📖 Bài tập đọc: chọn ngày, mỗi dòng một từ hoặc một câu. Lưu ở
  `localStorage` khoá `bereading` (`[{id, date, items, results}]`); bé thấy trong **Học chữ → Tập đọc**, mới nhất trước.
- Bé bấm 🎤 rồi đọc: `LocalStt` (tiếng Việt) nghe liên tục, `ReadingEngine.advance` (`web/reading-engine.js`) so các chữ
  nghe được theo thứ tự với dòng cần đọc; chữ đúng sáng xanh và chuyển sang chữ tiếp theo, chữ nghe được mà không khớp
  được bỏ qua để bé đọc lại. Đọc xong một dòng thì sang dòng sau, hết bài thì lưu kết quả và số sao.
- Chấm dễ (mặc định, khoá `bereading-easy`): chữ chỉ sai dấu hoặc sai phụ âm đầu được tính "gần đúng" (màu vàng, nửa điểm),
  vì máy hay nghe nhầm một tiếng đứng riêng. Tắt thì bé được nhắc đọc lại.
- ⏭ bỏ qua chữ đang sáng. Chưa tải bộ nghe tiếng Việt thì bố mẹ nghe và bấm ✅ Đọc đúng.

## Đề toán do phụ huynh tạo

⚙️ Phụ huynh → 📝 Đề toán cho bé → Tạo đề mới: chọn loại bài, phạm vi (đến 10 / đến 20) và số câu.
`web/quiz-engine.js` (logic thuần, có test `tests/quiz-engine.test.js`) random một lần rồi đề được giữ cố định;
`web/quiz-ui.js` là màn tạo đề, màn bé làm bài (Học toán → Đề của bé) và màn kết quả.
Bé làm không được báo đúng/sai, chỉ chấm khi bấm Nộp bài (thang 10, 0–3 sao). Đề, bài đang làm dở và
mọi lần nộp lưu trong `localStorage` (khoá `bequizzes`), chỉ trên iPad đó, không gửi lên máy chủ.

## Cập nhật app

`web/sw.js` lưu sẵn giao diện app để chạy offline. Khi có mạng app luôn tải file mới nhất (network-first),
khi mất mạng hoặc mạng chậm quá 3 giây thì dùng bản đã lưu. Chỉ cần đổi `CACHE` khi thêm/bớt file trong danh sách `SHELL`.

## Phiếu bài tập (tài liệu in)

Các file PDF phiếu bài tập trong folder `Data hoc cho be/` (không đưa vào git) được chuyển thành ảnh từng trang
và hiện dưới danh sách bài học của **Học chữ** / **Học toán**, chia theo mục (Tập tô chữ, Làm quen với số,
Nối số, Tách gộp – cộng trừ, Sách toán tiền tiểu học, Tư duy). Bé mở một quyển, lật từng trang và viết lên trang bằng
Apple Pencil (chọn màu, tẩy, xoá trang). Nét viết chỉ giữ trong lúc quyển đang mở.

- Thứ tự mục và quyển nằm ở `scripts/worksheets-catalog.json`. Thêm PDF mới: chép vào `Data hoc cho be/`, thêm một dòng
  vào đúng mục, rồi chạy `node scripts/build-worksheets.js` (cần `brew install ghostscript imagemagick`).
  Script ghi ảnh vào `web/tailieu/<id quyển>/001.webp…` và `web/tailieu/catalog.json`; quyển đã có ảnh thì bỏ qua
  (ghi id quyển sau lệnh để làm lại quyển đó). Trang có cờ xoay (/Rotate) được tự xoay lại cho đúng chiều;
  quyển mà mỗi trang PDF là một tờ đôi thì thêm `"cropBox": true` để chỉ lấy phần trang thật.
- Ảnh trang trong `web/tailieu/` được commit và phục vụ cùng app (cả máy chủ LAN lẫn Vercel). Các tài liệu này
  được chia sẻ công khai; chỉ thư mục PDF gốc `Data hoc cho be/` nằm trong `.gitignore`.
- Trang nào bé đã mở sẽ được lưu trong IndexedDB (`OfflineFiles`) để xem lại offline; nút **📥 Lưu cả quyển** tải
  hết một quyển. Danh mục tải lần gần nhất cũng được lưu để dùng khi không có mạng.

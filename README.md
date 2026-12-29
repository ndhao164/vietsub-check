# VietSub Check

[**Kiểm tra phụ đề ngay trên trình duyệt**](https://ndhao164.github.io/vietsub-check/) · [English](#english) · [Dùng trên máy](#dùng-trên-máy)

VietSub Check giúp người làm phụ đề tiếng Việt kiểm tra tệp SRT và WebVTT trước khi ghép vào video. Bạn có thể sửa trực tiếp một câu, so mốc với bản gốc và xuất lại tệp. Không cần tài khoản hay khóa API.

[![Bảng soát chín câu phụ đề và khung xem trước câu thứ hai trên cảnh sân ga](preview.png)](https://ndhao164.github.io/vietsub-check/)

## Thử với một cảnh phim

Mai đang đứng ở sân ga chờ em trai. Câu “我在二号站台等你” dịch thành “Chị đang đợi em ở sân ga số hai.” Nếu nhầm người nói, “Em đang đợi chị” vẫn có thể vừa thời gian hiển thị. Các phép đo không thể thay người biên tập xác nhận ai nói với ai.

Bản thực hành có ba câu được chỉnh có chủ đích. Chọn **Cần xem** để bắt đầu.

| Câu | Dấu hiệu | Thao tác để kiểm tra |
| --- | --- | --- |
| 2 | 32 ký tự trong 1,26 giây, khoảng 25,4 ký tự/giây | Chọn **Dùng mốc gốc**. Khi thời lượng trở lại 2,58 giây, tốc độ còn 12,4 ký tự/giây. |
| 5 | Câu quá dài, cả về số ký tự trên dòng lẫn tốc độ đọc | Thử **Chia lại dòng**. Tốc độ đọc vẫn cao, nên cần rút gọn lời hoặc điều chỉnh thời lượng. |
| 6 | Còn từ “蓝色” sau bản dịch | Đối chiếu kịch bản trước khi xóa chữ hoặc chọn **Dùng lời đã sửa**. |

Sau mỗi lần chỉnh, chọn **Lưu câu**. Khi hoàn tất, chọn **Tải SRT**. Các tệp [bản gốc](examples/original.srt), [bài tập](examples/practice.srt) và [bản tham khảo](examples/reviewed.srt) cũng có thể mở bằng trình phụ đề khác.

Các đoạn thoại và hình sân ga lấy từ bài thực hành *Chuyến tàu cuối* do nhóm AIO Studio thực hiện. [Xem bản dịch máy và bản biên tập của AIO Studio](https://aiostudio.cloud/cong-cu-dich-phim-ai) hoặc [tải bộ thực hành có ba cảnh phim, bốn tệp SRT, kịch bản và câu lệnh dịch](https://aiostudio.cloud/media/mau/chuyen-tau-cuoi.zip). Tệp bài tập trong kho này là một biến thể để thử các cảnh báo kỹ thuật.

## Dùng trên máy

Tải [mã nguồn ZIP](https://github.com/ndhao164/vietsub-check/archive/refs/heads/main.zip), giải nén và mở `index.html` bằng trình duyệt hiện đại. Mọi tệp, phông chữ và ví dụ đều đi kèm. Bạn có thể dùng khi ngắt mạng.

1. Mở phụ đề cần soát hoặc dán phần văn bản có mốc thời gian.
2. Nếu có bản gốc, chọn **Chọn bản gốc**. Hai tệp được ghép theo thứ tự xuất hiện. Khi số câu khác nhau, hãy kiểm tra xem có câu nào đã tách hoặc gộp.
3. Điều chỉnh ngưỡng theo yêu cầu dự án. Các ngưỡng mặc định là gợi ý cho lần đọc soát đầu tiên.
4. Sửa từng câu và tải về trước khi đóng thẻ. **Hoàn tác** giữ tối đa 100 lần sửa trong phiên.

### Quy tắc kiểm tra

| Mã trong CSV | Khi nào cần xem lại |
| --- | --- |
| `fast`, `wide`, `lines`, `short` | Vượt 17 ký tự/giây, 42 ký tự/dòng, 2 dòng hoặc ngắn hơn 800 mili giây theo cấu hình mặc định. |
| `overlap`, `order`, `duration` | Có khoảng hiển thị chồng nhau, thứ tự bắt đầu bị đảo hoặc mốc kết thúc không sau mốc bắt đầu. |
| `blank`, `han` | Thiếu chữ hiển thị hoặc còn chữ Hán. Có thể tắt kiểm tra chữ Hán cho phụ đề song ngữ. |
| `timing`, `extra`, `missing` | Khác thời gian của câu cùng vị trí, hoặc số lượng câu giữa hai tệp không khớp. |

Số ký tự được tính theo cụm ký tự Unicode với `Intl.Segmenter` khi có hỗ trợ. Khoảng trắng trong dòng được tính. Các thẻ định dạng phổ biến và dấu xuống dòng được bỏ qua khi đo. Ký tự tổ hợp tiếng Việt được chuẩn hóa NFC để tránh đếm thừa dấu.

Ứng dụng đọc UTF-8 và UTF-16 có BOM, tối đa 5 MiB, 20.000 câu và 16.384 ký tự cho mỗi câu. Bản xuất dùng UTF-8 và chuẩn hóa cách ghi mốc thời gian. Tiêu đề, ghi chú, kiểu, vùng, tên câu và thiết lập vị trí WebVTT được giữ lại trong các khối được hỗ trợ. Đây là công cụ đọc soát, không phải trình xác thực đầy đủ chuẩn WebVTT. Khung xem trước mô phỏng lời thoại, không dựng toàn bộ hiệu ứng của trình phát.

### Dòng lệnh

Dùng Node.js 20 trở lên. Không cần chạy `npm install`.

```sh
node cli.cjs examples/practice.srt --source examples/original.srt
node cli.cjs examples/reviewed.srt --max-cps 17 --max-chars 42 --csv > review.csv
node cli.cjs examples/reviewed.srt --json
node --test test/check.test.cjs
```

Mã thoát `0` khi không có cảnh báo, `1` khi có câu cần kiểm tra, `2` khi tham số hoặc tệp không hợp lệ. Thêm `--allow-han` để bỏ qua chữ Hán.

### Dữ liệu và quyền riêng tư

Mã xử lý không tải phụ đề lên máy chủ và không dùng công cụ phân tích lượt truy cập. Khi mở trang trực tuyến, trình duyệt tải các tệp tĩnh từ GitHub Pages. Tệp phụ đề và bản sửa chỉ nằm trong bộ nhớ của thẻ trình duyệt. CSV không chứa lời thoại. Nếu báo lỗi, hãy dùng một ví dụ tự viết thay vì gửi phụ đề riêng tư.

Phông chữ Be Vietnam Pro được phân phối kèm [SIL Open Font License](fonts/OFL.txt). Mã phần mềm AIO Studio không nằm trong kho này.

## English

VietSub Check is a free, browser-based SRT and WebVTT review tool for Vietnamese subtitles. [Open the checker](https://ndhao164.github.io/vietsub-check/), or download the files and open `index.html` offline. No account, API key, upload or installation is required.

Use **Mở phụ đề** to open your translation, **Chọn bản gốc** to compare a reference track, **Cần xem** to filter warnings and **Lưu câu** to save an edit in memory. Download your work before closing the tab. The interface is in Vietnamese. The Node.js CLI and CSV codes can be used independently.

The checks cover grapheme-aware reading speed, long lines, overlapping cues, invalid durations, possible untranslated Han characters and timing differences by cue order. Split or merged cues need human review. The bundled exercise changes cues 2, 5 and 6 deliberately. The checker does not judge translation quality.

# 📱 Hướng dẫn tạo file `SoThuChi.apk` (không cần cài phần mềm)

Thư mục `app-thu-chi-apk` đã chứa sẵn toàn bộ mã nguồn ứng dụng Android **Sổ Thu Chi** và kịch bản tự động biên dịch ra file `.apk` trên máy chủ miễn phí của GitHub.

## Bước 1: Đưa thư mục lên GitHub (khoảng 2 phút)

| Bước | Thao tác |
|---|---|
| 1 | Mở https://github.com và đăng nhập (nếu chưa có tài khoản thì đăng ký miễn phí) |
| 2 | Bấm nút **+** ở góc trên phải → **New repository** → đặt tên ví dụ `so-thu-chi-apk` → bấm **Create repository** |
| 3 | Tại trang kho vừa tạo, bấm dòng chữ xanh **uploading an existing file** |
| 4 | Mở thư mục `d:\Thuc hanh AI\app-thu-chi-apk` trên máy tính, **chọn tất cả các tệp và thư mục bên trong** (gồm cả thư mục `.github`, `app`, `build.gradle`, `settings.gradle`, `gradle.properties`) rồi kéo thả vào trình duyệt *(Lưu ý: bật hiển thị thư mục ẩn trong Windows Explorer nếu chưa thấy thư mục `.github`)* |
| 5 | Đợi tải lên xong → kéo xuống dưới bấm nút xanh **Commit changes** |

> Nếu bạn có cài Git trên máy tính, có thể chạy 4 lệnh sau trong thư mục `app-thu-chi-apk` thay cho bước kéo thả:
> ```
> git init
> git add .
> git commit -m "Tao app So Thu Chi APK"
> git branch -M main
> git remote add origin https://github.com/<TEN-TAI-KHOAN>/so-thu-chi-apk.git
> git push -u origin main
> ```

## Bước 2: Tải file `SoThuChi.apk`

```mermaid
flowchart LR
  A["Vào tab Actions trên GitHub"] --> B["Chờ dấu tích xanh (~2 phút)"]
  B --> C["Bấm vào dòng build vừa xong"]
  C --> D["Mục Artifacts → bấm SoThuChi-APK"]
  D --> E["Giải nén .zip → lấy SoThuChi.apk"]
```

## Bước 3: Cài lên điện thoại Android

1. Gửi file **`SoThuChi.apk`** sang điện thoại (qua Zalo, Google Drive hoặc cáp USB).
2. Chạm vào file `SoThuChi.apk` trên điện thoại để cài đặt.
3. Nếu điện thoại hỏi quyền **Cài đặt ứng dụng không rõ nguồn gốc** (hoặc *Cảnh báo Play Protect* vì app tự đóng gói chưa đưa lên CH Play), chọn **Cho phép / Vẫn cài đặt**.

## Tính năng riêng của bản APK

- **Chạy offline 100%:** không cần mạng, không cần web, dữ liệu lưu trực tiếp trên máy.
- **Xuất Excel mượt trên Android:** bấm xuất Excel là tự lưu vào thư mục **Tải xuống (Downloads)** và mở bảng chia sẻ để gửi Zalo/Email hoặc mở bằng Excel / Google Trang tính ngay.
- **Khôi phục sao lưu:** hỗ trợ chọn tệp `.json` trực tiếp từ bộ nhớ điện thoại.
- **Nút Quay lại (Back):** đóng bảng nhập liệu hoặc quay về trang chính tự nhiên như app gốc.

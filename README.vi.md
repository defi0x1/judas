# JUDAS

**5 ghế. 1 lá phiếu kín. Có người đang nói dối.**

JUDAS là trò chơi phản bội trực tiếp đứng sau đồng coin **$JUDAS**. Ngồi xuống với 4 người lạ, hứa đủ thứ, rồi bỏ phiếu kín: **trung thành** hay **phản bội**. Bàn nào kết thúc cũng có chuyện để đăng.

[English](README.md) | [Kế hoạch launch](docs/LAUNCH.md) | [API](docs/API.md)

![Sảnh chờ](docs/images/lobby.png)

> **Chơi miễn phí.** Bản này dùng $JUDAS giả. Không cần ví, không có tiền thật và coin chưa launch.

## Chạy trong 2 phút

Cần [Rust](https://rustup.rs) 1.88 trở lên và [Node.js](https://nodejs.org) 22 trở lên.

```sh
git clone git@github.com:defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
cargo run --release
```

Mở <http://127.0.0.1:8787>, chọn tên rồi bấm **Take a seat**. Bot sẽ ngồi vào ghế trống và luôn có nhãn `bot`.

Muốn xem chung kết sớm, cứ 10 phút một lần:

```sh
CHEST_SEED=5000 FINAL_EVERY_MIN=10 FINAL_AT_MIN=0 cargo run --release
```

## Luật chơi

Mỗi người đặt 1.000 $JUDAS. Có 45 giây để nói chuyện và bỏ phiếu. Phiếu không đổi được.

| Kết quả | Ai nhận tiền | Tỷ lệ lý thuyết |
|---|---|---:|
| **Không ai phản bội** | Ai cũng lấy lại phần của mình | 22% |
| **Đúng 1 Judas** | Judas lấy nửa phần của 4 người kia: **+2.000** | 39% |
| **Từ 2 Judas** | Judas mất hết. Một nửa cho người trung thành, 25% đốt, 25% vào rương | 38% |

Không bỏ phiếu thì tính là trung thành.

**Rương 30 đồng bạc:** Judas bị bắt sẽ góp tiền vào rương. Mỗi ngày một lần, lúc 21:00 giờ Việt Nam, **13 người giỏi nhất** ngồi chung một bàn để tranh rương. Muốn vào phải chơi ít nhất 3 bàn công khai trong ngày. Không đủ 13 người thì rương dồn sang hôm sau.

## Tiền đi đâu

- **Tiền trên bàn:** về người thắng, đốt và rương. Team không lấy phần nào.
- **Creator fee:** đến từ người trade coin trên pump.fun sau khi launch. Đây là doanh thu của team, về ví được ghi công khai trên web.

Hai dòng tiền không chạm nhau. Phần đốt là để xem cho vui, đừng trông vào nó để đẩy giá.

## Gắn coin sau khi launch

```sh
JUDAS_MINT=<địa chỉ coin> TEAM_WALLET=<ví nhận fee> cargo run --release
```

Web sẽ tự hiện nút mua trên pump.fun, vốn hoá và volume. Các cài đặt khác nằm trong [README tiếng Anh](README.md#settings).

## Giới hạn cần biết

- Phiếu không sửa được sau khi bỏ, và trình duyệt tự kiểm tra được. Nhưng server vẫn đọc được phiếu sớm.
- Một người có thể mở nhiều tài khoản.
- Cần đặt proxy có HTTPS và giới hạn request phía trước trước khi mở cho mọi người.
- Cần hỏi luật sư trước khi dùng tiền thật.

Đây không phải lời khuyên tài chính. Phần lớn memecoin mới sẽ về 0.

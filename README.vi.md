# JUDAS

Game phản bội cho đồng coin $JUDAS trên Solana. Năm người đặt cọc, trao đổi và bỏ phiếu kín. Người phản bội duy nhất lấy một nửa tiền cọc của mỗi người còn lại.

[English](README.md) | [API](docs/API.md) | [Kế hoạch launch](docs/LAUNCH.md)

![Sảnh](docs/images/lobby.png)

> Chơi miễn phí bằng $JUDAS giả. Không có tiền thật, không có giao dịch. Coin chưa launch.

## Luật chơi

Mỗi người đặt 1.000 $JUDAS và có 45 giây để chọn trung thành hoặc phản bội. Phiếu không đổi được. Không bỏ phiếu được tính là trung thành.

| Kết quả | Người phản bội | Người trung thành |
|---|---|---|
| Tất cả trung thành | Không có | Nhận lại cọc |
| Một người phản bội | +2.000 | −500 mỗi người |
| Từ hai người phản bội | −1.000 mỗi người | Chia 50% số cọc bị mất |

Khi có từ hai người phản bội, 25% số cọc bị mất được đốt và 25% vào rương chung kết.

**Chung kết mỗi ngày.** 13 người dẫn đầu, đã chơi ít nhất 3 bàn công khai, bỏ phiếu để tranh rương mà không cần đặt cọc. Một người phản bội thì lấy một nửa. Từ hai người trở lên thì người trung thành chia một nửa. Phần còn lại được đốt.

![Một bàn sau khi mở phiếu](docs/images/table.png)

## Cài đặt

Cần macOS hoặc Linux, Rust 1.88+, Node.js 22+ và ví Solana như Phantom.

```sh
git clone https://github.com/defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
cargo run --release
```

Mở <http://127.0.0.1:8787>. Bot ngồi vào ghế trống và luôn có nhãn.

## Kiến trúc

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart LR
    W[Ví Solana] -- tin nhắn đã ký --> UI[Web<br>React, TypeScript]
    UI -- JSON API --> S[server.rs]
    subgraph Rust
        S --> A[wallet.rs<br>đăng nhập]
        S --> G[game.rs<br>bàn, chung kết, bot]
        G --> R[rules.rs<br>chia tiền]
        M[main.rs<br>đồng hồ, lưu file] --> G
    end
    M --> F[(judas.json)]
```

Một tiến trình Rust chạy game, API và trang web. Dữ liệu nằm trong bộ nhớ và được lưu ra một file mỗi giây.

- **Đăng nhập:** ví chỉ ký tin nhắn, không ký giao dịch. Người chơi khác không thấy địa chỉ ví.
- **Kiểm chứng phiếu:** mỗi phiếu được công bố dưới dạng mã băm SHA-256 ngay khi bỏ, và trình duyệt kiểm tra lại khi mở phiếu. Server vẫn đọc được phiếu sớm.
- **Doanh thu:** team không lấy tiền từ bàn chơi. Sau khi launch, doanh thu là creator fee trên pump.fun.

## Cấu hình

| Biến | Mặc định | Công dụng |
|---|---|---|
| `SITE_URL` | `http://127.0.0.1:8787` | Địa chỉ công khai, ghi trong tin nhắn đăng nhập. Phải đặt khi đưa lên mạng |
| `ADDR` | `127.0.0.1:8787` | Địa chỉ server lắng nghe |
| `JUDAS_MINT` | không có | Địa chỉ coin. Bật nút mua và số liệu thị trường |
| `TEAM_WALLET` | không có | Ví nhận creator fee, hiện trên web |
| `CHEST_SEED` | `0` | Số trong rương khi tạo game mới |
| `BOTS` | `1` | `0` để tắt bot |
| `VOTE_SECS`, `FINAL_VOTE_SECS` | `45`, `60` | Thời gian bỏ phiếu |
| `FINAL_EVERY_MIN`, `FINAL_AT_MIN` | `1440`, `840` | Khoảng cách giữa các chung kết và giờ bắt đầu, tính bằng phút sau 0 giờ UTC |
| `DATA_DIR`, `WEB_DIR` | `data`, `web/dist` | Thư mục lưu game và web đã build |

Để xem chung kết sớm, chạy với `CHEST_SEED=5000 FINAL_EVERY_MIN=10 FINAL_AT_MIN=0`.

## Giới hạn

- Một người có thể giữ nhiều ghế bằng nhiều ví.
- Chưa giới hạn số request. Khi mở công khai cần proxy có HTTPS và giới hạn request.
- Crash có thể làm mất tối đa một giây chơi.
- Muốn dùng tiền thật cần bỏ phiếu on-chain, audit và tư vấn pháp lý về cờ bạc.

## Kiểm thử

```sh
cargo test
cd web && npm test
```

JUDAS không liên kết với pump.fun. Đây không phải lời khuyên tài chính.

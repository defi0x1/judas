<p align="center"><img src="docs/images/banner.png" alt="JUDAS"></p>

**5 ghế. 1 lá phiếu kín. Có người đang nói dối.**

JUDAS là trò chơi phản bội trực tiếp đứng sau đồng coin **$JUDAS**. Ngồi xuống với 4 người lạ, hứa đủ thứ, rồi bỏ phiếu kín: **trung thành** hay **phản bội**. Bàn nào kết thúc cũng có chuyện để đăng.

[English](README.md) | [Kế hoạch launch](docs/LAUNCH.md) | [API](docs/API.md)

![Năm người hứa trung thành, bỏ phiếu, rồi lật bài: Peter là Judas](docs/images/reveal.gif)

> **Chơi miễn phí.** Bản này dùng $JUDAS giả. Đăng nhập bằng ví Solana, chỉ ký tin nhắn chứ không có giao dịch. Không có tiền thật và coin chưa launch.

## Chạy trong 2 phút

Cần [Rust](https://rustup.rs) 1.88 trở lên và [Node.js](https://nodejs.org) 22 trở lên và trình duyệt có ví Solana như [Phantom](https://phantom.com/download).

```sh
git clone https://github.com/defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
cargo run --release
```

Mở <http://127.0.0.1:8787>, bấm **Take a seat**, connect ví rồi chọn tên. Bot sẽ ngồi vào ghế trống và luôn có nhãn `bot`.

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

## Giao diện

Bố cục quen với dân pump.fun: thanh trên cùng, dải người thắng, feed ở giữa, bảng nhỏ bên phải. Màu thì khác: rượu vang và ánh nến thay cho đen và xanh lá. Đỏ luôn là phản bội hoặc thua, xanh dương luôn là phiếu trung thành.

![Sảnh chờ](docs/images/lobby.png)

![Các bàn vừa lật bài](docs/images/feed.png)

![Trên điện thoại](docs/images/phone.png)

![Màu, nút và chữ](docs/images/theme.png)

JUDAS không phải sản phẩm của pump.fun và không liên kết với họ.

## Đăng nhập bằng ví

- Ví chỉ ký một tin nhắn, không chuyển được tiền và không tốn phí.
- Một ví là một người chơi. Tên và thành tích theo ví trên mọi thiết bị.
- Người khác không thấy địa chỉ ví của bạn. Server có lưu địa chỉ này.
- JUDAS không bao giờ hỏi private key hay cụm từ khôi phục.

pump.fun không cho trang khác dùng đăng nhập của họ, nên không có nút "đăng nhập bằng pump.fun".

## Kiến trúc

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#160B15","primaryColor":"#21121F","primaryTextColor":"#E3E1EA","primaryBorderColor":"#80607A","lineColor":"#A08FA0","clusterBkg":"#1B0E1A","clusterBorder":"#3B2437","titleColor":"#E3E1EA","edgeLabelBackground":"#160B15"}}}%%
flowchart TB
    subgraph browser [Trình duyệt người chơi]
        W[Ví Solana]
        UI[Trang web<br>React, TypeScript]
    end
    subgraph server [Một chương trình Rust]
        API[server.rs<br>API và file web]
        AUTH[wallet.rs<br>kiểm chữ ký]
        GAME[game.rs<br>bàn, chung kết, bot]
        RULES[rules.rs<br>ai được trả tiền]
        CLOCK[main.rs<br>đồng hồ, 4 lần mỗi giây]
    end
    FILE[(judas.json)]
    DEX[DexScreener<br>giá và volume]

    W -- ký một đoạn chữ --> UI
    UI -- "phiếu, chat, sảnh" --> API
    API --> AUTH
    API --> GAME
    GAME --> RULES
    CLOCK -- hết giờ, mở chung kết --> GAME
    CLOCK -- lưu mỗi giây --> FILE
    UI -. sau khi launch .-> DEX

    classDef gold fill:#FFB547,stroke:#FFB547,color:#160B15
    classDef blue fill:#7DB2FF,stroke:#7DB2FF,color:#160B15
    class GAME,RULES gold
    class W,AUTH blue
```

Một chương trình Rust chạy cả luật chơi, API và trang web. Không có database, không gọi blockchain. Luồng chi tiết của một ván nằm trong [README tiếng Anh](README.md#one-round-step-by-step).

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
- Tạo ví mới miễn phí, nên một người vẫn chiếm được nhiều ghế. Sau khi launch, cách chặn là yêu cầu ví giữ $JUDAS mới được vào chung kết. Phần này chưa làm.
- Khi đưa lên mạng phải đặt `SITE_URL` đúng địa chỉ trang, nếu không ví có thể cảnh báo.
- Cần đặt proxy có HTTPS và giới hạn request phía trước trước khi mở cho mọi người.
- Cần hỏi luật sư trước khi dùng tiền thật.

Đây không phải lời khuyên tài chính. Phần lớn memecoin mới sẽ về 0.

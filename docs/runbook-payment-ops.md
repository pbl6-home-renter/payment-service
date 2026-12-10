# Runbook vận hành Payment (P14-08c)

Tài liệu này dành cho người trực vận hành Payment Service: cách đọc log và cảnh báo, cách khoanh vùng lỗi giữa SePay, Gateway, DB và broker, cách backfill an toàn và xử lý giao dịch mơ hồ.

## 1. Lấy log, không cần SSH

1. Vào GitHub repo `payment-service`, mở tab **Actions** rồi chọn **Fetch Payment Logs** và bấm **Run workflow**.
2. Chọn `since` (ví dụ `30m`, `2h`, `1d`) và `filter`:
   - `ops`: chỉ lấy các dòng `event=payment.*`, `event=sepay.*`, `event=outbox.*`.
   - `errors`: chỉ lấy dòng WARN/ERROR.
   - `all`: lấy toàn bộ log container.
3. Đọc trang **Summary** của lần chạy: số dòng ERROR/WARN, số webhook bị từ chối, số cảnh báo, số lỗi theo từng `kind`, snapshot vận hành mới nhất và các cảnh báo trong khoảng thời gian đã chọn. Log đầy đủ nằm trong file đính kèm `payment-logs-<run id>` và được giữ 3 ngày.

Log không chứa raw payload, chữ ký, token hay số tài khoản đầy đủ. Số tài khoản được che thành dạng `******6789`. ID giao dịch SePay được thay bằng fingerprint 12 ký tự. Muốn tìm log của một giao dịch đang xem trên dashboard SePay, tính fingerprint của ID đó rồi tìm `txn=<fingerprint>`:

```sh
printf '%s' 987654 | sha256sum | cut -c1-12
```

## 2. Các sự kiện log

| Sự kiện | Mức | Ý nghĩa |
|---|---|---|
| `sepay.webhook.received` | LOG | Webhook đã được lưu (`outcome=stored`) hoặc là bản lặp (`duplicate`). Dòng log có `receipt`, `status` và `allocation` để lần từ webhook tới receipt rồi tới allocation. |
| `sepay.webhook.failed` | ERROR | Không lưu được giao dịch, endpoint trả 500 để SePay gửi lại. Xem `kind`. |
| `sepay.webhook.auth_failed` | WARN/ERROR | Webhook bị từ chối với `reason` là `missing_headers`, `expired_timestamp`, `bad_signature`, `not_raw_body` hoặc `secret_missing`. |
| `sepay.reconcile.cycle` | LOG/WARN | Tổng kết một vòng đối soát: `accounts`, `failed`, `duration_ms`. |
| `sepay.reconcile.account_failed` | WARN | Một account đối soát lỗi, checkpoint giữ nguyên để lần sau quét lại. Có `kind`, `provider_account` và `account` (đã che). |
| `sepay.reconcile.receipt_stored` | LOG | Job đối soát bù được một giao dịch mà webhook đã bỏ lỡ. |
| `sepay.backfill.completed` / `failed` | LOG/ERROR | Kết quả của lệnh `sepay:backfill`. |
| `outbox.publish_failed` | ERROR | Phát event lên RabbitMQ thất bại; relay sẽ thử lại. |
| `outbox.message_failed` | ERROR | Message đã hết lượt thử và đang chặn các event sau của cùng aggregate. Có `hint` là lệnh requeue. |
| `outbox.save_failed` / `outbox.relay_failed` | ERROR | Relay không đọc hoặc ghi được bảng outbox. |
| `payment.ops.snapshot` | LOG | Mỗi 5 phút: `review_needs`, `review_quarantined`, `review_oldest_age_s`, `outbox_pending`, `outbox_failed`, `outbox_oldest_age_s`, `checkpoint_max_lag_s`, `alerts`. |
| `payment.ops.alert` | WARN | Một ngưỡng bị vượt (xem mục 4). |
| `payment.ops.snapshot_failed` | ERROR | Monitor không đọc được DB. |

## 3. `kind` cho biết lỗi nằm ở đâu

| `kind` | Nguồn lỗi | Cách xử lý |
|---|---|---|
| `sepay_rate_limited` | SePay trả 429 | Thường tự hết. Nếu lặp lại nhiều chu kỳ, tăng `SEPAY_RECONCILIATION_INTERVAL_MS`. Checkpoint không mất. |
| `sepay_unavailable` | SePay trả 5xx, timeout hoặc lỗi mạng | Kiểm trang trạng thái SePay. Job tự quét lại; nếu gián đoạn dài hơn một ngày thì backfill (mục 5). |
| `sepay_auth` | SePay trả 401/403 | Token `SEPAY_SANDBOX_API_TOKEN` sai hoặc hết hạn. Cập nhật `infra/env/payment.env` rồi deploy lại. |
| `sepay_rejected` | SePay trả 4xx khác | Tham số gửi lên không hợp lệ, cần báo dev. |
| `sepay_bad_response` | Dữ liệu SePay sai định dạng hoặc phân trang không khớp | Thường tự hết ở chu kỳ sau. Nếu kéo dài thì báo dev kiểm thay đổi API. |
| `sepay_not_configured` | Thiếu hoặc sai cấu hình SePay | Kiểm `SEPAY_API_BASE` (phải là sandbox) và các biến `SEPAY_*`. |
| `db_error` | PostgreSQL (Supabase) | Kiểm Supabase đã bị pause chưa, có còn kết nối và quota không. Webhook trả 500 nên SePay sẽ tự gửi lại; job đối soát quét lại sau khi DB hoạt động. |
| `broker_error` | RabbitMQ trên edge host | Kiểm container `rabbitmq` và mạng giữa hai host. Outbox giữ message và phát lại khi broker hoạt động. |
| `peer_unavailable` | Tenancy không trả lời | Kiểm container `tenancy`. Receipt đã được lưu; matcher chạy lại khi SePay gửi lại webhook hoặc ở lần đối soát sau. |
| `validation` | Account hết hạn theo dõi trong lúc quét, hoặc tham số backfill sai | Kiểm trạng thái receiving connection hoặc tham số lệnh. |
| `unknown` | Không phân loại được | Tải log `all` và báo dev. |

**Lỗi ở Gateway hoặc Caddy:** nếu SePay báo đã gửi webhook mà Payment không có dòng `sepay.webhook.*` nào, request đã không tới được Payment. Kiểm lịch sử webhook trên dashboard SePay (mã HTTP trả về) và log `caddy` / `api-gateway` trên edge host (workflow deploy của repo `api-gateway`). Trong lúc đó, job đối soát vẫn bù được giao dịch qua API v2.

## 4. Cảnh báo (`payment.ops.alert`)

Ngưỡng cấu hình bằng các biến `PAYMENT_OPS_*` trong `infra/env/payment.env` (giá trị mặc định xem `.env.example`).

| `alert` | Ngưỡng mặc định | Xử lý |
|---|---|---|
| `review_stale` | Receipt `needs_review` / `quarantined` cũ nhất đã quá 24 giờ | Nhắc chủ trọ xử lý trên màn tra soát (P14-07d). Receipt `quarantined` (không rõ account, thiếu khóa nguồn) do vận hành kiểm. |
| `review_spike` | Số receipt chờ tra soát tăng từ 10 trở lên giữa hai lần kiểm | Thường do matcher hoặc Tenancy lỗi, hoặc một account bị cấu hình sai. Tìm `kind` trong các dòng `sepay.webhook.*` gần nhất. |
| `outbox_stale` | Có message PENDING quá 10 phút | Broker không nhận event. Tìm `outbox.publish_failed` để xem lý do. |
| `outbox_failed` | Có message FAILED | Sửa nguyên nhân trước, sau đó requeue (mục 6). |
| `checkpoint_lag` | Checkpoint của account chậm quá 30 phút | Tìm `sepay.reconcile.account_failed` với `provider_account` tương ứng để biết `kind`. Nếu đã chậm quá một ngày thì backfill. |

## 5. Backfill an toàn

Job tự quét bù tối đa một ngày cho mỗi account trong mỗi chu kỳ, kèm 15 phút chồng lấp. Chỉ cần backfill khi gián đoạn dài hoặc cần quét lại một khoảng cũ.

Backfill không thể cộng trùng vì:

- Webhook và API v2 dùng chung use case ingest.
- `UQ_money_receipts_source_key` và `UQ_money_receipts_provider_transaction` bảo đảm mỗi giao dịch chỉ tạo một receipt.
- `UQ_receipt_ledger_entries_receipt_allocation` bảo đảm mỗi receipt chỉ có một allocation.

Chạy lặp cùng một khoảng thời gian là an toàn.

1. Lấy `provider_account` từ dòng `checkpoint_lag` hoặc `account_failed`.
2. Chọn khoảng thời gian: bắt đầu trước thời điểm sự cố khoảng 15 phút, kết thúc ở thời điểm đã qua. Định dạng ISO 8601, chính xác tới giây.
3. Đếm trước khi chạy (Supabase SQL editor, chỉ đọc):

   ```sql
   SELECT status, count(*), sum(amount)
     FROM money_receipts
    WHERE source = 'sepay'
      AND occurred_at BETWEEN '2026-12-01T00:00:00Z' AND '2026-12-03T00:00:00Z'
    GROUP BY status;
   ```

4. Chạy backfill trong container trên internal host:

   ```sh
   docker exec payment npm run sepay:backfill:prod -- <provider-account-id> 2026-12-01T00:00:00Z 2026-12-03T00:00:00Z
   ```

   Lệnh thành công khi in ra `event=sepay.backfill.completed`. Nếu in ra `event=sepay.backfill.failed kind=...`, xử lý theo mục 3 rồi chạy lại đúng khoảng đó.
5. Đếm lại bằng câu SQL ở bước 3. Số receipt chỉ được tăng đúng bằng số giao dịch bị bỏ lỡ. Sau đó kiểm không có bản trùng; hai câu sau phải trả về 0 dòng:

   ```sql
   SELECT source_key, count(*) FROM money_receipts
    WHERE source_key IS NOT NULL GROUP BY source_key HAVING count(*) > 1;

   SELECT receipt_id, count(*) FROM receipt_ledger_entries
    WHERE kind = 'allocation' GROUP BY receipt_id HAVING count(*) > 1;
   ```

## 6. Giao dịch mơ hồ và outbox FAILED

- **Giao dịch mơ hồ** (`review_reason` là `ambiguous`, `missing_source_key` hoặc `unknown_account`): không ghép tay theo số tiền hay thời gian, và không sửa DB trực tiếp. Xử lý qua màn tra soát receipt (P14-07d) để có audit. Nếu cần đối chiếu với SePay, dùng fingerprint `txn` ở mục 1.
- **Outbox FAILED:** sửa nguyên nhân (thường là broker), rồi chạy lệnh in trong `hint`:

  ```sh
  docker exec payment npm run outbox:requeue:prod -- <message-id>
  ```

## 7. Kiểm chứng bằng mô phỏng

| Tình huống | Cách mô phỏng (local hoặc staging) | Kết quả mong đợi |
|---|---|---|
| SePay 429/5xx/401 | Unit test `sepay-http-transaction.reader.spec.ts`. Trên staging: đặt token SePay sai | `sepay.reconcile.account_failed kind=sepay_auth`; checkpoint không tiến, rồi cảnh báo `checkpoint_lag` |
| DB lỗi | Integration test `sepay-webhook-receipt-inbox.spec.ts` (ràng buộc ghi lỗi). Local: dừng Postgres | Webhook trả 500 và log `sepay.webhook.failed kind=db_error`; monitor log `payment.ops.snapshot_failed kind=db_error` |
| Broker tắt | Dừng container RabbitMQ local rồi tạo một allocation | `outbox.publish_failed kind=broker_error`; sau 10 phút có `payment.ops.alert alert=outbox_stale`; bật broker lại thì message được phát |
| Không lộ dữ liệu | Unit test `sepay-webhook-receive.service.spec.ts` và `sepay-webhook-auth.guard.spec.ts` | Log không chứa số tài khoản, ID giao dịch, số tiền, nội dung chuyển khoản hay chữ ký |

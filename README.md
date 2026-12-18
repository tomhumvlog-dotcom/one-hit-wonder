# KMAGRAM

<p align="center">
  <img src="demo.png" width="700">
</p>

Ứng dụng mạng xã hội dạng instagram, lấy cảm hứng về bố cục và trải nghiệm từ
[burakorkmez/threads-clone](https://github.com/burakorkmez/threads-clone), nhưng được xây dựng mới với
FastAPI, PostgreSQL và React/TypeScript.

## Công nghệ

- Backend: FastAPI, SQLAlchemy 2, PostgreSQL, Alembic, JWT access/refresh, Argon2, Ollama (`qwen2.5:3b`), Hugging Face Transformers, ONNX Runtime, RapidOCR, Gemini API.
- Frontend: React 19, TypeScript, Vite, React Router, Lucide icons.
- Hạ tầng: Docker Compose, PostgreSQL 17, Ollama host (`host.docker.internal:11434`), local media storage.
- Chất lượng: pytest, Ruff, TypeScript strict, production build.

## Chạy nhanh bằng Docker

1. Cài [Ollama](https://ollama.com/) trên máy host và tải model kiểm duyệt cục bộ `qwen2.5:3b` (khuyên dùng nếu muốn chạy tầng LLM kiểm duyệt 5 chính sách):

```bash
ollama pull qwen2.5:3b
```

2. Sao chép file cấu hình mẫu và khởi động các container:

```bash
cp .env.example .env
docker compose up --build
```

> Container `api` kết nối tới Ollama trên máy host thông qua `http://host.docker.internal:11434`. Trong lần upload/kiểm duyệt đầu tiên, các model thị giác (`openfake-swinv2-base`, `openfake-swinv2-base-textgraphics-lora`, `image-safety-classifier-xs`) sẽ được tải tự động từ Hugging Face về volume `huggingface_cache`.

Sau khi các container chạy:

- Frontend: http://localhost:5173
- Swagger API: http://localhost:8000/docs
- Health check: http://localhost:8000/health
- PostgreSQL: `localhost:5432`

Tạo dữ liệu demo từ snapshot của 10 hồ sơ Instagrams công khai (40 bài, đúng 4 bài/tài khoản,
kèm ảnh được lưu cục bộ, trả lời và đăng lại mẫu):

```bash
docker compose exec api python -m app.seed
```

Tất cả tài khoản seed dùng mật khẩu `Password123!`; tài khoản quản trị là
`threads / Password123!`. Lệnh seed chạy lặp lại an toàn và tự dọn bộ tài khoản/bài demo cũ.

Snapshot nằm tại `backend/app/seed_data/threads_seed.json`. Để crawl lại 4 bài mới nhất của
10 hồ sơ đã cấu hình và tải media về snapshot:

```bash
cd backend
python -m app.crawl_threads
```

Crawler chỉ đọc hồ sơ công khai. `THREADS_MEDIA_BASE_URL` phải là URL public trỏ tới route
`/uploads` của API (mặc định `http://localhost:8000/uploads`).

> Phần kiểm thử tự động dùng SQLite in-memory để cô lập test. Runtime và migration mặc định vẫn dùng
> PostgreSQL qua `postgresql+psycopg`.

## Chạy từng phần không dùng Docker

Yêu cầu PostgreSQL đang chạy và đã tạo database `threads`.

```powershell
Copy-Item .env.example .env
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

Terminal khác:

```powershell
cd frontend
npm install
npm run dev
```

Khi chạy frontend ngoài Docker, chỉnh `VITE_API_URL` trong `.env` nếu API không ở
`http://localhost:8000/api/v1`.

## API chính

Tất cả route nghiệp vụ dùng prefix `/api/v1`.

| Module | Endpoint tiêu biểu |
| --- | --- |
| Auth | `POST /auth/register`, `/login`, `/logout`, `/refresh`, `/forgot-password`, `/reset-password` |
| User | `POST /users`, `GET/PATCH/DELETE /users/me`, `GET /users/{username}` |
| Follow | `POST/DELETE /users/{id}/follow`, `GET /users/{id}/followers`, `/following` |
| Post | `POST/GET /posts`, `GET/PATCH/DELETE /posts/{id}` |
| Short video | `POST /posts` với `is_short=true`, `GET /feed/shorts` |
| Reply | `POST/GET /posts/{id}/replies`, `PATCH/DELETE /posts/{id}/replies/{reply_id}` |
| Like | `POST/DELETE/GET /posts/{id}/likes` |
| Repost | `POST/DELETE/GET /posts/{id}/reposts` |
| Bookmark | `POST/DELETE /posts/{id}/bookmarks`, `GET /bookmarks` |
| Media | `POST /media`, `GET/DELETE /media/{id}` |
| AI Assistant | `POST /ai/write`, `/ai/caption-image`, `/ai/posts/{id}/fact-check`, `/ask`, `/summarize`, `/suggest-reply` |
| Notification | `GET /notifications`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all` |
| Search | `GET /search/users?q=...`, `GET /search/posts?q=...` |
| Feed | `GET /feed/home`, `/feed/following`, `/feed/shorts`, `/feed/users/{username}`, `/feed/users/{username}/replies`, `/reposts` |
| Report | `POST /reports` |
| Admin | `GET/PATCH /admin/reports`, `GET /admin/moderation-queue`, block/delete post, ban/unban user |

Swagger tại `/docs` là nguồn mô tả đầy đủ request, response, validation và cơ chế Bearer token cho 40
nhóm đường dẫn API.

## Auth và bảo mật

- Mật khẩu được băm bằng Argon2, không lưu plain text.
- Access token sống ngắn; refresh token có `jti`, được lưu trong database, rotate sau mỗi lần refresh và
  revoke khi logout/reset mật khẩu.
- Forgot password luôn trả cùng một thông báo để tránh dò email. Ở `THREADS_DEBUG=true`, reset token được
  trả trong response để phát triển local; production cần nối hook gửi email và để debug là `false`.
- Route admin kiểm tra role ở server; ban/deactivate cũng được kiểm tra tại dependency xác thực.
- Upload giới hạn loại file và kích thước (`THREADS_MAX_UPLOAD_MB`, mặc định 25 MB).
- Short video chỉ nhận đúng một tệp MP4/WebM; giao diện kiểm tra thời lượng tối đa 60 giây trước khi tải lên.

## Hệ thống kiểm duyệt nội dung & an toàn hình ảnh (2 tầng)

### 1. Kiểm tra hình ảnh khi tải lên (`POST /api/v1/media`)

Mọi ảnh tải lên qua `POST /api/v1/media` (không áp dụng cho video) được xử lý song song qua 3 bộ phân tích trước khi lưu DB:

- **Nhận diện ảnh do AI tạo**: dùng model `bendavidsteel/openfake-swinv2-base` (`86.9M` tham số, train trên `ComplexDataLab/OpenFake`) kết hợp adapter `bendavidsteel/openfake-swinv2-base-textgraphics-lora` (giảm báo nhầm ảnh chữ/UI/đồ họa, dùng `temperature=2.0`, tải lazy từ Hugging Face) để tính điểm `ai_score` và gán nhãn minh bạch AI nếu vượt ngưỡng `THREADS_AI_GENERATED_THRESHOLD` (mặc định `0.85`).
- **Phân loại ảnh nhạy cảm (NSFW/NSFL)**: dùng model ONNX `OwenElliott/image-safety-classifier-xs` (`3.04M` tham số) phân loại `sfw` / `nsfw` / `nsfl` (`safety_label`, `safety_score`) dựa trên `THREADS_NSFW_THRESHOLD` và `THREADS_NSFL_THRESHOLD` (mặc định `0.5`). Ảnh nhạy cảm được che mờ trên giao diện và cho phép người dùng chủ động bấm xem hoặc giữ ẩn.
- **Trích xuất văn bản trong ảnh (OCR)**: dùng `RapidOCR` (`rapidocr-onnxruntime`) đọc chữ xuất hiện trên ảnh (`ocr_text`) để đưa vào pipeline kiểm duyệt bài viết.

Nếu model chưa khả dụng hoặc suy luận lỗi, ảnh vẫn được lưu an toàn với giá trị mặc định/fallback thay vì làm gián đoạn luồng tải lên.

### 2. Pipeline kiểm duyệt 5 chính sách cho bài đăng & bình luận

Mỗi bài đăng hoặc bình luận mới/chỉnh sửa được kiểm duyệt theo 5 nhóm chính sách (`nsfw_sexual`, `violence_gore`, `harassment_hate`, `scam_spam`, `ai_transparency`) với 4 hành động (`allow`, `label`, `review`, `block`):

- **Tầng 1 — Tiền lọc nhanh (đồng bộ)**: kiểm tra danh sách từ khóa thô tục/kích động, regex lừa đảo, và điểm NSFW/NSFL nghiêm trọng (`>= 0.85`). Nếu vi phạm mức nặng, hệ thống chặn ngay hoặc đánh dấu chờ duyệt.
- **Tầng 2 — Phân tích ngữ cảnh bằng LLM cục bộ (nền / `BackgroundTasks`)**: kết hợp nội dung văn bản, `ocr_text` trong ảnh và metadata AI/NSFW gửi tới Ollama (`qwen2.5:3b`, JSON schema) để đánh giá sắc thái, phân biệt ẩn dụ/hài hước vô hại với vi phạm thật sự, sau đó hiệu chỉnh ngưỡng quyết định (`THREADS_MODERATION_BLOCK_THRESHOLD=0.85`, `THREADS_MODERATION_REVIEW_THRESHOLD=0.45`). Các bài cần rà soát hoặc bị chặn được đưa vào hàng đợi quản trị (`/admin/moderation-queue`).

Biến môi trường cấu hình chính trong `.env`:

- `THREADS_IMAGE_AUTHENTICITY_MODEL`, `THREADS_IMAGE_AUTHENTICITY_LORA`, `THREADS_IMAGE_AUTHENTICITY_TEMPERATURE`, `THREADS_AI_GENERATED_THRESHOLD`, `THREADS_IMAGE_MODEL_DEVICE`
- `THREADS_IMAGE_SAFETY_MODEL`, `THREADS_NSFW_THRESHOLD`, `THREADS_NSFL_THRESHOLD`
- `THREADS_MODERATION_ENABLED`, `THREADS_OLLAMA_BASE_URL`, `THREADS_OLLAMA_MODEL`

## Gemini AI Assistant

AI Assistant là tính năng opt-in theo từng tài khoản và mặc định tắt. Người dùng bật hoặc tắt trong trang
**Cài đặt**. Khi tắt, frontend ẩn các công cụ AI và backend từ chối toàn bộ endpoint AI của tài khoản đó.
Mỗi người dùng nhập Google API key của riêng họ trong **Cài đặt**. Backend mã hóa key trước khi lưu database,
chỉ trả về trạng thái đã/chưa cấu hình và không bao giờ trả lại giá trị key cho frontend. Biến
`THREADS_API_KEY_ENCRYPTION_SECRET` phải được giữ ổn định; nếu không cấu hình, ứng dụng dùng
`THREADS_JWT_SECRET` để dẫn xuất khóa mã hóa.

Model caption ảnh được tải lazy từ Hugging Face ở lần dùng đầu tiên và dùng chung volume cache:

```dotenv
THREADS_GEMINI_MODEL=gemini-2.5-flash
THREADS_FLORENCE_MODEL=florence-community/Florence-2-large
```

Các chức năng:

- Fact-check bài đăng bằng Gemini kết hợp Google Search grounding, kèm nguồn và cảnh báo kết quả chỉ mang
  tính tham khảo.
- Viết lại, sửa chính tả, rút gọn và đổi giọng bài viết ngay trong Composer.
- Hỏi đáp RAG trên nội dung một bài đăng và phản hồi của bài đăng đó.
- Tóm tắt quan điểm đồng thuận, bất đồng và vấn đề còn bỏ ngỏ trong bài đăng.
- Sinh ba gợi ý phản hồi theo các sắc thái khác nhau.
- Trò chuyện để tạo và tinh chỉnh caption theo phong cách người dùng yêu cầu. Florence-2-large tạo mô tả
  tiếng Anh ban đầu từ ảnh bằng pipeline `image-text-to-text`, sau đó Gemini kết hợp mô tả này với yêu cầu
  trong cuộc trò chuyện để viết caption cuối. Ứng dụng dùng checkpoint
  `florence-community/Florence-2-large`, bản native Transformers của Florence-2, để tương thích
  Transformers v5 và không phải thực thi remote code.

Ngữ cảnh RAG được giới hạn bởi `THREADS_AI_MAX_CONTEXT_REPLIES` (mặc định 100) và
`THREADS_AI_MAX_CONTEXT_CHARS` (mặc định 30000). Dữ liệu bài đăng/phản hồi được đánh dấu là nội dung
không tin cậy trong system instruction để giảm rủi ro prompt injection. Nội dung gửi tới AI sẽ được chuyển
đến dịch vụ Google Gemini; giao diện Cài đặt thông báo rõ điều này trước khi người dùng bật tính năng.

## Database

Schema gồm các bảng `users`, `refresh_tokens`, `password_reset_tokens`, `posts`, `replies`, `likes`,
`follows`, `reposts`, `bookmarks`, `media`, `notifications`, `reports`. Foreign key dùng cascade phù hợp;
các quan hệ social có composite primary key để ngăn thao tác trùng.

Tạo migration mới sau khi chỉnh model:

```bash
cd backend
alembic revision --autogenerate -m "describe change"
alembic upgrade head
```

## Kiểm thử

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
.\.venv\Scripts\python.exe -m ruff check app tests alembic

cd ..\frontend
npm run build
```

Test hiện bao phủ đăng ký/đăng nhập/refresh/reset mật khẩu, hồ sơ, post, reply, like, repost, bookmark,
feed, follow, notification, nhận diện ảnh AI/NSFW/OCR, pipeline kiểm duyệt 2 tầng, report và hàng đợi kiểm duyệt admin.

Chạy benchmark đánh giá mô hình kiểm duyệt & phân loại ảnh:

```bash
docker compose exec api python scripts/evaluate_moderation.py
```

## Cấu trúc

```text
backend/
  app/                  FastAPI app, models, schema, service, moderation và routers
  alembic/              Migration database
  scripts/              Script đánh giá & benchmark kiểm duyệt
  tests/                API integration tests với database cô lập
frontend/
  src/components/       App shell, composer, post, moderation badges, states dùng chung
  src/pages/            Auth, feed, profile, search, activity, settings, admin
docker-compose.yml      Web + API + PostgreSQL
```

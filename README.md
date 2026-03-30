# freepik2api

Freepik AI Image Generator를 API로 사용할 수 있게 해주는 리버스 프록시 서버.

Freepik 무료 계정의 쿠키만으로 AI 이미지 생성 API를 사용할 수 있습니다. Turnstile 우회 필요 없음 (서버에서 검증하지 않음).

## 지원 모델

- Nano Banana Pro (무료)
- Nano Banana 2 (무료)
- Imagen 3 (Auto 모드 시 자동 선택)
- 기타 Freepik에서 지원하는 모든 모델

## 빠른 시작

### Docker (권장)

```bash
git clone https://github.com/woghks90729072/freepik2api.git
cd freepik2api
cp .env.example .env
# .env 파일에 쿠키 입력
docker-compose up -d
```

### Node.js

```bash
git clone https://github.com/woghks90729072/freepik2api.git
cd freepik2api
npm install
export COOKIE="your_cookie_here"
npm start
```

## 쿠키 가져오기

1. [Freepik](https://www.freepik.com) 로그인 (무료 계정 가능)
2. 브라우저 DevTools 열기 (F12)
3. Application → Cookies → `www.freepik.com`
4. 다음 쿠키 값들을 복사:
   - `XSRF-TOKEN`
   - `UID`
   - `GRID`
   - `_fc`
   - `_fcid`
   - `FP_MBL_NEW`
   - `FP_TE`
5. `.env` 파일에 세미콜론으로 구분하여 입력

## API 엔드포인트

### `POST /v1/images/generate`

이미지 생성 (기본 엔드포인트)

```bash
curl -X POST http://localhost:3000/v1/images/generate \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "a cute cat sitting on a cloud",
    "num_images": 4,
    "aspect_ratio": "1:1",
    "size": "1024x1024",
    "mode": "auto"
  }'
```

**응답:**

```json
{
  "success": true,
  "data": [
    {
      "url": "https://pikaso.cdnpk.net/private/production/.../render.png?token=...",
      "preview": "https://pikaso.cdnpk.net/private/production/.../render-preview.jpg?token=...",
      "prompt": "a cute cat sitting on a cloud, fluffy fur, pastel colors...",
      "model": "imagen3",
      "seed": "123456",
      "width": 1024,
      "height": 1024
    }
  ]
}
```

### `POST /v1/images/generations` (OpenAI 호환)

OpenAI API 호환 엔드포인트. 다른 도구에서 바로 사용 가능.

```bash
curl -X POST http://localhost:3000/v1/images/generations \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "a sunset over mountains",
    "n": 2,
    "size": "1024x1024"
  }'
```

### `GET /v1/account/wallet`

크레딧 잔액 확인

### `GET /v1/account/limits`

사용량 제한 확인

## 파라미터

| 파라미터 | 타입 | 기본값 | 설명 |
|---------|------|--------|------|
| `prompt` | string | (필수) | 이미지 설명 |
| `num_images` / `n` | number | 1 | 생성 이미지 수 (1-4) |
| `aspect_ratio` | string | "1:1" | 비율 (1:1, 16:9, 9:16, 4:3, 3:4) |
| `size` | string | "1024x1024" | 이미지 크기 |
| `mode` | string | "auto" | 모델 선택 모드 |
| `negative_prompt` | string | "" | 네거티브 프롬프트 |
| `seed` | number | random | 시드 값 |

## 작동 원리

```
Client → freepik2api → Freepik API
                          │
  1. POST /pikaso/api/start-tti-v2   (생성 초기화, request_tokens 수령)
  2. POST /pikaso/api/render/v4       (이미지별 렌더링 요청)
  3. GET  /pikaso/api/creations       (완료까지 폴링)
                          │
Client ← freepik2api ← CDN URL (이미지)
```

## 주의사항

- 쿠키는 주기적으로 만료됩니다. 만료 시 재로그인 후 쿠키를 갱신하세요.
- Freepik 이용약관에 따라 사용에 제한이 있을 수 있습니다.
- 개인 학습/연구 목적으로만 사용하세요.

## License

MIT

# 설정 순서

채울 곳은 **`app/assets/config.js` 세 줄**뿐입니다.
전부 공개되어도 되는 값이라 깃허브에 올라가도 괜찮습니다.

> **지금 안 해도 됩니다.**
> 비워두면 "이 브라우저에만 저장" 모드로 전부 돌아갑니다.
> 지도 키가 없으면 지도 자리에 안내판이 뜨고 목록·투표는 그대로 됩니다.

---

## 1. Supabase — 데이터 저장소 (약 10분)

### 프로젝트 만들기
1. [supabase.com](https://supabase.com) 가입 (GitHub 계정으로 가능)
2. **New project**
   - Name: 아무거나 (예: `trip`)
   - Database Password: 자동 생성 (우리는 안 씁니다)
   - **Region: `Northeast Asia (Seoul)`** ← 속도 때문에 중요
3. 생성에 2~3분

### 주소와 키 복사

**Project Settings → 왼쪽 사이드바의 `API Keys`**

> ⚠️ **`General` 페이지에는 키가 없습니다.** Supabase 가 메뉴를 옮겼습니다.
> `JWT Keys` 도 아닙니다. **`API Keys`** 입니다.

| Supabase 화면 | `config.js` |
|---|---|
| **anon** `public` (또는 **Publishable key** `sb_publishable_…`) | `SUPABASE_ANON_KEY` |

> ⚠️ 같은 페이지의 **`service_role`** / **Secret key** 는 **절대 쓰지 마세요.**
> 모든 보안을 무시하는 키라서 브라우저에 넣으면 누구나 전체 데이터를 지울 수 있습니다.

**`SUPABASE_URL`** 은 **General 페이지의 Project ID** 로 바로 만들 수 있습니다:

```
https://<ProjectID>.supabase.co
```

#### 이 프로젝트의 실제 값

이미 만들어두신 프로젝트 기준입니다 (2026-11-19 확인):

```js
export const SUPABASE_URL = "https://iprdjwxcqwtqvksponlg.supabase.co";
```

그리고 **나중에 카카오에 넣을 Redirect URI** 도 지금 확정됩니다. 미리 복사해두세요:

```
https://iprdjwxcqwtqvksponlg.supabase.co/auth/v1/callback
```

### 표 만들기

여행방·장소·투표를 담을 **빈 표**를 만드는 단계입니다.
긴 글이 적힌 파일 3개를 **순서대로** 복사해서 붙여넣고 실행하면 끝입니다.

왼쪽 메뉴 **SQL Editor** → **New query**

아래 링크를 열고 오른쪽 위 **복사 아이콘(Copy raw file)** 을 누른 뒤,
SQL Editor 에 붙여넣고 **Run** (또는 Ctrl+Enter):

| 순서 | 파일 | 하는 일 |
|---|---|---|
| 1 | [`0001_schema.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0001_schema.sql) | 표를 만듭니다 |
| 2 | [`0002_rpc.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0002_rpc.sql) | 방 만들기·입장·투표 기능 |
| 3 | [`0003_room_peek.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0003_room_peek.sql) | 비밀번호 화면에 여행 이름 띄우기 |

**하나씩, 순서대로** 하세요. 2번이 1번의 표를 쓰고 3번이 2번을 쓰기 때문에
순서가 바뀌면 "없는 표입니다" 오류가 납니다.

매번 **New query** 로 새 창을 여는 게 안전합니다 (앞 내용이 섞이지 않게).

셋 다 **Success. No rows returned** 가 뜨면 정상입니다.
결과가 비어 있는 게 맞습니다 — 표를 "만드는" 명령이라 보여줄 내용이 없습니다.

여러 번 실행해도 안전하니, 중간에 헷갈리면 1번부터 다시 하셔도 됩니다.

### 제대로 들어갔는지 확인 (30초)

> SQL Editor 는 중간에 멈춰도 앞부분까지는 저장합니다.
> 그래서 **Success 를 봤어도 뒷부분이 빠졌을 수 있고**, 그 상태로는
> 나중에 방을 만드는 순간에야 터집니다. 먼저 걸러내는 게 낫습니다.

[`supabase/check.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/check.sql)
을 복사해 **New query** 에 붙여넣고 Run.

표가 하나 나오고 **열 줄이 전부 ✅ 면 정상**입니다.
❌ 가 있으면 설명 칸에 뭐가 빠졌는지 이름이 찍힙니다 — 그 파일만 다시 Run 하세요.

아무것도 바꾸지 않고 읽기만 하므로 몇 번을 돌려도 안전합니다.

---

## 2. 카카오 — 지도와 로그인 (약 10분)

### 앱 만들기
1. [developers.kakao.com](https://developers.kakao.com) 카톡 계정으로 로그인
2. **내 애플리케이션 → 애플리케이션 추가하기**
3. **앱 키 → JavaScript 키** → `config.js` 의 `KAKAO_JS_KEY`

> ⚠️ 옆에 있는 **REST API 키가 아닙니다.** 지도는 JavaScript 키만 받습니다.

4. **앱 → 플랫폼 키 → `Default JS Key`** 카드의 **JavaScript SDK 도메인**에 등록
   - `https://heehiii.github.io`
   - `http://localhost:8080` ← 없으면 로컬 테스트가 조용히 실패합니다
   - 입력 후 **맨 아래 저장** 까지 눌러야 반영됩니다

   > ⚠️ 옛 안내서에 나오는 "플랫폼 → Web" 메뉴는 없어졌습니다.
   > 이제 **키마다** 도메인을 붙이고, **REST API 키 카드에 등록하면 지도는
   > 그대로 안 뜹니다.** 반드시 JavaScript 키 카드에 넣으세요.

5. **제품 설정 → 카카오맵 → 사용 설정 ON** ← **가장 많이 빠뜨리는 단계**

   > 도메인만 등록하고 이걸 안 켜면 `sdk.js` 가 **401** 로 거부되고,
   > 화면에는 아무 설명 없이 지도만 안 뜹니다. 콘솔에만
   > `[지도] SDK 를 불러오지 못했습니다` 가 찍힙니다.
   >
   > 카카오가 2026년에 이용 절차를 바꾸면서 생긴 단계입니다.
   > → <https://developers.kakao.com/docs/ko/kakaomap/common>
   >
   > 첫 번째 앱은 무료 사용량이 붙습니다. 비즈월렛·결제수단은
   > **두 번째 앱부터** 필요하므로 지금은 신경 쓰지 않아도 됩니다.

### 카카오 로그인 (비즈앱 전환 필요)

**지도와 로그인은 다른 제품입니다.** 지도만 쓰려면 여기는 안 하셔도 됩니다.

Supabase 의 카카오 로그인은 세 항목을 **항상 한 묶음으로** 요청하고,
우리가 뺄 수 없습니다 — `account_email`, `profile_image`, `profile_nickname`.
그중 이메일이 **비즈앱**을 요구합니다.

→ [supabase/supabase#36878](https://github.com/supabase/supabase/issues/36878)

#### 6) 비즈 앱으로 전환

**앱 → 일반 → 비즈니스 정보 → [개인 개발자 비즈 앱 전환]**

사업자등록번호 없이 본인인증으로 됩니다. 전환 목적을 고르는 칸에서는
**이메일 관련 선택지**를 그대로 고르세요 — `직접 입력`으로 같은 말을 적으면
사람이 읽는 줄로 넘어가 느려집니다.

설명을 쓰는 칸이 있으면:

> 여행 계획 공유 서비스의 회원 로그인에 카카오 로그인을 사용합니다.
> 로그인 처리는 Supabase Auth 로 구현했는데, 해당 라이브러리가
> 카카오계정 이메일을 필수 항목으로 요청합니다.
> 이메일은 회원 식별 용도로만 사용하며, 마케팅 발송이나 제3자 제공에는
> 사용하지 않습니다.

> **전환됐는지 확인하는 법**: 동의항목에서 `카카오계정(이메일)` 이
> "권한 없음" 이 아니라 설정 가능한 상태로 풀렸으면 된 겁니다.

#### 7) 동의항목 — 셋 다 설정해야 합니다

**제품 설정 → 카카오 로그인 → 동의항목**

| 항목 | ID | 설정 |
|---|---|---|
| 닉네임 | `profile_nickname` | **필수 동의** |
| 카카오계정(이메일) | `account_email` | **필수 동의** |
| 프로필 사진 | `profile_image` | **선택 동의** |

> ⚠️ **프로필 사진을 "사용 안 함"으로 두면 `KOE205` 가 납니다.**
> Supabase 가 요청하는 세 개 중 하나라도 설정이 안 되어 있으면 거부됩니다.
> 실제로 이걸 못 찾아서 한참 헤맸습니다. 이메일만 신경 쓰다 보면 놓칩니다.
>
> 프로필 사진은 **선택 동의면 충분합니다.** Supabase 가 실제로 쓰지 않고,
> "요청해도 되는 항목"이기만 하면 됩니다. 이메일은 계정을 만들 때 실제로
> 쓰이므로 필수여야 합니다.

#### 8) Redirect URI — ★ REST API 키 쪽에 넣어야 합니다

**앱 → 플랫폼 키 → `REST API 키` 카드** → **카카오 로그인 리다이렉트 URI**

```
https://iprdjwxcqwtqvksponlg.supabase.co/auth/v1/callback
```

넣고 **맨 아래 저장**.

> ⚠️ **이게 이 문서에서 제일 찾기 어려운 함정입니다.**
>
> 카카오는 이제 **키마다** 리다이렉트 URI 를 따로 가집니다. 그런데 지도
> 설정 때문에 **JavaScript 키 카드**를 열어 둔 상태라, 거기 있는 똑같이
> 생긴 칸에 넣기 쉽습니다. 그러면 저장은 되는데 로그인은 계속
> **KOE006 (등록하지 않은 리다이렉트 URI)** 입니다.
>
> 로그인 요청에 실려 가는 `client_id` 는 **REST API 키**입니다.
> 그러니 리다이렉트 URI 도 **REST API 키 카드**에 있어야 합니다.
>
> 확인하는 법: KOE006 페이지의 **주소창**에 `client_id=` 가 보입니다.
> 그 값이 어느 키인지 보면 어디에 넣어야 하는지 바로 압니다.

> ⚠️ 그리고 **GitHub Pages 주소가 아닙니다.** Supabase 콜백 주소입니다.

#### 9) 활성화와 Client Secret

- **카카오 로그인 → 활성화 ON**
- **카카오 로그인 → 보안 → Client Secret** 생성 → **코드 활성화: 사용함**

#### 10) config.js

```js
export const LOGIN_PROVIDER = "kakao";   // "google" | "github" | "kakao"
```

---

### 로그인을 바꿔보고 싶을 때 — `?login=`

기본값을 바꾸기 전에 **먼저 시험해볼 수 있습니다.** 주소 끝에 붙이세요:

```
https://heehiii.github.io/gangneung505/app/?login=kakao
```

그 한 번만 카카오로 가고, `config.js` 의 기본값은 그대로입니다. 안 되더라도
평소 쓰던 로그인은 멀쩡합니다. `google` · `github` · `kakao` 만 받습니다.

> **로그인 화면이 안 뜨고 방이 바로 만들어진다면** 이미 로그인된 상태입니다.
> "내 여행방" 칸의 **로그아웃**을 먼저 누르세요. 주소는 그대로 유지한 채
> 새로고침되므로, 이어서 바로 새 수단으로 들어가집니다.

> ⚠️ **로그인 수단을 바꾸면 Supabase 입장에서는 다른 사람입니다.**
> 깃허브로 만든 방은 카카오 계정의 "내 여행방"에 안 보입니다. 친구들은
> 링크와 비밀번호로 그대로 들어가지만, 방장의 비밀번호 변경·방 삭제는
> 원래 계정에서만 됩니다. **진짜 사용자가 생기기 전에** 정하세요.

---

## 3. 둘을 잇기

10. Supabase → **Authentication → Providers → Kakao** 활성화
   - 카카오 **REST API 키** + **Client Secret** 붙여넣기
11. Supabase → **Authentication → URL Configuration**
    - Site URL: `https://heehiii.github.io/gangneung505/app/`
    - Redirect URLs 에 추가:
      - `https://heehiii.github.io/gangneung505/app/**`
      - `http://localhost:8080/**`

> ⚠️ 여기에 없으면 Supabase 가 사용자를 **조용히** 되돌려보내고 방이 안 만들어집니다.
> 오류 메시지가 안 떠서 찾기 어려운 증상입니다.

---

## 선택 — 지도를 네이버로 바꾸기

`config.js` 의 **`MAP_PROVIDER` 한 줄**로 바뀝니다. 다른 파일은 안 건드립니다.

```js
export const MAP_PROVIDER = "naver";
export const NAVER_KEY_ID = "여기에 Client ID";
```

### 먼저 알아야 하는 것 세 가지

**① 신용카드 등록이 필수입니다.**
네이버 클라우드 플랫폼은 가입할 때 결제수단을 요구합니다.
지도는 건당 0.1원이고 대표계정 **월 600만건이 무료**라 우리 사용량으로는
계속 0원일 겁니다. 그래도 카드를 걸어두는 상태가 됩니다.
콘솔에 **한도 설정**이 있으니 켜두세요.

> 2025-07-01 부터 일부 지도 API 의 무료 이용량이 끝났다는 공지가
> 한 번 있었습니다. 어느 상품까지인지가 아직 흐릿하니, 바꾸기 전에
> 콘솔의 요금 안내를 한 번 보세요.

**② 이름으로 장소 검색은 설정을 하나 더 해야 합니다.**
네이버 지도 SDK 에는 **상호명 검색이 없습니다.** 주소→좌표 변환만 있습니다.
상호명 검색은 "**지역 검색**" 이라는 다른 제품이고, Client Secret 이 필요해서
브라우저에 둘 수 없습니다 — Edge Function 을 거쳐야 합니다.
아래 "네이버로 이름 검색까지" 에 적어뒀습니다.

안 해도 **링크 붙여넣기**와 **지도에서 찍기**로 장소를 넣을 수 있고,
화면에도 그렇게 적힙니다.

**③ 이미 만들어진 방은 그대로 돕니다.**
저장된 좌표는 어느 지도든 같은 위경도입니다. 다만 `kakao_place_id` 로
걸어둔 "중복 추가 막기"는 카카오로 넣은 장소에만 걸립니다.

### Client ID 받기

1. [ncloud.com](https://www.ncloud.com) 가입 → **결제수단 등록**
2. **Console → Services → Application Services → Maps** → 이용 신청
3. **Application 등록**
   - **Dynamic Map 을 체크** ← **가장 많이 빠뜨리는 단계**

     > 빠지면 `429 (Quota Exceed)` 가 나고 지도만 안 뜹니다.
     > [공식 문서](https://navermaps.github.io/maps.js.ncp/docs/tutorial-1-Getting-Client-ID.html)에
     > 그렇게 적혀 있습니다.

   - **서비스 URL** 에 아래 둘을 등록 (**포트와 경로는 빼고**, 최대 10개)
     - `https://heehiii.github.io`
     - `http://localhost`
4. 목록에서 **[인증 정보]** → **Client ID** 복사 → `NAVER_KEY_ID`

> ⚠️ 같은 화면의 **Client Secret 은 `config.js` 에 넣지 마세요.**
> 지도는 Client ID 만 씁니다. Secret 은 서버용입니다.

### 바꾸기 전에 휴대폰에서 한 번 시험하기

**설정을 고치지 않고** 주소에 `&map=naver` 를 붙여서 열어보세요.

```
https://heehiii.github.io/gangneung505/app/room.html?r=742GGJQRB&map=naver
```

`&map=kakao` 로 되돌려 볼 수도 있습니다. 이 값은 **저장되지 않으므로**
친구들에게 보낸 링크에는 영향이 없습니다.

> 왜 이렇게 하나: `MAP_PROVIDER` 를 바꿔서 확인하면, 안 될 경우
> (서비스 URL 누락 · Dynamic Map 미선택 · 429) 그동안 **모두가**
> 지도를 못 봅니다. 로그인 시험용 `?login=` 과 같은 방식입니다.

지도가 제대로 뜨는 걸 확인한 뒤에 `MAP_PROVIDER` 를 고치세요.
`bash tests/run-all.sh` 가 **반쪽만 바꾼 상태**(`"naver"` 인데 Client ID 가 빔)를
잡아줍니다.

---

## 선택 — 네이버로 이름 검색까지

"초당순두부" 를 쳐서 바로 카드로 넣는 기능입니다. 위 지도만 바꾸면
이게 쉬는 상태가 되므로, 많이 쓰시면 같이 해두세요.

### 왜 설정이 하나 더 필요한가

| | 카카오 | 네이버 |
|---|---|---|
| 지도 | JavaScript 키 | Maps Client ID |
| 이름 검색 | **같은 키로 됨** | **다른 상품** (지역 검색) |
| 열쇠 | 공개 가능 (도메인 잠금) | **Client Secret 필요** |

Secret 은 브라우저에 둘 수 없습니다 — 누구나 사장님 할당량을 쓰게 되니까요.
그래서 작은 서버(Edge Function)가 대신 부릅니다.

### ① 열쇠 받기 — NCP 의 NAVER API HUB

NCP Console → **Services → AI·NAVER API → NAVER API HUB** → 이용 신청
→ **지역 검색(Local Search)** 켜기 → 인증 정보에서 **Client ID / Client Secret**

> ⚠️ **`developers.naver.com` 이 아닙니다.**
> 그쪽은 "검색 API 신규 제휴는 받지 않습니다" 라고 나옵니다 — 맞습니다.
> 검색 API 신규 발급이 **2026-07-31 에 끝났고** NCP 의 API HUB 로
> 옮겨졌습니다. 기존 키는 2027-06-30 까지만 돕니다.
> 블로그에 `openapi.naver.com` + `X-Naver-Client-Id` 로 된 글이 많은데
> 그건 옛 방식입니다.

> ⚠️ **지도용 Client ID 와 다른 값입니다.** 지도는 Maps, 검색은 API HUB.

### ② SQL 올리기

`supabase/apply-now.sql` 을 SQL Editor 에서 한 번 돌리세요 (0015 가 들어 있습니다).
여러 번 돌려도 안전합니다.

### ③ Edge Function 올리기

`supabase/functions/naver-search/index.ts` 를 올립니다. 이름은 아무거나 좋고,
그 이름을 `config.js` 의 `NAVER_SEARCH_FN` 에 적으면 됩니다.

올린 뒤 **Edge Functions → 그 함수 → Settings → Verify JWT 를 꺼주세요.**
안 끄면 401 이 나고 화면에 그렇게 적힙니다.

### ④ 비밀 넣기

Supabase → **Edge Functions → Secrets**.

**`Name` 과 `Value` 는 따로 된 칸이고, 두 개를 따로 만듭니다.**

하나 적고 **Add another** 를 누르면 칸이 하나 더 생깁니다.

| | Name | Value |
|---|---|---|
| 첫 번째 | `NAVER_SEARCH_ID` | API HUB 의 **Client ID 값만** |
| 두 번째 | `NAVER_SEARCH_SECRET` | API HUB 의 **Client Secret 값만** |

→ **Save**

> ⚠️ **`Value` 칸에 이름이나 `=` 를 같이 넣지 마세요.**
>
> ```
> ✗ NAVER_SEARCH_ID = abc123      ← 이 줄 전체가 값이 돼버립니다
> ✓ abc123                        ← 값만
> ```
>
> 그러면 함수가 네이버에 `NAVER_SEARCH_ID = abc123` 을 열쇠라고 보내서
> "네이버가 열쇠를 받아주지 않았어요" 가 뜹니다.

> ⚠️ **Secret 은 `config.js` 에 넣지 마세요.** `config.js` 는 누구나 볼 수
> 있습니다. 여기 Secrets 에만 넣으면 브라우저로 나가지 않습니다.

> 저장하면 값을 다시 볼 수 없습니다. 필요하면 NCP 콘솔의 인증 정보에서
> 다시 보면 되니, 따로 적어두지 않아도 됩니다.

### ⑤ `config.js` 에 함수 이름

```js
export const NAVER_SEARCH_FN = "naver-search";
```

### 알아두실 것

- **한 번에 5곳까지입니다.** 네이버 지역 검색은 `display` 가 1~5 이고
  더 넘겨볼 수도 없습니다(카카오는 15곳). 결과가 꽉 차면 화면이
  "더 정확한 이름으로 찾아보세요" 를 띄웁니다.
- **식당·카페가 저절로 갈립니다.** 네이버는 분류를 `"카페,디저트 > 카페"`
  처럼 글자로 줘서, 검색해서 넣는 순간 카페는 카페로 들어갑니다.
  (수정 버튼이 필요했던 그 이유가 풀립니다 — 버튼은 그대로 둡니다)
- **지역 안에서만 찾지 못합니다.** 네이버 지역 검색에는 범위가 없어서
  "횟집" 으로 치면 부산 가게가 섞일 수 있습니다. 섞이면 카드에
  "지역 밖" 으로 표시됩니다.
- **한 방에 한 시간 120번**까지 검색할 수 있습니다. 넘기면 잠깐 멈춥니다
  (방 하나가 사장님 하루 할당량을 태우지 못하게).
- 안 올려도 링크 붙여넣기와 지도에서 찍기는 그대로 됩니다.

---

## 선택 — 일정 탭에 "진짜" 이동시간

지금 일정 탭은 **직선거리 × 우회계수 ÷ 속도**로 시간을 짐작합니다.
네이버 길찾기를 붙이면 실시간 교통을 반영한 진짜 시간이 나옵니다.

### 먼저 알아야 하는 것 두 가지

**① 자동차만 됩니다.**
대중교통과 도보는 **API 가 아예 없습니다** — 네이버는 앱을 띄우는
주소 방식만 제공합니다. 그래서 자차로 짠 일정만 진짜 시간이 되고,
나머지는 계속 추정입니다. 화면이 어느 쪽인지 적습니다.

**② 순서는 안 짜줍니다.**
길찾기는 **준 순서대로** 돌 뿐입니다. "어느 순서가 빠른가"는 여전히
우리가 풉니다. 그래서 이렇게 돕니다 — 추정으로 순서를 정하고,
그 순서의 진짜 시간을 물어서 다시 짭니다. 가끔 순서가 조금 바뀌는데,
추정이 틀렸던 구간이 드러난 것이라 그쪽이 맞습니다.

### 얻는 것

| | |
|---|---|
| 소요시간 | 실시간 교통 반영 |
| 거리 | 실제 주행 거리 |
| 유류비·통행료 | 정산 탭에 그대로 쓸 수 있습니다 |

### 켜는 법

**① NCP Console → Maps → Application 수정 → `Directions 15` 체크**
지도 Dynamic Map 과 **같은 화면**입니다.

**② `supabase/apply-now.sql` 한 번 돌리기** (0016 이 들어 있습니다)

**③ `supabase/functions/naver-route` 올리고 Verify JWT 끄기**
`index.ts` 라는 이름의 파일 하나면 됩니다.

**④ Secrets 두 개** — Name 과 Value 는 따로 된 칸입니다

| | Name | Value |
|---|---|---|
| 첫 번째 | `NAVER_MAP_ID` | Maps 의 **Client ID 값만** |
| 두 번째 | `NAVER_MAP_SECRET` | Maps 의 **Client Secret 값만** |

> ⚠️ 지도(브라우저)는 Client ID 만 씁니다. 길찾기는 서버 API 라
> Secret 도 필요합니다. `config.js` 에는 절대 넣지 마세요.
>
> ⚠️ 장소 검색 열쇠(`NAVER_SEARCH_*`)와 **다른 값**입니다.
> 검색은 NAVER API HUB, 길찾기는 Maps — 다른 상품입니다.

**⑤ `config.js`**

```js
export const NAVER_ROUTE_FN = "naver-route";
```

### 돈 얘기

**이것만 과금됩니다.** 지도와 장소 검색은 무료 구간이 넉넉한데
Directions 는 부를 때마다 돈이 나갑니다.

일정을 한 번 짜면 **날짜 수만큼** 부릅니다(2박 3일이면 3번).
한 방에 **시간당 60번**으로 막아뒀습니다 — 4일 일정을 15번 다시
짤 수 있는 양이라, 평범하게 쓰면 닿지 않습니다.

안 켜도 일정은 지금처럼 나옵니다. 화면에 "거리로 센 어림"이라고
적힐 뿐입니다.

---

## 선택 — 짧은 링크 자동으로 풀기

`naver.me` 같은 **짧은 주소**를 붙여넣어도 위치를 찾아주게 하는 기능입니다.
**안 해도 됩니다** — 안 하면 지금처럼 "이름으로 검색 / 주소 붙여넣기 /
지도에서 찍기" 로 동작합니다.

> **왜 서버가 필요한가**: 짧은 주소는 열어봐야 진짜 주소를 알 수 있는데,
> 브라우저는 보안상 남의 사이트의 응답 헤더를 읽을 수 없습니다.
> 그래서 작은 서버 조각이 대신 따라가 줍니다. 페이지 내용은 받지 않고
> **"어디로 넘어가는지"만** 봅니다.

### 1) 표 하나 더 만들기

[`0007_resolve.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0007_resolve.sql)
을 SQL Editor 에 붙여넣고 Run.

### 2) 함수 올리기

Supabase 왼쪽 메뉴 **Edge Functions** → **Deploy a new function** →
**Via Editor** (브라우저에서 바로 쓰는 방식)

- 이름은 아무거나 괜찮습니다 (나중에 설정에 적어줍니다)
- **편집기에 있던 예제 코드를 전부 지우고**,
  [**`bundled.ts`**](https://github.com/HEEHiii/gangneung505/blob/main/supabase/functions/resolve-link/bundled.ts)
  내용을 통째로 붙여넣기 — **한 파일이면 됩니다**
- **Deploy**

> ⚠️ **기본 예제 코드를 꼭 지우세요.** 안 지우면 함수는 올라가지만
> `Hello undefined` 만 돌려줍니다. 실제로 이것 때문에 한참 헤맸습니다.

### 2-1) 함수의 진짜 이름 확인

올린 뒤 그 함수를 열고 **주소창**을 보세요:

```
.../functions/여기가-진짜-이름/details
```

`app/assets/config.js` 의 `RESOLVE_FN` 에 그 이름을 적습니다.

> Supabase 는 **한 번 정한 함수 이름을 못 바꿉니다.** 설정 화면의
> `Name` 을 고쳐도 "slug and endpoint URL will remain the same" 이라고
> 쓰여 있듯 **주소는 그대로**입니다. 그래서 이름을 맞추는 대신
> 설정 한 줄을 고치는 쪽이 쉽습니다.

### 2-2) Verify JWT 끄기

같은 화면 **Settings → Verify JWT with legacy secret → 끄기**

> 꺼도 안전합니다. 실제로 막는 건 **방 토큰 확인**(데이터베이스가
> 합니다)과 **허용 사이트 목록**, **한 방 시간당 20번** 제한입니다.
> JWT 검사는 "로그인한 사람인가"만 보는데, 우리 친구들은 애초에
> 로그인을 하지 않습니다.
>
> 켜두면 브라우저의 사전 확인 요청(OPTIONS)이 막혀서, **함수가
> 실행조차 안 되고 로그도 안 남습니다.**

### 3) 확인

숙소 추가 칸에 `naver.me/...` 링크를 붙여넣고 **찾기**.
바로 지도에 뜨면 성공입니다.

안 되면 그냥 두셔도 됩니다 — **한 번 실패하면 그 뒤로는 시도하지 않고**
이름 검색·주소 붙여넣기로 조용히 넘어갑니다.

### 안전장치

이 함수는 주소만 알면 누구나 부를 수 있어서, 막아두지 않으면 **아무
주소나 대신 긁어주는 서버**가 됩니다. 그래서:

- 진짜 방 토큰이 있어야 하고, 한 방에 **한 시간 20번**까지
- **허용한 사이트**(네이버·카카오·구글 지도)만
- IP 를 직접 적은 주소, 사설망, `localhost`, `file://` 전부 거부
- 3초 넘으면 포기, 넘어가기는 4번까지
- 돌려주는 건 **좌표와 이름뿐** — 페이지 내용은 절대 안 보냄

일부러 공격해보는 검사 20여 가지가 `tests/resolve.check.mjs` 에 있습니다.

---

## 선택 — 사진 갤러리

여행 사진을 모아두는 기능입니다. **안 해도 됩니다** — 안 하면 사진 탭이
"이 브라우저에만 저장" 모드로 돌아갑니다 (혼자 눌러볼 수는 있지만
친구들에게는 안 보이고 30장까지).

**Supabase 안에서 끝납니다.** 다른 계정도, 신용카드도, 따로 넣을 열쇠도
필요 없습니다.

### 1) 표와 사진함 만들기

SQL Editor 에 **순서대로** 붙여넣고 Run:

1. [`0008_photos.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0008_photos.sql) — 사진 목록 표
2. [`0009_photo_bucket.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0009_photo_bucket.sql) — 사진함 (비공개로)
3. [`0012_photo_trash.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0012_photo_trash.sql) — 지운 사진의 **파일까지** 지우기

> ⚠️ `0012` 를 올린 뒤에는 **아래 2번 함수를 반드시 다시 배포**하세요.
> 표만 바꾸고 함수를 그대로 두면 파일이 계속 남습니다.
>
> `0012` 는 `0011` 이 만드는 "관리자 명단"을 씁니다. 번호 순서대로
> `0010` → `0011` → `0012` 로 올리세요.

### 2) 함수 올리기

**Edge Functions → Deploy a new function → Via Editor**

- 예제 코드를 **전부 지우고**
  [`photo-upload-url/index.ts`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/functions/photo-upload-url/index.ts)
  붙여넣기 (한 파일입니다)
- **Deploy** → **Settings → Verify JWT 끄기**
- 주소창의 `/functions/<이름>/details` 에서 **진짜 이름** 확인

> 열쇠를 넣을 필요가 없습니다. Supabase 가 자기 함수에게는 필요한
> 자격을 자동으로 줍니다.

### 3) config.js 한 줄

```js
export const PHOTO_FN = "photo-upload-url";   // 2번에서 확인한 진짜 이름
```

공개 주소를 적는 칸은 **없습니다** — 일부러입니다. 주소를 적어두면
그게 곧 비밀번호 밖의 통로가 되니까요.

### 왜 사진함을 공개로 열면 안 되나요

Storage 화면에서 버킷을 공개(public)로 바꿀 수 있는데, **절대 하지
마세요.**

공개로 열면 사진 주소를 아는 사람은 **비밀번호 없이도** 볼 수 있고,
한 번 복사해 간 주소는 **비밀번호를 바꿔도 계속 살아** 있습니다.
다른 탭은 전부 비밀번호 뒤에 있는데 사진만 밖으로 나가는 거예요.

비공개로 두면 방에 들어온 사람에게만 **한 시간짜리 주소**가 발급되고
그 뒤엔 죽습니다. 사진 자체는 저장소에서 브라우저로 바로 오므로
느려지지 않습니다.

> 실수로 공개로 바꾸셨으면 `0009_photo_bucket.sql` 을 다시 Run 하세요.
> 비공개로 되돌아갑니다.

### 올리기 전에 알아두실 것

사진은 **올릴 때 자동으로 줄입니다** — 긴 변 2048px, 목록용은 400px.

- 전송량이 크게 줄어듭니다 (한 장 300~500KB)
- **사진에 박힌 촬영 위치(GPS)가 지워집니다**
- A4 인화까지 여유 있는 크기입니다 (카톡은 1280px, 인스타는 1080px로
  깎으니 그보다 좋습니다)
- **원본은 찍은 사람 폰에 그대로 있습니다** — 여기는 같이 보는 사본입니다

> 휴대폰 사진에는 찍은 자리의 좌표가 들어 있습니다. 숙소에서 찍은
> 사진을 그대로 올리면 **숙소 위치가 좌표까지 공개**됩니다. 줄이는
> 과정에서 그게 사라집니다. 좌표를 박은 사진으로 실제 확인한 검사가
> `tests/photo.spec.mjs` 에 있습니다.

**여행이 끝난 뒤에 올리는 걸 권합니다.** 여행 중에 올리면 "지금 어디에
있는지"가 링크를 가진 사람 모두에게 알려집니다. 사진 탭이 날짜를 보고
그렇게 안내합니다.

사진을 **폰에 저장하는 건 그대로 됩니다.** 크게 보기에서 "사진 저장"
버튼을 누르면 돼요. 안 되는 건 "사진 **주소**를 복사해 방 밖으로
보내는 것"뿐이고, 그게 막으려던 겁니다.

한 방에 **300장**까지, 무료 저장소로 **전체 2,000장쯤** 됩니다.
사람이 많아져 모자라면 그때 Cloudflare R2 로 옮기면 됩니다.

---

## 선택 — 어느 탭을 쓰는지 보기

친구들이 **어느 탭을 실제로 여는지** 숫자로 볼 수 있습니다.
정산 탭처럼 "이거 쓰기는 하나?" 싶은 기능을 판단할 때 씁니다.

SQL Editor 에 **순서대로** 붙여넣고 Run:

1. [`0010_tabstats.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0010_tabstats.sql) — 몇 명이 보는가
2. [`0011_tabtime.sql`](https://github.com/HEEHiii/gangneung505/blob/main/supabase/migrations/0011_tabtime.sql) — 얼마나 머무는가 + 나만 보기

그 뒤 **로그인한 상태로 첫 화면**에 들어가면 "내 여행방" 아래에
막대 그래프가 생깁니다. 이렇게 보입니다:

```
숙소  ████████████████████  12 · 2분 40초
맛집  ██████████████        8 · 3분 10초
일정  ███████               4 · 1분 5초
정산  ██                    1 · 8초
```

**왼쪽 숫자**는 본 사람(하루 한 번), **오른쪽**은 한 번 들어와서 머문
평균 시간입니다. 둘을 같이 봐야 뜻이 통합니다 — 위 예라면 정산은
한 명이 8초 열어보고 나갔다는 뜻이라, 쓰이지 않는다고 봐도 됩니다.

> **머문 시간은 이렇게 셉니다**
> 다른 탭으로 넘어가거나 창을 닫을 때, 그 탭에 있던 시간을 보냅니다.
> **화면이 가려진 동안은 세지 않습니다** — 창을 켜 둔 채 자리를 비우면
> 몇 시간이 찍혀서 평균이 망가지거든요. 그래도 안 걸러지는 경우를 대비해
> **한 번에 30분**에서 자르고, **2초 미만**은 버립니다(스쳐 지나간 것).

### 통계는 나만 보기

**SQL 을 올려도 처음에는 아무도 못 봅니다 — 사장님도요.** 일부러 그렇습니다.
명단(`app.admins`)이 비어 있으면 `is_admin()` 이 모두에게 거짓이라,
카카오로 로그인한 사람도 통계를 볼 수 없습니다. 그러니 **사장님을 한 번
직접 넣어야** 관리 화면이 열립니다.

> 처음에는 `0011` 이 그 시점의 모든 계정을 자동으로 넣었습니다.
> 사장님이 "카카오 로그인 한 사람도 볼 수 있음 안 되지" 라고 짚어주셔서
> 없앴습니다. 혼자 쓸 때는 편했지만, 사람이 늘면 로그인한 전원이
> 통계를 보게 되는 구조였습니다. **잠긴 상태가 기본인 쪽이 맞습니다.**

`supabase/make-me-admin.sql` 을 SQL Editor 에서 두 단계로 돌리세요.

```sql
-- ① 누가 있는지 보기
select u.id, u.email, u.created_at,
       (a.user_id is not null) as 관리자
  from auth.users u
  left join app.admins a on a.user_id = u.id
 order by u.created_at;

-- ② 나를 넣기 (①에서 찾은 내 id 를 붙여넣으세요)
insert into app.admins (user_id, note) values ('여기에-uuid', '나')
  on conflict (user_id) do nothing;
```

로그인 수단을 바꾸면(예: 깃허브 → 카카오) **새 계정이 생깁니다.**
그 계정은 명단에 없으니 통계가 안 보입니다 — 같은 방법으로 한 번 더 넣으세요.

> **무엇이 기록되나요**
> 날짜, 탭 이름, 숫자. 이 셋뿐입니다.
> **누가 눌렀는지도, 어느 방인지도 저장하지 않습니다.**
> 그래서 이 표는 접속 기록이 아니고, 개인정보로 다룰 것이 없습니다.
>
> 한 사람이 하루에 한 탭을 열면 1 입니다. 탭을 백 번 오가도 1 입니다.
> ("몇 번 눌렸나"로 세면 지도가 있는 탭이 무조건 이겨서, 숫자를 봐도
> 알 수 있는 게 없습니다.)

> **지금 안 돌려도 됩니다.** 사이트는 그대로 돌아가고, 통계 칸만
> 안 보입니다. 다만 **기록은 Run 한 날부터 쌓입니다** — 지난 일은
> 나중에 되살릴 수 없어서, 궁금해질 것 같으면 미리 돌려두는 편이 낫습니다.
>
> 0010 만 올리고 0011 을 안 올리면 "본 사람" 만 쌓이고, 머문 시간은
> 안 쌓입니다. 그리고 그때는 **로그인한 사람이면 누구나** 통계를 봅니다.

### 탭을 연 횟수보다 나은 숫자

탭 숫자는 "열어봤다"만 말해줍니다. 호기심에 한 번 열어본 것과
매일 쓰는 것이 똑같이 1 로 세집니다.

**어떤 기능이 실제로 쓰였는지**는 이미 쌓인 자료로 바로 알 수 있습니다.
SQL Editor 에 붙여넣고 Run 하세요 — 이건 **지금 당장** 됩니다
(0010 을 안 돌렸어도 됩니다):

```sql
select
  (select count(*) from app.rooms)                                as 방,
  (select count(distinct room_id) from app.expenses)              as 지출을_적은_방,
  (select count(distinct room_id) from app.photos
     where deleted_at is null)                                    as 사진을_올린_방,
  (select count(distinct room_id) from app.comments
     where deleted_at is null)                                    as 댓글이_달린_방,
  (select count(distinct room_id) from app.itinerary_days)        as 일정을_저장한_방;
```

"방 10개 중 지출을 적은 방 1개" 는 탭을 몇 번 열었는지보다
훨씬 분명한 답입니다.

---

## 흔한 실수 세 가지

| 틀리기 쉬운 것 | 맞는 것 | 증상 |
|---|---|---|
| 카카오맵 **사용 설정**을 안 켬 | 제품 설정 → 카카오맵 → ON | 지도만 조용히 안 뜸 (401) |
| 도메인을 **REST API 키** 카드에 등록 | **JavaScript 키** 카드에 | 위와 똑같음 |
| 도메인 입력만 하고 **저장**을 안 누름 | 맨 아래 저장 | 위와 똑같음 |
| REST API 키를 `KAKAO_JS_KEY` 에 | **JavaScript 키** | 지도 안 뜸 |
| Redirect URI 에 GitHub 주소 | **Supabase 콜백 주소** | KOE006 |
| `service_role` 키를 config.js 에 | **`anon` / publishable 키** | 누구나 전체 삭제 가능 |
| Client ID 복사할 때 **제목까지** 긁힘 | 값만 (`Ov23...`) | 로그인 화면이 404 |
| Supabase provider 켜고 **Save** 안 누름 | Save 후 새로고침해 확인 | `provider is not enabled` |
| (네이버) **Dynamic Map** 체크 안 함 | Application 수정에서 체크 | 지도 안 뜸 (429 Quota Exceed) |
| (네이버) 서비스 URL 에 **포트까지** 적음 | `http://localhost` (포트 빼고) | 로컬에서만 지도 안 뜸 |
| (네이버) `MAP_PROVIDER` 만 바꾸고 Client ID 를 비워둠 | 둘 다 채우기 | 지도 자리에 안내판 |

> 위 세 줄은 **증상이 전부 같습니다** — "지도만 안 뜸". 그래서 하나씩
> 지워가며 확인해야 합니다. 콘솔(F12)에 `[지도] SDK 를 불러오지
> 못했습니다` 가 찍히면 셋 중 하나입니다.

---

## 4. 키를 파일에 넣기

받은 키 두 개를 **`app/assets/config.js`** 에 적으면 끝입니다.
컴퓨터에 뭘 설치할 필요 없이 **깃허브 사이트에서 바로** 고칠 수 있습니다.

1. <https://github.com/HEEHiii/gangneung505/blob/main/app/assets/config.js> 열기
2. 오른쪽 위 **연필 ✏️** 아이콘
3. 따옴표 사이에 붙여넣기 — **세 줄만** 고칩니다

```js
export const SUPABASE_URL = "https://iprdjwxcqwtqvksponlg.supabase.co";
export const SUPABASE_ANON_KEY = "여기에 anon 키";
export const KAKAO_JS_KEY = "여기에 JavaScript 키";
```

4. 초록색 **Commit changes** 버튼

1~2분 뒤 사이트에 반영됩니다.

> 이 값들이 깃허브에 그대로 보여도 괜찮습니다.
> 브라우저가 알아야 작동하는 값이라 원래 숨길 수가 없고,
> 카카오는 **도메인 등록**으로, Supabase 는 **표 접근 차단**으로 따로 막혀 있습니다.
>
> ⚠️ 다만 **`service_role` 키와 카카오 `Client Secret` 은 여기 넣으면 안 됩니다.**
> 그 둘은 Supabase 설정 화면 안에만 있어야 합니다.

---

## 다 되면 확인하기

<https://heehiii.github.io/gangneung505/app/> 를 엽니다.

| 보이는 것 | 뜻 |
|---|---|
| 첫 화면에 지도 선택과 폼이 뜬다 | 페이지 정상 |
| 지역을 고르면 **지도가 뜬다** | 카카오 JS 키 ✅ |
| "방 만들기" 를 누르면 **카카오 로그인 창** | 카카오 로그인 ✅ |
| 로그인 후 **공유 링크가 나온다** | Supabase ✅ **1단계 완성** |

### 안 되면 어디가 문제인지

- **지도 자리에 안내판만** → 카카오 JS 키가 비었거나, 플랫폼 도메인에
  `https://heehiii.github.io` 를 안 넣었습니다
- **"이 브라우저에만 저장" 이라고 뜬다** → `SUPABASE_URL` 또는 `SUPABASE_ANON_KEY` 가 비었습니다
- **로그인하고 돌아왔는데 아무 일도 안 일어난다** → Supabase 의
  **URL Configuration** 에 Redirect URLs 를 안 넣었습니다 (3번 항목)
- **"로그인이 필요해요" 만 반복** → Supabase 의 Kakao Provider 가 꺼져 있거나
  REST 키·Client Secret 이 틀렸습니다

---

## 참고: 기존 505 강릉여행 사이트

새 서비스는 `/app/` 아래에만 있고, 루트의 505 사이트는 **건드리지 않았습니다.**
친구들이 가진 링크가 그대로 살아 있습니다.

다만 0단계 보안 보강을 적용하려면 **앱스 스크립트를 재배포**해야 합니다.
(페이지는 이미 `main` 에 올라갔으므로 순서는 맞습니다 — 아래 참고)

### 앱스 스크립트가 뭔가요

505 사이트는 친구들 **투표·경비·일정을 구글 시트에 저장**합니다.
그 시트에 작은 프로그램이 붙어 있어서, 사이트와 시트 사이를 중계합니다.
그게 **앱스 스크립트**입니다. 처음 만들 때 한 번 설정하고 그 뒤로는
볼 일이 없어서, 기억 안 나는 게 정상입니다.

### 재배포 순서

**0. 시트 사본 뜨기** (30초, 제일 수지 맞음)
구글 시트에서 **파일 → 사본 만들기**. 뭐가 잘못돼도 되돌릴 수 있습니다.

**1. 새 코드 복사**
<https://github.com/HEEHiii/gangneung505/blob/main/apps-script/Code.gs>
→ 오른쪽 위 **복사 아이콘(Copy raw file)**

**2. 편집기 열기** — 시트를 거칠 필요 없습니다
<https://script.google.com> 접속 (505 만들 때 쓴 **구글 계정**으로)
→ 목록에서 `505 강릉여행 데이터` 비슷한 이름의 프로젝트 클릭

**3. 붙여넣기**
기존 코드 전부 선택(Ctrl+A) → 지우고 → 붙여넣기(Ctrl+V) → 저장(Ctrl+S)

**4. 재배포** ← 여기가 핵심

> ⚠️ **"새 배포"를 누르면 안 됩니다.** 주소가 새로 생겨서
> `assets/store.js` 의 `ENDPOINT` 와 어긋나고, 친구들 투표가 저장되지 않습니다.

**배포** 옆 화살표 → **배포 관리** → 기존 배포의 **연필 ✏️**
→ **버전: 새 버전** → **배포**

주소는 그대로 유지됩니다.

### 잘 됐는지 확인

강릉 사이트에서 **경비를 하나 추가했다 삭제**해보세요.

- 삭제되면 성공 ✅
- "권한이 없어요" 가 뜨면 → 브라우저에 옛 페이지가 캐시된 것.
  **Ctrl+Shift+R** (폰은 새로고침 두세 번)

### 순서가 왜 이런가요

지금 배포된 앱스 스크립트는 **모르는 필드를 무시**합니다.
그래서 페이지가 먼저 올라가도 아무것도 깨지지 않습니다.
거꾸로 했다면 친구 브라우저에 캐시된 옛 페이지가 토큰을 안 보내서
삭제와 일정 저장이 잠깐 실패했을 겁니다.

### 급한 일인가요

아닙니다. 주소를 아는 사람이 없으면 아무 일도 안 일어납니다.
저장소가 공개라 봇이 긁어갈 가능성을 막아두자는 것이고,
**1월 여행 계획은 지금 그대로도 멀쩡히 돌아갑니다.**

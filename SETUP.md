# 자캐커뮤 키트 — 배포 가이드 (커뮤 총괄용)

코딩을 몰라도 따라 할 수 있게 적었습니다. 처음 한 번만 하면 되고, 약 5~10분 걸립니다.
비용: Supabase · Vercel 둘 다 무료 요금제로 시작할 수 있습니다.

준비물: 이메일 계정 하나, 이 키트 폴더(또는 GitHub에 올린 사본).

---

## 전체 흐름

1. **Supabase**(데이터 저장소)에 프로젝트를 만든다
2. `supabase/schema.sql` 을 한 번 실행한다
3. 이메일 확인(Confirm email)을 끈다
4. **Vercel**(웹사이트 주소)에 올리고 환경변수 2개를 넣는다 — 깃허브가 없으면 사이트 파일의 `config.js` 에 열쇠를 넣고 **Netlify** 에 올린다
5. 만들어진 주소에 들어가 **대표 운영자 계정**을 만든다

---

## 1. Supabase 프로젝트 만들기

1. <https://supabase.com> 에 가입하고 로그인합니다.
2. **New project** 를 누릅니다.
   - Project name: 아무 이름 (예: `bluehour`)
   - Database Password: 길고 어려운 비밀번호 (따로 적어 두세요. 키트에서는 쓰지 않습니다)
   - Region: 기본값 **Asia-Pacific** 그대로 두면 됩니다. (서울을 꼭 고르고 싶으면 아래 **Need a specific region?** 을 눌러 **Northeast Asia (Seoul)** 선택 — 안 해도 됩니다)
   - Data access: 체크 칸은 **기본값 그대로** 둡니다.
     - **Enable Data API** — 반드시 체크 (끄면 사이트가 창고에 연결하지 못합니다)
     - **Grant API access to new tables automatically** — 체크해 둬도, 꺼도 괜찮습니다. (`schema.sql` 이 필요한 권한을 직접 줍니다. 옆에 "끄는 걸 추천"이라고 적혀 있지만 이 키트에서는 상관없습니다)
     - **Enable RLS on new tables automatically** — 체크해 둬도, 꺼도 괜찮습니다. (`schema.sql` 이 모든 표에 직접 켭니다)
3. **Create new project** → 1~2분 기다리면 준비됩니다.

## 2. `schema.sql` 실행하기

1. 왼쪽 메뉴 **SQL Editor** 를 누릅니다.
2. **New query** 를 누릅니다.
3. GitHub 페이지에서 [`supabase/schema.sql`](supabase/schema.sql) 을 열어 오른쪽 위 **복사 아이콘(Copy raw file)** 을 누르거나, 컴퓨터의 `supabase/schema.sql` 파일을 메모장으로 열어 **전부 복사**(Ctrl+A → Ctrl+C)한 뒤 붙여 넣습니다.
4. 오른쪽 아래 **Run** 을 누릅니다. `Success. No rows returned` 가 나오면 끝입니다.

> 테이블 · 권한 규칙 · 그림 저장소(`commu-media`) · 실시간 알림까지 한 번에 만들어집니다.
> 여러 번 실행해도 안전합니다(데이터는 지워지지 않음). 키트를 업데이트했을 때도 다시 실행하면 됩니다.

## 3. 이메일 확인 끄기 (꼭 해야 함)

이 키트는 이메일 대신 **아이디**로 가입합니다. 그래서 이메일 확인을 꺼야 가입이 됩니다.

1. 왼쪽 메뉴 **Authentication** → **Sign In / Providers** (또는 **Providers**) → **Email**
2. **Confirm email** 스위치를 **끕니다**.
3. **Save** 를 누릅니다.

## 4. 주소 두 개 복사해 두기

아래 두 값을 메모장에 복사해 둡니다.

- **가장 쉬운 방법**: 프로젝트 화면 맨 위의 **Connect** 버튼을 누르면 주소와 열쇠가 한 번에 나옵니다. 거기서 아래 두 값을 복사하세요.
- **Project URL** (`https://어쩌구.supabase.co` 모양)
  - Connect 창에서 못 찾겠으면: 왼쪽 톱니바퀴(**Project Settings**) → **Data API** 에서 복사합니다.
  - 그래도 없으면: **Project Settings → General** 의 **Project ID**(영어 20글자 정도)를 복사해 `https://` + Project ID + `.supabase.co` 로 이어 붙이면 됩니다.
- **Publishable key** (`sb_publishable_` 로 시작하는 글자)
  - **Project Settings** → **API Keys** → **Publishable key** 칸 옆 **복사 버튼**을 누릅니다.
  - *(예전 안내서의 `anon public` 키(`eyJ...`)도 똑같이 쓸 수 있습니다. 둘 중 하나만 있으면 됩니다.)*
- *(※ 아래쪽 **Secret keys**(`sb_secret_...`)와 `service_role` 키는 절대 복사하지 마세요!)*

> 키트에 필요한 열쇠는 **Publishable key**(또는 예전 이름 `anon public`) 하나뿐입니다. 이 키는 공개돼도 안전하도록 만들어진 키입니다.

## 5. Vercel에 올리기

### 방법 A. 버튼 하나로 바로 올리기 (추천 — 깃허브 사용법 몰라도 됨)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit&env=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY&envDescription=Supabase%EC%97%90%EC%84%9C%20%EB%B3%B5%EC%82%AC%ED%95%9C%20Project%20URL%EA%B3%BC%20Publishable%20key(sb_publishable_%EB%A1%9C%20%EC%8B%9C%EC%9E%91)%EB%A5%BC%20%EB%84%A3%EC%96%B4%20%EC%A3%BC%EC%84%B8%EC%9A%94.&envLink=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit%2Fblob%2Fmain%2FSETUP.md&project-name=my-commu&repository-name=my-commu)

1. 위 **Deploy** 버튼을 누릅니다.
2. **Continue with GitHub** 로 로그인합니다. (GitHub 계정이 없다면 여기서 이메일로 무료 가입만 한 번 하시면 됩니다)
3. **Create Git Repository** 화면에서 저장소 이름(예: `my-commu`)을 확인하고 **Create** 를 누릅니다. *(키트가 내 계정으로 자동 복사됩니다)*
4. **Configure Project** 화면에 나오는 입력 칸 2개에 4단계에서 복사한 값을 붙여 넣습니다.

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | 4단계의 Project URL |
   | `VITE_SUPABASE_ANON_KEY` | 4단계의 Publishable key (칸 이름은 ANON 이지만 여기에 넣으면 됩니다) |

5. **Deploy** 를 누르고 1~2분 기다리면 `https://내프로젝트.vercel.app` 주소가 완성됩니다.

<details>
<summary><b>방법 B. ZIP 파일로 받아서 직접 올리는 경우</b></summary>

1. <https://github.com> 에 가입하고 로그인한 뒤, 오른쪽 위 **`+`** → **New repository** *(새 폴더 만들기)* → 이름을 적고 **Private** 으로 만듭니다.
2. 다음 화면의 파란 글씨 **`uploading an existing file`** 을 눌러 ZIP을 푼 폴더 안의 파일을 전부 끌어다 놓습니다. (`node_modules` · `dist` · `.env` 제외)
3. 아래 **Commit changes** 를 누릅니다.
4. <https://vercel.com> 에 **Continue with GitHub** 로 로그인 → **Add New…** → **Project** → 만든 저장소 옆 **Import** 클릭
5. **Environment Variables** 에 `VITE_SUPABASE_URL` 과 `VITE_SUPABASE_ANON_KEY` 를 넣고 **Deploy** 클릭

</details>

### 방법 C. 깃허브 없이 파일로 올리기 (Netlify)
깃허브 가입이 부담스러우면 이 방법을 쓰세요. **이메일 가입만으로** 됩니다.

1. **사이트 파일 받기**: [commu-site.zip 다운로드](https://github.com/yjj2356/commu-kit/releases/latest/download/commu-site.zip) → 받은 파일을 오른쪽 클릭 → **압축 풀기**
2. **열쇠 넣기**: 풀린 `commu-site` 폴더 안의 `config.js` 파일을 오른쪽 클릭 → **연결 프로그램 → 메모장**으로 엽니다.
   - `supabaseUrl: ""` 의 따옴표 안에 **Project URL** 을 붙여 넣습니다.
   - `supabaseAnonKey: ""` 의 따옴표 안에 **Publishable key** 를 붙여 넣습니다.
   - 따옴표·쉼표는 지우지 말고, `Ctrl+S` 로 저장합니다.
3. **사이트 올리기 (Netlify)**: [Netlify](https://app.netlify.com/signup)에 이메일로 무료 가입하고 로그인합니다.
   - [app.netlify.com/drop](https://app.netlify.com/drop) 에 들어가 `commu-site` **폴더째로** 화면에 끌어다 놓습니다.
   - 몇 초 뒤 `https://어쩌구.netlify.app` 주소가 생깁니다. **Site configuration → Change site name** 에서 주소 앞부분을 바꿀 수 있습니다.

> 나중에 열쇠를 바꾸려면 `config.js` 를 고친 뒤, Netlify 내 사이트의 **Deploys** 탭 아래 칸에 폴더를 다시 끌어다 놓으면 됩니다.
> 로그인 화면에 “로컬 데모 모드”가 보이면 `config.js` 에 열쇠가 안 들어간 것입니다.

> 환경변수를 나중에 넣거나 바꿨다면 Vercel 프로젝트의 **Deployments** → 맨 위 배포 옆 **⋯** → **Redeploy** 를 눌러야 반영됩니다.
> 환경변수가 비어 있으면 사이트가 **로컬 데모 모드**(각자 브라우저에만 저장되는 체험판)로 뜹니다. 로그인 화면 아래에 “로컬 데모 모드” 안내가 보이면 환경변수가 안 들어간 것입니다.

## 6. 대표 운영자 만들기 (첫 접속)

1. 만들어진 사이트 주소(Vercel 또는 Netlify)로 들어가면 **“초기 설정 — 대표 운영자 만들기”** 화면이 나옵니다.
2. 커뮤 이름, 아이디(영문 소문자 · 숫자 · `_` 3~20자), 비밀번호(8자 이상), 오너 별명을 적고 **대표 운영자 만들기**.
3. 이 화면은 **딱 한 번만** 나옵니다. 그 뒤로는 로그인 화면이 나옵니다.

> 배포하자마자 바로 만들어 두세요. 대표 운영자가 없는 동안에는 주소를 아는 누구나 이 화면을 볼 수 있습니다.

## 7. 오너 받기

1. 위 메뉴 **운영실** → **오너 · 가입 코드** → **코드 발급** (사용 한도 · 만료일 선택)
2. **복사** 를 눌러 코드를 참여자에게 전달합니다.
3. 참여자는 로그인 화면의 **가입** 탭에서 코드로 가입 → 캐릭터 등록 신청
4. 운영실 **등록 승인** 탭에서 **승인** 하면 활동이 시작됩니다.

그 밖에:

- **커뮤 꾸미기**(로고 · 배경 · 색): 설정 → 운영 → 커뮤 꾸미기
- **운영자 추가**: 운영실 → 오너 · 가입 코드 → 오너 목록에서 **운영자로** (대표 운영자만 가능)
- **조사 준비**: 운영실 → 조사 → **평면도 제작** 에서 도면을 그리고 **확정** → **조사 열기**
- **커뮤 마무리**: 운영실 → 오너 · 가입 코드 → **아카이브로 전환** (읽기 전용, 언제든 다시 풀 수 있음)

---

## 내 컴퓨터에서 미리 보기 (로컬 데모)

Supabase 없이 화면을 바로 둘러볼 수 있습니다. 데이터는 그 브라우저에만 저장됩니다.

1. <https://nodejs.org> 에서 **LTS** 버전을 설치합니다.
2. 키트 폴더에서 주소창에 `cmd` 를 입력해 명령 창을 엽니다.
3. 아래 두 줄을 차례로 입력합니다.

   ```
   npm install
   npm run dev
   ```

4. 화면에 나온 주소(보통 <http://localhost:5173>)를 브라우저로 엽니다.
5. 예시 커뮤 **Blue Hour** 가 들어 있습니다.
   - 운영자: 아이디 `gm` / 비밀번호 `demo1234`
   - 플레이어: 아이디 `seoha` (또는 `ihyun`, `yujin`, `siu` …) / 비밀번호 `demo1234`
   - 로그인 화면 아래 **운영자로 채우기 / 플레이어로 채우기** 버튼을 눌러도 됩니다.
6. 처음 상태로 되돌리려면 설정 → 그 밖에 → **데모 초기화**.

내 컴퓨터에서 실제 Supabase 에 붙여 보고 싶다면, 폴더의 `.env.example` 을 복사해 `.env` 로 이름을 바꾸고 두 값을 채운 뒤 `npm run dev` 를 다시 실행합니다.

---

## 자주 막히는 곳

| 증상 | 해결 |
|---|---|
| 가입 · 초기 설정에서 오류가 난다 | 3단계 **Confirm email** 을 껐는지 확인 |
| 로그인 화면에 “로컬 데모 모드”가 보인다 | Vercel: 환경변수 2개 이름 · 값 확인 → **Redeploy** / Netlify: `config.js` 따옴표 안에 값이 들어갔는지 확인 후 폴더 다시 올리기 |
| “서버에 연결하지 못했습니다” | `VITE_SUPABASE_URL` 이 `https://….supabase.co` 형태인지, 키가 `sb_publishable_...`(또는 `anon public`)인지 확인 — `sb_secret_` 키를 넣으면 안 됩니다 |
| 그림이 안 올라간다 | 2단계 `schema.sql` 을 끝까지 실행했는지 확인 (그림 저장소도 여기서 만들어짐). 그림은 10MB 이하만 |
| 다른 사람 글이 바로 안 보인다 | `schema.sql` 을 다시 한 번 실행 (실시간 알림 설정 포함) |
| 비밀번호를 잊었다는 오너가 있다 | Supabase → Authentication → Users 에서 해당 사용자(`아이디@commu.local`)를 골라 비밀번호 재설정 |

## 알아 둘 권한 규칙

- **개인 메모**는 쓴 사람만 봅니다. 운영자도 볼 수 없습니다.
- **둘만 보기** 대화와 **조사 기록 · 가방**은 운영자가 볼 수 있습니다. (가입 화면에 고지됨)
- **오너 대화**는 전체방과 본인이 참여한 방만 보입니다.
- 이 규칙은 화면이 아니라 데이터베이스(`schema.sql` 의 RLS)에서 지켜집니다.

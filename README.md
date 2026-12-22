# 자캐커뮤 키트

코딩이나 깃허브(GitHub)를 전혀 몰라도 **버튼 몇 번으로 무료 자캐커뮤 웹사이트를 열 수 있는 키트**입니다.  
이야기(역극) 타임라인부터 오너 대화, 평면도 조사, 커뮤 꾸미기, 기록 백업까지 한곳에 들어 있습니다.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit&env=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY&envDescription=Supabase%EC%97%90%EC%84%9C%20%EB%B3%B5%EC%82%AC%ED%95%9C%20Project%20URL%EA%B3%BC%20Publishable%20key(sb_publishable_%EB%A1%9C%20%EC%8B%9C%EC%9E%91)%EB%A5%BC%20%EB%84%A3%EC%96%B4%20%EC%A3%BC%EC%84%B8%EC%9A%94.&envLink=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit%2Fblob%2Fmain%2FSETUP.md&project-name=my-commu&repository-name=my-commu)

> **준비물**: 이메일 주소 하나 (무료 서비스 가입용, 깃허브 없이도 가능)  
> **걸리는 시간**: 처음 한 번만, 약 5~10분 (파일 다운로드 · 설치 필요 없음!)  
> **비용**: 무료 요금제로 시작 가능 (소규모 커뮤 10~50명 기준)

---

## 이런 기능이 들어 있어요

- **타임라인 · 스레드**: 캐릭터로 글을 올리고 답글로 대화를 이어 갑니다. 둘만 보는 비밀 답글, `@이름` 호출, 사진 4장, 링크, 운영자의 지문·NPC 대사·공지를 지원합니다.
- **캐릭터 카드 · 개인 메모**: 그림 한 장만 올리면 정사각형 카드와 원형 두상 위치를 각각 맞출 수 있어요. 다른 캐릭터에게 남기는 **개인 메모는 오직 쓴 사람만** 볼 수 있습니다.
- **오너 대화**: 캐릭터가 아닌 오너 별명으로 나누는 말풍선 채팅입니다. 오너 전체방, 1:1 대화, 운영자 문의방을 따로 쓸 수 있어요.
- **평면도 제작 · 실시간 조사**: 운영자가 칸에 맞춰 방을 그리고 단서·비밀번호·열쇠 아이템을 배치하면, 플레이어가 방을 옮겨 다니며 행동권으로 조사합니다. 조사하는 동안 타임라인 글쓰기를 잠시 막아 두는 옵션도 켤 수 있어요.
- **커뮤 꾸미기**: 기본은 깔끔한 흑백이지만, 운영자가 로고·배경 그림·박스 색·투명도·모서리 둥글기·글자 색을 화면을 보면서 바로 바꿀 수 있습니다.
- **운영실 · 기록 저장**: 가입 코드 발급, 캐릭터 등록 승인제, 프로필 항목(나이·성별·키 등) 자유 편집, 커뮤 종료 후 읽기 전용 아카이브 전환, TXT · HTML(사진 포함) · PDF 인쇄 저장을 지원합니다.
- **모바일 지원**: 스마트폰으로 열면 화면이 자동으로 한 칸 배치와 아래쪽 4개 탭으로 바뀝니다.

---

## 내 커뮤 여는 법 (다운로드 없이 딱 4단계)

파일을 내려받거나 깃허브에 직접 올릴 필요가 없습니다. 아래 순서대로 **복사 → 붙여넣기 → 버튼 클릭**만 하세요.

### 1단계. 보관 창고 만들기 (Supabase)
캐릭터, 글, 사진, 조사 기록이 저장되는 무료 창고입니다.
1. [Supabase](https://supabase.com)에 들어가 무료 가입합니다. (구글 계정 가능)
2. **New project** 버튼을 누릅니다.
   - **Project name**: 아무 영어 이름 (예: `mycommu`)
   - **Database Password**: 비밀번호 아무거나 길게 입력 (키트에서는 쓰지 않습니다)
   - **Region**: 기본값 **Asia-Pacific** 그대로 두면 됩니다.
   - **Data access**(체크 칸 3개): **건드리지 말고 그대로** 두세요. 특히 **Enable Data API** 는 꼭 체크된 상태여야 합니다.
   - 맨 아래 **Create new project** 클릭 후 1~2분 대기
3. 왼쪽 메뉴에서 **SQL Editor** → **New query**를 누릅니다.
4. 이 페이지의 [`supabase/schema.sql`](supabase/schema.sql)을 새 탭으로 열고, 오른쪽 위 **복사 아이콘(Copy raw file)**을 눌러 전부 복사한 뒤 Supabase 빈 칸에 붙여 넣습니다(`Ctrl+V`).
5. 오른쪽 아래 **Run** 버튼을 누릅니다.
   - `Success. No rows returned`가 뜨면 성공! (게시판·그림 저장소·권한 규칙이 한 번에 만들어집니다.)

### 2단계. 아이디 가입 켜고, 연결 열쇠 2개 복사하기
1. **이메일 인증 끄기** *(이 키트는 이메일 대신 아이디로 가입합니다)*
   - Supabase 왼쪽 메뉴 **Authentication** → **Sign In / Providers** → **Email** 클릭
   - **Confirm email** 스위치를 **끄고(회색)** 아래 **Save** 클릭
2. **열쇠 2개 복사하기**
   - 아래 2가지를 메모장에 복사해 둡니다.
     - **가장 쉬운 방법**: 프로젝트 화면 맨 위의 **Connect** 버튼을 누르면 주소와 열쇠가 한 번에 나옵니다. 거기서 아래 두 값을 복사하세요.
     - **Project URL** (`https://어쩌구.supabase.co` 모양)
       - Connect 창에서 못 찾겠으면: 왼쪽 톱니바퀴(**Project Settings**) → **Data API** 에서 복사합니다.
       - 그래도 없으면: **Project Settings → General** 의 **Project ID**(영어 20글자 정도)를 복사해 `https://` + Project ID + `.supabase.co` 로 이어 붙이면 됩니다.
     - **Publishable key** (`sb_publishable_` 로 시작하는 글자)
       - **Project Settings** → **API Keys** → **Publishable key** 칸 옆 **복사 버튼**을 누릅니다.
       - *(예전 안내서의 `anon public` 키(`eyJ...`)도 똑같이 쓸 수 있습니다. 둘 중 하나만 있으면 됩니다.)*
     - *(※ 아래쪽 **Secret keys**(`sb_secret_...`)와 `service_role` 키는 절대 복사하지 마세요!)*

### 3단계. 웹사이트 버튼 하나로 열기 (Vercel)
아래 **Deploy** 버튼을 누르면 웹사이트 주소(`https://내커뮤.vercel.app`)가 자동으로 만들어집니다.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit&env=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY&envDescription=Supabase%EC%97%90%EC%84%9C%20%EB%B3%B5%EC%82%AC%ED%95%9C%20Project%20URL%EA%B3%BC%20Publishable%20key(sb_publishable_%EB%A1%9C%20%EC%8B%9C%EC%9E%91)%EB%A5%BC%20%EB%84%A3%EC%96%B4%20%EC%A3%BC%EC%84%B8%EC%9A%94.&envLink=https%3A%2F%2Fgithub.com%2Fyjj2356%2Fcommu-kit%2Fblob%2Fmain%2FSETUP.md&project-name=my-commu&repository-name=my-commu)

1. 로그인 화면이 나오면 **Continue with GitHub**를 누릅니다.
   - *(깃허브 계정이 없다면 여기서 이메일로 1분 만에 무료 가입만 하시면 됩니다. 깃허브 사용법은 몰라도 됩니다!)*
2. **Create Git Repository** 화면이 나오면 이름(예: `my-commu`)만 확인하고 **Create** 클릭 *(내 계정으로 키트가 자동 복사됩니다)*
3. **Configure Project** 화면에 입력 칸 2개가 자동으로 뜹니다. 2단계에서 복사해 둔 값을 붙여 넣습니다.
   - `VITE_SUPABASE_URL` → **Project URL**
   - `VITE_SUPABASE_ANON_KEY` → **Publishable key** *(칸 이름에 ANON 이 들어 있지만 여기에 넣으면 됩니다)*
4. **Deploy** 클릭 → 1~2분 기다리면 완성된 사이트 주소가 뜹니다!

#### 깃허브 계정 없이 하는 방법 (파일로 올리기)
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

### 4단계. 대표 운영자 계정 만들기
1. 완성된 주소에 처음 들어가면 **「초기 설정 — 대표 운영자 만들기」** 화면이 뜹니다.
2. 커뮤 이름, 운영자 아이디, 비밀번호(8자 이상), 오너 별명을 적고 만들면 개장 준비 끝!
   - 이 화면은 **딱 한 번만** 나옵니다. 주소가 열리자마자 바로 만들어 두세요.

> 중간에 막히거나 오류가 나면 [SETUP.md](SETUP.md)의 **자주 막히는 곳** 표를 확인해 보세요.

---

## 커뮤 열고 나서 할 일 (총괄 체크리스트)

1. **커뮤 꾸미기**: 오른쪽 위 **설정 → 커뮤 꾸미기**에서 로고·배경·색상 맞추기
2. **프로필 항목 정하기**: **운영실 → 프로필 항목**에서 소속·나이·성별·키 외 필요한 항목 추가/끄기
3. **가입 코드 나눠 주기**: **운영실 → 오너 · 가입 코드**에서 코드를 발급해 참여자에게 전달
4. **캐릭터 승인하기**: 참여자가 가입 후 캐릭터를 신청하면 **운영실 → 등록 승인**에서 확인 후 승인
5. **조사 열기**: **운영실 → 조사 → 평면도 제작**에서 도면을 그려 **확정**한 뒤 **조사 열기**
6. **커뮤 마무리**: 끝난 뒤 **운영실 → 오너 · 가입 코드**에서 **아카이브로 전환**하면 기록만 남는 읽기 전용 상태가 됩니다.

---

## 알아 두면 안심되는 권한 규칙

- **개인 메모**: 쓴 사람 본인만 볼 수 있습니다. **운영자도 볼 수 없습니다.**
- **오너 대화**: 전체방과 내가 참여한 1:1 방만 보입니다.
- **둘만 보기 답글 · 조사 기록과 가방**: 이야기 진행을 위해 운영자가 열람할 수 있으며, 가입 화면에도 안내됩니다.

---

<details>
<summary><b>(선택) 배포 전에 내 컴퓨터에서 미리 구경해 보기</b> — 명령어 입력이 필요합니다</summary>

Supabase나 Vercel에 가입하지 않고도 예시 커뮤(**Blue Hour**)가 들어 있는 체험판을 내 컴퓨터에서 띄워 볼 수 있습니다.

1. [Node.js](https://nodejs.org)에서 **LTS** 버전을 설치합니다.
2. 이 키트 폴더의 주소창을 클릭하고 `cmd`를 입력해 엔터를 누릅니다.
3. 검은 창에 아래 두 줄을 차례로 입력합니다.
   ```bash
   npm install
   npm run dev
   ```
4. 화면에 나오는 주소(`http://localhost:5173`)를 브라우저에 입력해 엽니다.
   - 운영자 체험: 아이디 `gm` / 비밀번호 `demo1234`
   - 플레이어 체험: 아이디 `seoha` / 비밀번호 `demo1234`
   - *(체험판 데이터는 내 브라우저에만 저장되며, 설정 → 데모 초기화로 언제든 되돌릴 수 있습니다.)*

</details>

---

## 라이선스

[MIT 라이선스](LICENSE)입니다. 누구나 무료로 쓰고, 고치고, 다시 배포할 수 있습니다. 다만 `LICENSE` 파일(저작권 표시)은 지우지 말고 그대로 두세요.

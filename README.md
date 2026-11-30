# 스토리드로어

장편 작가가 자기 원고에 묻고, 원문 근거와 함께 답을 받는 작업실입니다. 원고의 인물·사물·사건·관계를 원고 위치에 묶어 **이야기 노선도**와 **관계 성좌도**로 보여 줍니다.

## 작가 작업실

- **이야기 노선도**: 가로축은 원고 위치입니다. 인물·사물은 등장하는 구간 동안 노선으로 이어지고, 상태 변화는 노선 위의 역, 사건은 참여한 노선을 묶는 환승역, 관계는 두 노선을 잇는 곡선으로 그립니다. 회상·예상 장면의 사건은 점선 역으로 구분합니다.
- **여기까지 쓴 원고**: 진행 막대를 옮기면 그 지점까지 쓴 원고에서 확인되는 내용만 남습니다. 처음부터 따라가기를 누르면 이야기가 쌓이는 순서대로 노선도가 그려집니다.
- **관계 성좌도**: 진행 위치까지 확인된 관계로 대상들을 잇습니다. 선의 굵기는 근거 수입니다.
- **선택한 대상**: 노선 이름이나 역을 누르면 그 대상의 상태 변화·사건·관계가 원고 순서대로 모이고, 인용을 누르면 원고에서 해당 문장이 강조됩니다. 분석이 같은 인물을 다른 이름으로 나눈 경우 작가가 직접 하나로 묶을 수 있습니다.
- **원고에 묻기**: Google 계정으로 로그인하면 원고에 질문할 수 있습니다. 답에는 원문과 글자 그대로 일치하는 인용이 붙습니다. 원고에서 문장을 고른 뒤 그 대목으로 바로 물을 수도 있습니다.
- **원고 올리기**: UTF-8 TXT를 올리면 원문과 임베딩이 그 계정의 Supabase 보관함에 저장됩니다. 이야기 노선도 그리기를 누르면 구간마다 서사 분석을 실행합니다.

## 데이터와 배포

- 서버 없이 공개 예시만 여는 시연판은 `python scripts/build_static_demo.py dist/static-demo`로 만듭니다. `index.html`과 `sample.json` 두 파일을 아무 정적 호스팅에 올리면 됩니다. 원고에 묻기와 원고 올리기, 로그인은 이 판에서 꺼집니다.
- 집필 시연에는 전사본 앞 절반에 해당하는 5,085자를 사용합니다. 출처와 범위는 저장소에 기록했습니다. [판본 정보](./data/demo/lucky-half.json)
- 검색은 실험으로 정한 `group400-v1`, `text-embedding-3-large` 1,536차원, 코사인 거리와 한국어 BM25의 RRF 상위 30개, 재정렬 상위 5개와 같은 절의 인접 구간을 합친 최대 4,000토큰 구성을 사용합니다. Render에 독립된 Anthropic 키를 설정하면 Claude가 재정렬·답변·설정 분석을 처리합니다. OpenAI 키만으로 운영할 때는 같은 절차를 OpenAI Responses API로 실행합니다. 작가는 원고 업로드 창과 작업실에서 제공자를 확인할 수 있습니다. [배포 설정](./render.studio.yaml)
- 서버는 **Render Web Service**에서 실행합니다. 저장소 루트의 빌드 명령은 `pip install -r requirements-studio.txt && python scripts/prepare_tokenizer.py`이고 시작 명령은 `uvicorn sd.studio:app --host 0.0.0.0 --port $PORT --no-access-log`입니다.
- 새 Supabase 프로젝트의 SQL Editor에서 마이그레이션을 파일명 순서대로 적용하고 Auth의 Site URL에 배포한 Render 주소를 설정합니다. Render 서비스의 **Environment**에 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY`를 설정합니다. Claude로 대화·설정 분석을 제공할 때만 `ANTHROPIC_API_KEY`를 추가합니다. 서버는 로그인한 작가의 JWT로 DB에 접근합니다. [Supabase 마이그레이션](./supabase/migrations)
- Google Cloud의 웹 애플리케이션 OAuth 클라이언트에 콜백 `https://axhkionxmtfuzhlfmjiv.supabase.co/auth/v1/callback`을 등록합니다. Supabase Auth의 Google 공급자에 이 클라이언트의 ID와 Secret을 입력하고 Site URL과 허용 리디렉션 URL을 `https://story-drawer-authors.onrender.com/`으로 설정합니다. 외부 작가에게 제공할 Google OAuth 앱은 해당 사용자가 동의할 수 있도록 Audience를 설정합니다. 게시 상태가 '테스트 중'이면 Audience의 테스트 사용자로 등록한 계정만 로그인할 수 있습니다. [Google OAuth 클라이언트](https://console.cloud.google.com/auth/clients) · [Supabase 로그인 공급자](https://supabase.com/dashboard/project/axhkionxmtfuzhlfmjiv/auth/providers) · [Supabase URL 설정](https://supabase.com/dashboard/project/axhkionxmtfuzhlfmjiv/auth/url-configuration)
- 배포 시 Supabase의 공개 Auth 설정과 Google 인증 페이지 리디렉션을 점검합니다. 검증 결과는 Render 빌드 로그의 `Google OAuth readiness`에 표시됩니다. 개인 원고 접근에는 Google에서 발급받은 OAuth 로그인을 Supabase가 인증한 세션이 필요합니다. 이메일이 일치해 Supabase가 Google 신원을 기존 계정에 연결한 경우 같은 보관함을 엽니다. 내부 아이디로 만든 과거 계정의 원고를 새 계정으로 자동 이전하지 않습니다.

- 공개 샘플을 미리 임베딩할 때는 프로젝트 운영자가 Supabase SQL Editor에서 `select seed_token from sd_private.lucky_sample`으로 발급값을 확인해 Render **Environment**의 `SD_SAMPLE_SEED_TOKEN`에 저장합니다. 서버를 시작하면 고정 판본을 OpenAI로 한 번 임베딩하고, Supabase에 원문과 벡터를 함께 저장한 뒤 발급값을 폐기합니다. 이후 재배포 시 기존 벡터를 사용합니다.

## 저장소 구성

| 경로 | 내용 |
|---|---|
| `sd/studio.py` | FastAPI 서버. 원고 등록·검색·대화·분석 API와 작업실 화면을 제공합니다. |
| `sd/studio_chunking.py` · `sd/studio_retrieval.py` | `group400-v1` 분할, BM25와 벡터 검색의 RRF 결합, 재정렬 뒤 인접 구간을 합친 문맥 구성 |
| `sd/studio_providers.py` · `sd/studio_sample.py` | OpenAI·Anthropic 호출, Supabase 접근, 공개 샘플 임베딩 |
| `sd/author_analysis.py` · `sd/extract.py` · `sd/verify.py` · `sd/story_events.py` | 원고에서 인물·사물·관계·상태·사건을 추출하고, 인용을 원문과 대조한 뒤 두 번째 모델이 검증합니다. |
| `web/` | 작가 작업실 화면. `story-model.mjs`(노선도·성좌도 데이터 모델), `storyline.js`(이야기 노선도), `sky.js`(관계 성좌도), `reader.js`(원고 읽기와 강조), `app.js`(화면 연결) |
| `supabase/` | 계정별 원고·벡터·대화 저장소의 마이그레이션과 설정 |
| `data/demo/` | 「운수 좋은 날」 전사본 앞 절반과 검증된 예시 분석 |
| `scripts/` | 토크나이저 준비, 배포 점검, 공개 예시 생성, 예시 원고 가져오기와 분석 |
| `tests/` | Python·Node 테스트와 PGlite 기반 계정 격리 테스트 |
| `presentation/` | 발표자료 초안(pptx)과 생성기 |
| `experiments/` | 검색 방식을 정한 실험 코드(분할, 하이브리드 검색, 후보 수, 답변 모델, 사실 색인). 비공개 원고·문항·결과는 포함하지 않습니다. [실험과 결정](experiments/README.md) |

## 테스트

```sh
pip install -r requirements-studio.txt pytest
python scripts/prepare_tokenizer.py
python -m pytest -q
node --test tests/*.test.mjs
(cd tests/studio-db && npm install && npm test)
TIKTOKEN_CACHE_DIR=$PWD/.token-cache PYTHONPATH=.:experiments:experiments/core \
  python -m unittest discover -s experiments/tests
```

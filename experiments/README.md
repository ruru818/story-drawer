# 검색·답변 실험 코드

Story Drawer의 원고 검색 방식은 실험으로 정했습니다. 이 폴더는 그 실험을 실행한 Python 코드입니다.

## 원고 비공개 원칙

- 실험에는 협력 작가의 미발표 장편 원고(100편, 576,039자)를 원문 비공개 조건으로 사용했습니다. 최대 400토큰(cl100k_base) 단위로 나누면 1,699구간입니다.
- 원고, 질문·기준답, 모델 답변, 임베딩과 응답 캐시는 이 저장소에 **포함하지 않습니다**. `experiments/questions/`, `experiments/results/`, `experiments/cache/`, `*.sqlite`, `*.gz`는 `.gitignore`로 막아 두었습니다.
- 아래 표에는 집계 수치와 결정만 적었습니다. 질문 문장, 인물·사물 이름, 원문은 적지 않았습니다.

## 폴더 구성

| 경로 | 역할 |
|---|---|
| `core/chunking.py` | 원고를 줄 단위, 400토큰(`group400`), 800토큰(`group800`)으로 나눕니다. 회차 제목(`<N편>`)과 장면 구분을 경계로 지킵니다. |
| `core/structure.py` | 분할 기준을 정하기 전에 원고의 회차 제목과 구분선을 집계합니다. |
| `core/benchmark.py` | 미리 계산한 임베딩 캐시를 읽고 정답 구간 포함 여부를 셉니다. 실험 001의 평가기입니다. |
| `core/retrieval_eval.py` | 한국어 BM25, 벡터 검색, RRF 결합(상위 30개), 모델 재정렬(5개), 앞뒤 문맥을 붙인 4,000토큰 구성. 실험 002의 평가기이고 이후 실험이 검색 함수를 가져다 씁니다. |
| `core/openai_config.py` | 텍스트 작업을 실행하고 응답을 캐시합니다. 원고 속 지시를 자료로만 취급하게 하는 안전 지시를 넣습니다. 지금 코드는 Codex CLI로 실행하지만, 실험 002–013은 OpenAI API를 직접 호출했습니다. |
| `ana/index.py`, `ana/timeline.py` | 질문과 무관하게 원고에서 인물·사물·사건의 사실과 변화 이력을 미리 뽑아 두는 색인(ana)입니다. 질문이 들어오면 관련 대상의 기록을 고르고, 그 기록의 원문 근거만 답변 모델에 줍니다. |
| `runners/` | 실험별 실행 코드입니다. 아래 표를 보세요. |
| `tests/test_api_costs.py` | 채점 재사용, 캐시 잠금, 재정렬 응답 형식 등 모델 호출 비용을 줄이는 장치의 단위 테스트입니다. |

## 두 가지 지표

- **근거 회수**: 검색이 돌려준 원문이 지정한 근거 구간을 전부 덮는 질문 수. Python이 문자 위치로 판정합니다. 001–005, 015와 각 표의 근거 열이 이 지표입니다.
- **완답**: 답이 질문이 요구한 사실·회차·수량을 모두 맞힌 질문 수. 006–013은 GPT-5.5(추론 low)가 문항마다 여러 조건의 답을 출처를 가리고 순서를 섞어 함께 채점했고, 014는 GPT-6 Luna가 채점했습니다.
- 같은 답변 묶음도 함께 채점한 조건에 따라 점수가 흔들렸습니다. 008에서 만든 상위 100구간 답변은 이후 재채점에서 84–87을 받았습니다. 그래서 1–2문항 차이로는 우열을 정하지 않았고, 조건 비교는 같은 표 안에서만 합니다.

## 문항

- 001은 10문항, 002는 별도 24문항으로 쟀습니다.
- 003–014는 **개발 v1**(100문항)을 썼습니다. 네 유형(여러 회차 연결, 인물·물건·설정, 대사·화자, 바꿔 묻기)이 25문항씩입니다. 근거 회차가 겹치지 않는 **최종 v1**(100문항)은 003의 검색 평가와 013의 두 방식 비교에 썼습니다.
- 문항과 기준답은 작업 에이전트가 출제했고 작가가 쓴 질문은 아닙니다.
- 개발 v1은 11월 23일 작업 자료 유실로 폐기했습니다. 015는 새로 만든 **개발 v2**(100문항, 근거 183구절)를 썼고, 별도 **검증 v1**(100문항)은 아직 실행하지 않았습니다. 그래서 003–014는 지금 남은 자료만으로 다시 실행할 수 없습니다.

## 실험과 결정

| 번호 | 비교 | 결과 | 결정 | 실행 코드 |
|---|---|---|---|---|
| 001 | 원고 분할 크기 | 근거 회수 /10: 줄 단위 2, 400토큰 7, 800토큰 6, 400토큰+앞뒤 구간 8. 앞뒤 구간 조건은 반환 분량도 2.6배 | 400토큰 분할 + 앞뒤 구간 조회 | `core/chunking.py`, `core/benchmark.py` |
| 002 | 벡터 vs 벡터+BM25(RRF) vs 모델 재정렬 | 근거 회수 /24, 후보 30개 안: 20 → 23. 상위 5개: 11 → 16 → 재정렬 23 | 혼합 검색 + 재정렬을 다음 실험 기준으로 | `core/retrieval_eval.py` |
| 003 | 질문 바꿔 쓰기·나누기 | 근거 회수(개발 v1): 원래 79, 바꿔 쓰기 79, 나누기 78. 최종 v1에서 원래 질문 81(여러 회차 12/25) | 원래 질문 유지 | `runners/query_variants.py` |
| 004 | 후보 수와 선택 수 | 근거 회수: 후보 30→60개 79→81, 선택 5→10개 79→69 | 후보 60개에서 5개 선택(006에서 선택 단계가 없어져 대체됨) | `runners/candidate_count.py` |
| 005 | 근거 선택 지시문 | 근거 회수 81 → 80, 새로 성공 2·실패 3 | 기존 지시 유지 | `runners/selection_prompt.py` |
| 006 | 답변 모델 × 읽힐 원고(2×2) | 완답: GPT-4.1 mini 선택본 68 · 60개 55, GPT-6.2 Sol 선택본 79 · 60개 84 | 후보 60개를 Sol에 바로 전달(선택·재정렬 단계 제거) | `runners/answer_context.py` |
| 007 | 원고 전체 읽기 | 007 재채점에서 검색 60개 85 vs 전문 94. 같은 답이 008의 공동 채점에서는 83 vs 88 | 비교 기준으로 둠. 이후 실험에서는 다시 재지 않음 | `runners/full_manuscript.py`, `runners/episode_grading.py` |
| 008 | 모델(Sol/Luna) × 후보 60/100 + 전문 대조군 | 완답(같은 채점): Sol 60개 83 · 100개 87, Luna 60개 77 · 100개 86, Sol 전문 88. 입력 토큰 중앙값 100구간 25,362 vs 전문 371,196 | 상위 100구간 + Luna를 개발 기준으로 | `runners/candidate_context.py` |
| 009 | 원고 토큰의 10%까지 읽기 | 근거 회수 75→82, 완답 85→84 | 보류. 100구간 유지 | `runners/candidate_context.py` |
| 010 | ana 색인만으로 답하기 | 완답 87 → 75(여러 회차 20 → 12), 답변에 넘긴 구간 중앙값 100 → 3 | 상위 100구간 유지 | `runners/ana_answers.py` |
| 011 | 상위 100구간의 하위 10자리를 ana로 교체 | 근거 회수 75→80, 완답 87→82 | 교체 보류 | `runners/ana_answers.py` |
| 012 | 100구간 뒤에 10개 추가(일반 검색 vs ana) | 완답 기존 84, 일반 검색 82, ana 85(p=0.51). 여러 회차 완답은 기존 19, 일반 17, ana 16 | 기존 방식 유지 | `runners/ana_answers.py` |
| 013 | 별칭·변화 이력 ana vs 상위 100구간 | 완답 개발 86 vs 75(p=0.052), 최종 v1 90 vs 85(p=0.359). ana 답변 입력 토큰 중앙값 25,252 → 8,941(약 65% 감소) | 상위 100구간 유지, ana 개선 | `runners/qkv_timeline.py` |
| 014 | 실행 경로(구독/API)와 추론 강도 low→xhigh 재평가 | 개발 v1을 Luna xhigh로 다시 풀고 Luna가 채점: 상위 100구간 92, ana 81. 경로·강도·채점 모델이 함께 바뀌어 앞 실험과 비교할 수 없음 | 작가 질문은 상위 100구간 + Luna 유지 | (보고서·코드 미병합) |
| 015 | ana 대상 12/24 × 기록 48/96(개발 v2) | 근거 회수 /100: 12·48 65 → 24·96 72(새 실패 0). ana 입력 합계 +92.1%(o200k 텍스트 기준) | 24·96을 다음 검증 조건으로. 검증은 실행 전 | `runners/qkv_limits.py`, `runners/qkv_candidate_coverage.py` |

현재 기준은 **상위 100구간 + GPT-6 Luna**입니다. 최종 v1에서 완답 90/100(여러 회차 연결 20/25), 근거 회수 82/100입니다.

## 실행 방법

저장소 최상위에서 실행합니다.

```sh
pip install -r experiments/requirements.txt
python scripts/prepare_tokenizer.py
export TIKTOKEN_CACHE_DIR=$PWD/.token-cache
export PYTHONPATH=.:experiments:experiments/core
python -m unittest discover -s experiments/tests
```

공개 샘플(『운수 좋은 날』 앞 절반, `data/demo/lucky-half.txt`)로 분할과 단어 검색을 바로 확인할 수 있습니다.

```sh
python - <<'EOF'
from pathlib import Path
from chunking import chunks
from retrieval_eval import BM25
body = Path("data/demo/lucky-half.txt").read_text(encoding="utf-8")
for recipe in ("line", "group400", "group800"):
    print(recipe, len(list(chunks(body, recipe))))
corpus = list(chunks(body, "group400"))
print(BM25([c.text for c in corpus]).rank("김 첨지는 왜 걸음을 재촉했을까?", 5))
EOF
```

출력은 `line 32`, `group400 19`, `group800 8`, 그리고 BM25 상위 5개 구간 번호입니다. `group400`의 19구간은 Story Drawer가 Supabase에 저장한 공개 샘플 벡터 수와 같습니다.

`runners/`의 실험을 다시 실행하려면 비공개 입력이 필요합니다.

- 원고 UTF-8 TXT. 회차는 `<1편>`처럼 표시합니다.
- `experiments/questions/development.json`, `validation.json`: 문항마다 `id`, `question`, `reference_answer`, `evidence_episodes`, 정답 구간 `answer`, 유형 `type`
- 임베딩 캐시(SQLite): `text-embedding-3-large` 1,536차원 벡터
- 텍스트 모델 호출: 지금 코드는 ChatGPT에 로그인한 Codex CLI로 실행합니다(`core/openai_config.py`).

각 실행 코드의 인자는 `python -m experiments.runners.<이름> --help`로 확인합니다.

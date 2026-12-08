# 알림(리마인더)·PUSH 발송 구조 (A75)

## 한눈에

| 구성 | 역할 |
| --- | --- |
| `src/lib/push-schedule.ts` | **순수 로직** — 언제 보낼지(`planDueReminders`), 중복 판정(`claimSurvived`), 저장 형식(`parseReminderState`/`serializeReminderState`), 병합(`mergeForWrite`/`mergeFromServer`). import가 없어서 단위 테스트가 가능하다. |
| `src/app/api/push/dispatch/route.ts` | 실제 발송. **선점 기록 → 확인 → 발송** 순서. |
| `src/state/reminders.tsx` | 앱이 열려 있을 때 15초마다 확인 → 화면 팝업 + (로그인 상태면) dispatch 1회 호출. |
| `.github/workflows/push-dispatch.yml` | GitHub Actions 예비 크론 (5분 설정이지만 실제로는 1시간에 한 번 돈다 — 아래 참고). |
| 외부 1분 크론 (cron-job.org 등) | **정각 발송 담당.** 아직 등록 전이면 아래 "정각 발송 설정"을 따른다. |

## 왜 예전에는 30분 늦게 왔나

GitHub Actions 의 `schedule: */5` 는 무료 저장소에서 분 단위로 지켜지지 않는다.
2026-12-07 23:04 ~ 2026-12-08 09:31 실행 11건이 **모두 약 60분 간격**이었고
(14:04Z·15:07Z·16:16Z·17:21Z·18:20Z·19:53Z·20:46Z·21:42Z·22:42Z·23:38Z·00:31Z),
09:00 알림의 실제 발송 기록(`pushedAt`)은 `2026-12-08T00:31:21.399Z` = **09:31 KST** 였다.

Vercel Cron 은 Hobby 플랜에서 하루 1회만 허용되어 대안이 되지 못한다.
→ 분 단위 발송은 외부 크론이 필요하다.

## 왜 두 번 울렸나 (닫은 경로)

1. **앱과 크론이 둘 다 발송** — 예전 서버는 `발송 → pushedAt 기록` 순서라, 두 호출이 동시에
   들어오면 둘 다 "아직 안 보냄"으로 읽고 각각 발송했다. (여러 기기·여러 탭에서 앱을 켜 두면 잘 일어난다)
2. **앱이 pushedAt 을 지움** — 앱이 로컬 목록을 노션에 저장할 때 서버가 찍은 `pushedAt` 을
   모른 채 덮어써서, 이미 울린 알림이 다음 크론에서 또 울렸다.
3. **같은 시각 알림 2개** — 같은 항목·같은 시각에 알림을 두 번 등록할 수 있었다.
4. **SW `renotify: true`** — 같은 태그의 알림이 다시 오면 교체가 아니라 다시 울렸다.

지금은 ①발송 전에 선점(`pushedAt`)을 먼저 기록하고 2.5초 뒤 다시 읽어 자기 기록이 남아 있을 때만
발송한다(동시 실행 시 한 번만). ②클라이언트 저장 시 `mergeForWrite` 가 서버 기록을 보존한다.
③`addReminder` 가 같은 시각 중복을 막고, 서버도 같은 대상·같은 시각은 한 번만 보낸다.
④SW 는 `renotify: false`.

## 정각 발송 설정 (한 번만 하면 됨)

1. Vercel → 프로젝트 `my-diary-private` → Settings → Environment Variables
   - `CRON_SECRET` 값이 보이면 그 값을 그대로 쓴다.
   - 값이 가려져 있으면 새로 추가: Key `PUSH_CRON_SECRET`, Value 아무 긴 문자열, Production → 저장 → Redeploy.
2. https://cron-job.org 가입 → Create cronjob
   - URL: `https://my-diary-private.vercel.app/api/push/dispatch?secret=<위 값>`
   - Schedule: **Every 1 minute**, Method: GET
3. 확인: `/api/push/dispatch` 는 `{"ok":true,"now":"...","due":0,...}` 를 돌려준다.

## 점검 방법

- 알림 목록(노션 `[알림목록]`): 사람이 읽는 요약 + `{v:2, items, meta}` JSON.
  `pushedAt` 이 있으면 발송 완료. `meta.lastDispatchAt` 은 마지막 발송 시각.
- 단위 테스트: `npx tsc src/lib/push-schedule.ts --outDir .test-build --target es2022 --module commonjs --skipLibCheck && node tests/a75-push-schedule.test.mjs`

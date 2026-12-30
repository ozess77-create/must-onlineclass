# 룸 화상수업 시험판

영상은 Cloudflare Realtime SFU, 수업방과 화면은 Cloudflare Workers(무료 요금제)에서 돕니다. 운영 룸과 별개입니다.

- 올리기: 이 폴더에서 `npx wrangler@4.177.0 deploy`
- 설정값(비밀로 넣기, 코드에 적지 않기): `SFU_APP_ID`, `SFU_APP_SECRET`, `STAFF_CODE`, 선택 `TURN_KEY_ID`, `TURN_KEY_TOKEN`
- 한 달 사용량이 `MONTH_LIMIT_GB`(700)를 넘으면 새로 들어오는 것을 막고 구글 미트로 안내합니다. 사용량은 화면이 받은 양을 스스로 잰 값이라 청구액과 조금 다를 수 있습니다.
- 시험: `test/`. `sfu.js`는 시험용 가짜 SFU(werift 필요), 나머지는 가짜 카메라 시험. `.dev.vars`에 시험용 값과 `RTC_BASE`를 넣고 `wrangler dev`로 돌립니다.
- 화면: 보라 띠가 면접 책상이 된다. 책상 위에 남은 시간과 지금 질문, 책상 끝에 이름표(말하는 사람은 검정). 글꼴은 Pretendard(SIL Open Font License 1.1), `public/fonts`.
- 시험 순서: `a h i m n r v`. 다른 주소로 볼 때는 `ROOM=http://...`.

# 정리수납 교육 만족도 조사

가족센터 「정리수납 교육」이 끝난 뒤, 이용자는 휴대폰으로 만족도 조사에 답하고
담당자는 PC에서 결과를 보고 A4 한 장 결과보고서를 PDF로 저장하는 웹앱입니다.

## 주소

- 이용자 설문: `/?c=회차번호` (로그인 없음)
- 담당자 관리: `/admin` (이메일·비밀번호 로그인)

## 꼭 필요한 설정값 6개 (Vercel → Settings → Environment Variables)

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

값은 Firebase 프로젝트 설정의 "웹 앱" 구성에서 복사해 넣습니다.
코드에는 절대 직접 쓰지 않습니다.

## Firebase에서 켜 둘 것

- Firestore Database (보안 규칙은 안내받은 글 그대로 붙여넣기)
- Authentication → 로그인 방법 → 이메일/비밀번호
- Authentication → 사용자 → 담당자 계정 추가

## 문항을 바꾸고 싶을 때

`src/questions.js` 파일 하나만 고치면 설문·통계·보고서가 함께 바뀝니다.
(문항은 6개, 5점 척도로 고정입니다. 보안 규칙이 q1~q6만 받도록 되어 있어요.)

## 파일 구조

```
index.html, package.json, vite.config.js, vercel.json, .gitignore, README.md
public/og.png
src/main.jsx, App.jsx, Survey.jsx, Admin.jsx, firebase.js, questions.js, App.css
```

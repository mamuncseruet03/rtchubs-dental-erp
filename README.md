# Dental ERP — Flutter staff app

A Flutter client for the Dental ERP backend (`F:\polash\dental-erp`). One codebase for Android, iOS, web and Windows.

## Run it

1. Start the backend (MariaDB + Next.js on port 3000): `F:\polash\start-dental-erp.cmd`
2. Start the app: `F:\polash\start-dental-app.cmd`
   - This PC: http://localhost:8080
   - Another device on the same Wi-Fi (Mac, phone, tablet): http://192.168.31.75:8080
3. Demo login: `admin@demo-dental.com` / `Admin@123` (other demo roles: `doctor@demo-dental.com`, `reception@demo-dental.com`).

The web build is served by `tool/serve_web.mjs`, which also forwards `/api/*` to the backend, so no CORS setup is needed.

## Develop

Flutter lives in `F:\polash\tools\flutter`.

```powershell
$env:PATH = "F:\polash\tools\flutter\bin;$env:PATH"
cd F:\polash\dental_erp_app
flutter pub get
flutter analyze
flutter build web --release          # then: node tool/serve_web.mjs 8080
flutter run -d chrome                # dev mode (needs CORS or the proxy)
```

### Android / iOS

- Android needs JDK 17 + Android SDK (not installed on this PC yet). Then `flutter build apk --release`.
- On a phone the app asks for the server address on the login screen ("Server: ..."); the default is `http://192.168.31.75:3000`.
- iOS needs a Mac with Xcode: `flutter build ios`.
- `--dart-define=API_BASE_URL=https://your-server` bakes a different default server into a build.

## What's in it

| Area | Screens | Roles |
|---|---|---|
| Login | email + password via `POST /api/auth/mobile-token` (8 h Bearer token), server address setting | all |
| Home | KPIs, quick actions, today's appointments, status chart, revenue chart, upcoming, low stock | all (money for billing/report roles) |
| Patients | search + infinite list, detail (overview, dental chart, visits, billing, history), add/edit with medical history, call | all |
| Dental chart | FDI tooth chart, record condition/severity/surfaces per tooth | all |
| Schedule | week strip / all list, status filters, book with free-slot picker, confirm, check-in, start, check-out, reschedule, no-show, cancel | all |
| Treatments | list + plans, create (procedure search), start, complete with follow-up | Admin, Doctor |
| Prescriptions | list, create from medicine catalogue or custom, detail | Admin, Doctor |
| Billing | month summary, invoices by status, create from unbilled treatments / procedures / custom lines with discount, record payment, finalize, cancel, **View PDF** (preview, Download, Print — built in the app with `pdf` + `printing`, works on web and iOS) | Admin, Accountant, Receptionist |
| Lab | orders with late flag, detail, status updates, call lab | Admin, Doctor, Lab tech |
| Inventory | items with stock colour, stock in/out, alerts | Admin |
| Staff | today's attendance (mark), team, leave approve/reject | Admin |
| Reports | patients, operations, clinical, finance (with period picker) | Admin, Accountant, Doctor |
| Notifications, Search, More | inbox + mark read, global search, profile, sign out | all |

## Structure

```
lib/
  main.dart, app.dart          entry, router (go_router) with role guards
  core/                        API client (dio), auth/session, env, JSON helpers, formatting, theme, shared widgets
  features/<area>/             screens per module
tool/serve_web.mjs             static server + /api proxy for the web build
```

State: Riverpod. Navigation: go_router. HTTP: dio. Storage: flutter_secure_storage (mobile) / local storage (web).

## Known backend gaps

- Push notifications: `POST /api/notifications/register-device` only accepts the web cookie, and the backend has no push sender yet.
- No token refresh: after 8 hours the app returns to the login screen.

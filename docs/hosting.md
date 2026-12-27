# Hosting: lista kontrolna

1. `NODE_ENV=production` + silny `JWT_SECRET` — serwer **nie wystartuje** bez niego.
2. Serwer **odmówi startu**, jeśli konto admina ma demo-hasło `admin123` (np. gdy wgrasz lokalną bazę) — zmień hasło lub zacznij od pustej bazy.
3. Po pierwszym logowaniu zmień hasło w **Panelu Ligi → Personalizacja & Bezpieczeństwo** i rozważ włączenie **„Wymagaj zalogowania do głosowania na MVP”** (anonimowe głosy da się mnożyć, czyszcząc przeglądarkę).
4. HTTPS (HSTS jest włączone) oraz regularna kopia zapasowa pliku bazy.

## Zabezpieczenia w aplikacji

- hasła: `scrypt` + sól, porównanie `timingSafeEqual`; tokeny HMAC-SHA256 ważne 14 dni,
- zmiana hasła unieważnia wszystkie stare sesje; rola użytkownika jest zawsze czytana z bazy,
- nagłówki `helmet` (CSP, HSTS, `frame-ancestors 'none'`, `nosniff`), rate-limit logowania/rejestracji/głosów/zgłoszeń,
- parametryzowane zapytania SQL, walidacja e-maili, kolorów (`#rrggbb`), dat, wyników setów i linków (tylko `http/https`),
- zgłoszenia drużyn (dane kapitanów) widoczne wyłącznie dla admina; błędy serwera nie zdradzają stack trace.

Stan serwera: `GET /api/health`. Klucz: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

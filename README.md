# VOLLEY PRO LEAGUE

Kompletna aplikacja webowa dla ligi siatkarskiej gotowa do pracy lokalnie oraz do wdrożenia na hosting produkcyjny (VPS, Railway, Render, Fly.io).

## Funkcjonalności

- **Wizytówka Ligi** — personalizowana nazwa, kolory, statystyki sezonu, hit kolejki, aktualności, strefa sponsorów i dane kontaktowe.
- **Wielodywizyjność** — oddzielne tabele, terminarze, rankingi MVP i play-offy dla każdej kategorii (np. *1. Liga Mężczyzn*, *Liga Mikstów*).
- **Tabela Ligowa (FIVB) + Eksport** — automatyczne punkty (`3/2/1/0`), ratio setów, małe punkty, forma z 5 meczów, eksport do **CSV (Excel)** oraz **grafika PNG 1080×1080**.
- **Kolejki, Godziny, Wyniki i Wideo** — filtrowanie kolejek, dokładne godziny i hale, sety, linki wideo (YouTube) oraz **generator grafik PNG 1080×1080 na Instagram/Facebook** dla każdego meczu.
- **Drabinka Play-off** — automatyczne parowanie Top 4 (półfinały → mecz o 3. miejsce i Wielki Finał) z automatycznym awansem zwycięzców.
- **Głosowanie na MVP** — głosowanie kibiców z zapisem w SQLite, opcjonalnym wymogiem logowania oraz podium sezonu.
- **Zgłoszenia Drużyn i Sponsorzy** — publiczny formularz rejestracji nowej drużyny z akceptacją w panelu admina oraz sekcja partnerów ligi.
- **Panel Organizatora (Admin)** — wpisywanie wyników i MVP, generator terminarza *każdy z każdym* (Round-Robin), zarządzanie drużynami, zawodnikami, aktualnościami, sponsorami, zgłoszeniami, zmianą hasła i personalizacją.

## Stack technologiczny

- **Frontend:** React 18, Vite 6
- **Backend:** Node.js (v24+), Express 4, `helmet`, `express-rate-limit`
- **Baza danych:** SQLite (`node:sqlite`, plik `server/league.db` tworzony automatycznie)
- **Bezpieczeństwo:** `crypto.scrypt` + `timingSafeEqual`, podpisane tokeny JWT (`HMAC-SHA256`), parametryzowane zapytania SQL, walidacja URL, ochrona przed brute-force i spamem.

## Uruchomienie lokalne

Wymagany **Node.js 22.13+** (zalecany 24 LTS) — aplikacja używa wbudowanego `node:sqlite`.

```bash
# 1. Instalacja zależności
npm install

# 2. Build frontendu i uruchomienie serwera
npm run build
npm start
```

Aplikacja działa pod adresem: **http://localhost:3001** (health check: `/api/health`).

Tryb developerski (live reload, frontend na http://localhost:5173):
```bash
npm --prefix client install
npm run dev
```

## Domyślne konta (tylko tryb lokalny)

| Rola | E-mail | Hasło |
| :--- | :--- | :--- |
| Organizator (Admin) | `admin@liga.pl` | `admin123` |
| Kibic | `kibic@liga.pl` | `kibic123` |

Na produkcji (`NODE_ENV=production`) te konta **nie są tworzone** — patrz niżej.

## Wdrożenie na hosting

### Zmienne środowiskowe (szczegóły w `.env.example`)

| Zmienna | Wymagana | Opis |
| :--- | :---: | :--- |
| `NODE_ENV` | ✔ | `production` |
| `JWT_SECRET` | ✔ | losowy klucz min. 24 znaki — `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `DB_PATH` | ✔* | plik bazy na **trwałym wolumenie**, np. `/data/league.db` (*inaczej dane znikną przy redeployu) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | – | konto admina tworzone przy pierwszym starcie; bez hasła serwer wygeneruje losowe i wypisze je raz w logach |
| `CORS_ORIGIN` | – | tylko jeśli frontend stoi na innej domenie |
| `TRUST_PROXY` | – | liczba proxy przed aplikacją (domyślnie 1 na produkcji) |

### Railway / Render (Node)
- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- Podłącz dysk/wolumen i ustaw `DB_PATH` na ścieżkę w nim.

### Docker (VPS, Fly.io, Coolify…)
```bash
docker build -t volley-league .
docker run -d -p 3001:3001 -v league-data:/data \
  -e JWT_SECRET=<losowy-klucz> -e ADMIN_PASSWORD=<silne-haslo> volley-league
```
Przed kontenerem postaw reverse proxy z HTTPS (Caddy / Nginx / Cloudflare).

### Checklista bezpieczeństwa
1. `NODE_ENV=production` + silny `JWT_SECRET` — serwer **nie wystartuje** bez niego.
2. Serwer **odmówi startu**, jeśli konto admina ma demo-hasło `admin123` (np. gdy wgrasz lokalną bazę) — zmień hasło lub zacznij od pustej bazy.
3. Po pierwszym logowaniu zmień hasło w **Panelu Ligi → Personalizacja & Bezpieczeństwo** i rozważ włączenie **„Wymagaj zalogowania do głosowania na MVP”** (anonimowe głosy da się mnożyć, czyszcząc przeglądarkę).
4. HTTPS (HSTS jest włączone) oraz regularna kopia zapasowa pliku bazy.

### Zabezpieczenia w aplikacji
- hasła: `scrypt` + sól, porównanie `timingSafeEqual`; tokeny HMAC-SHA256 ważne 14 dni,
- zmiana hasła unieważnia wszystkie stare sesje; rola użytkownika jest zawsze czytana z bazy,
- nagłówki `helmet` (CSP, HSTS, `frame-ancestors 'none'`, `nosniff`), rate-limit logowania/rejestracji/głosów/zgłoszeń,
- parametryzowane zapytania SQL, walidacja e-maili, kolorów (`#rrggbb`), dat, wyników setów i linków (tylko `http/https`),
- zgłoszenia drużyn (dane kapitanów) widoczne wyłącznie dla admina; błędy serwera nie zdradzają stack trace.

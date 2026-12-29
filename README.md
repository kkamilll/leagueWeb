# LeagueWeb

[![Testy](https://github.com/kkamilll/leagueWeb/actions/workflows/tests.yml/badge.svg)](https://github.com/kkamilll/leagueWeb/actions/workflows/tests.yml)

Strona i panel organizatora dla ligi siatkarskiej: tabele, terminarz, wyniki, play-offy i głosowanie na MVP.

**[Demo](https://kkamilll.github.io/leagueWeb/)**

![LeagueWeb, strona główna](docs/screenshot.png)

## Funkcje

- **Dywizje i sezony:** osobne tabele, terminarze i play-offy, własne zasady w każdym sezonie
- **Tabela:** punktacja FIVB lub uproszczona, sety i małe punkty, forma, eksport CSV i PNG
- **Mecze:** kolejki, godziny, hale, wideo, grafika 1080×1080 do mediów społecznościowych
- **Play-off:** pary z Top 4 i automatyczny awans zwycięzców
- **Kibice:** głosowanie na MVP, aktualności, zgłaszanie drużyn
- **Panel organizatora:** wyniki i statystyki z meczu, walkowery, przełożenia, kary punktowe, generator terminarza, składy wklejane z listy, logo drużyn, transfery, zgłoszenia, aktualności, sponsorzy, regulamin, konta współorganizatorów

## Uruchomienie

Wymaga Node.js 22.13 lub nowszego.

```bash
npm install
npm run build
npm start    # http://localhost:3001
```

| Komenda | Opis |
| --- | --- |
| `npm run dev` | Praca nad kodem, `http://localhost:5173` |
| `npm test` | Testy API i bezpieczeństwa |
| `npm run build:demo` | Wersja na GitHub Pages w `client/dist-demo` |
| `npm run backup` | Kopia bazy do katalogu `backup` obok niej |

| Konto demo (tylko lokalnie i w demo) | Hasło |
| --- | --- |
| `admin@liga.pl` (organizator) | `admin123` |
| `kibic@liga.pl` (kibic) | `kibic123` |

## Własna liga

1. Zaloguj się jako organizator i otwórz Panel → Ustawienia → **Zacznij nową ligę**. Dane demo znikną, a ich kopia zostanie w katalogu `backup` obok bazy.
2. W „Drużyny i składy” dodaj drużyny i zawodników albo wklej gotowe listy.
3. W „Terminarz” kliknij **Ułóż terminarz**.
4. Po meczach wpisuj wyniki w „Wyniki”. Tabela i rankingi liczą się same.

„Przegląd” pokazuje, co zostało do zrobienia i które mecze czekają na wynik.

## Konfiguracja

Wzór: [`.env.example`](.env.example).

| Zmienna | Opis |
| --- | --- |
| `NODE_ENV` | `production` na serwerze |
| `JWT_SECRET` | Losowy klucz, min. 24 znaki; w produkcji wymagany |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Pierwsze konto organizatora; bez hasła serwer wylosuje je i raz pokaże w logach |
| `DB_PATH` | Plik bazy na trwałym dysku, np. `/data/league.db` |
| `DEMO_DATA` | `true` dodaje przykładową ligę; w produkcji domyślnie pusta |
| `HOST`, `PORT` | Adres i port; lokalnie `127.0.0.1:3001` |
| `CORS_ORIGIN` | Tylko gdy strona działa na innej domenie niż API |
| `TRUST_PROXY` | Liczba proxy przed aplikacją, w produkcji domyślnie `1` |

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | GitHub Pages (demo) | w przeglądarce | nic, publikuje się po `git push` |
| **Teraz** | Na komputerze | SQLite | patrz Uruchomienie |
| **Może być** | Własny serwer (VPS) | SQLite | Docker, domena i HTTPS (Caddy) |
| **Może być** | Render, Railway, Fly.io | SQLite | podłączyć repozytorium i płatny trwały dysk |
| **Później** | Kilka serwerów | PostgreSQL, np. Neon lub Supabase | zmiany w kodzie zapytań do bazy |

W demo zmiany widzi tylko osoba, która je wprowadziła. Prawdziwa liga potrzebuje serwera:

```bash
docker build -t leagueweb .
docker run -d -p 3001:3001 -v league-data:/data \
  -e JWT_SECRET=<losowy-klucz> -e ADMIN_PASSWORD=<silne-haslo> leagueweb
```

Bez Dockera: `npm install && npm run build`, potem `npm start`. Krok po kroku: [docs/hosting.md](docs/hosting.md).

## Bezpieczeństwo

Hasła haszowane scryptem, sesje unieważniane po zmianie hasła, uprawnienia sprawdzane przez serwer, limity logowania, rejestracji i głosów, zapytania parametryzowane, nagłówki CSP i HSTS. W produkcji serwer nie wystartuje bez `JWT_SECRET` ani z hasłem demo.

## Budowa

React 18, Vite 6, Express 4 i wbudowane w Node.js SQLite; w demo SQLite skompilowane do WebAssembly.

```
client/src/       interfejs
client/src/demo/  API uruchamiane w przeglądarce
server/api.js     trasy i uprawnienia, wspólne dla serwera i demo
server/schema.js  schemat bazy i dane startowe
tests/            testy API i bezpieczeństwa
```

Plany rozwoju: [TODO.md](TODO.md).

## Autor i licencja

[Kamil](https://github.com/kkamilll). Licencja [MIT](LICENSE).

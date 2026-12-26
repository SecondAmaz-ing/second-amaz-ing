# SECOND AMAZ-ING

Privater Tracker für Einkäufe, Verkäufe und Gewinn. Oberfläche auf GitHub Pages, Daten, Fotos und Login bei Supabase.

## Einrichten

1. Auf supabase.com ein kostenloses Projekt anlegen, Region Frankfurt.
2. Im **SQL Editor** den Inhalt von `schema.sql` einfügen und einmal ausführen. (`update-2026-12.sql` ist nur für Datenbanken, die vor dem 26.12.2026 angelegt wurden.)
3. Unter **Authentication > Users > Add user** den Login anlegen (E-Mail und langes Passwort, „Auto Confirm User“ an).
4. In den **Authentication**-Einstellungen neue Registrierungen abschalten („Allow new users to sign up“ aus).
5. Unter **Project Settings** die Projekt-URL und den **publishable** (früher **anon**) Key kopieren und in `config.js` eintragen. Niemals den secret- oder service_role-Key.
6. Ein öffentliches GitHub-Repo anlegen und alle Dateien hochladen.
7. Im Repo unter **Settings > Pages** „Deploy from a branch“, `main`, `/ (root)` wählen.

Das Repo enthält nur Programmcode. Artikel, Fotos und Passwort liegen nicht darin.

## Gut zu wissen

- **Pause:** Kostenlose Supabase-Projekte pausieren nach einer Woche ohne Nutzung. Dann im Supabase-Dashboard wieder starten.
- **Sicherung:** Im kostenlosen Tarif gibt es keine automatischen Backups. Regelmäßig unter „Artikel“ ein Backup als Excel herunterladen. Es lässt sich über „Excel oder CSV importieren“ wieder einspielen. Fotos sind darin nicht enthalten.
- **Speicher:** 1 GB für Fotos. Sie werden vor dem Hochladen automatisch verkleinert.
- **Gewinn:** Verkaufspreis minus alle Einkaufs- und Verkaufskosten. Eigene Steuern auf den Gewinn sind nicht berücksichtigt.
- **Rückgabe und Storno:** Zählen weder zum Lager noch zu Umsatz und Gewinn. Ist der Artikel wieder da, den Status auf „Auf Lager“ stellen.

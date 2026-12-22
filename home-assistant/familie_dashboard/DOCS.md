# Installation

1. Dieses Repository im Home-Assistant-App-/Add-on-Store hinzufügen.
2. **Familien-Dashboard** installieren.
3. Benötigte Schlüssel unter **Konfiguration** hinterlegen.
4. **Beim Booten starten** aktivieren und die App starten.
5. **Weboberfläche öffnen** und Verbindungen in den Dashboard-Einstellungen einrichten.

Updates werden über den Home-Assistant-Store installiert. Die App dabei installiert lassen, damit ihr Datenbereich erhalten bleibt.

Für einen eigenen Build das vollständige Add-on mit <code>npm run package:ha</code> bauen. WebUntis und die anderen Verbindungen benötigen den Server im Add-on. Die mit <code>npm run build</code> erzeugten Dateien allein enthalten nur die Oberfläche.

## WebUntis-Zugang verwalten

Die Dashboard-Einstellungen mit der Einstellungs-PIN entsperren und **Stundenpläne → WebUntis-Zugang → WebUntis verwalten** öffnen. Dort lässt sich der Zugang mit **Neu anmelden** ersetzen. **Verbindung trennen** löscht nach Bestätigung die gespeicherte Anmeldung; der manuelle Stundenplan bleibt erhalten. Auf der Stundenplanseite steht bei einer fehlgeschlagenen Wiederverbindung der letzte bekannte Fehler.

## Kalender abonnieren

Im Familien-Dashboard **Einstellungen → Kalender → Kalender-Abos** öffnen und **Schulferien Berlin abonnieren** wählen. Für weitere Kalender unter **Weiteren ICS-Kalender abonnieren** einen Namen und den öffentlichen HTTPS-Link zur ICS-Datei eingeben. Auch <code>webcal://</code>-Links funktionieren, wenn der Anbieter HTTPS unterstützt.

Die Termine erscheinen schreibgeschützt im Kalender. Die Filter über dem Kalender blenden jedes Abo ein oder aus. Das Add-on lädt die Daten alle sechs Stunden und zeigt bei einem vorübergehenden Fehler den zuletzt geladenen Stand weiter an. Die Abos und ihre Daten gelten für alle Bildschirme.

Unter **Kalender-Abos** lässt sich neben jedem Abo die **Farbe** wählen und mit **Standard** zurücksetzen. Die Farbe gilt für die Termine und den Eintrag in der gemeinsamen Kalenderlegende.

## Direkt im Browser oder in Fully Kiosk öffnen

1. In **Home Assistant → Einstellungen → Apps (früher Add-ons) → Familien-Dashboard → Konfiguration** den Abschnitt **Optionen** öffnen.
2. Im Feld **Zugangskennwort für den Direktzugriff** (`direct_access_password`) ein eigenes Kennwort mit mindestens acht Zeichen eintragen. Falls das Feld fehlt, die ungenutzten optionalen Konfigurationsoptionen einblenden.
3. **Speichern** und die App **Familien-Dashboard** neu starten.

Alternativ unter **Optionen → ⋮ → In YAML bearbeiten** die folgende Zeile ergänzen und den Platzhalter durch das eigene Kennwort ersetzen. Steht dort nur `{}`, diesen Eintrag ersetzen. Vorhandene Optionen beibehalten. Anschließend speichern und die App neu starten.

```yaml
direct_access_password: "EIGENES_KENNWORT"
```

Unter **Netzwerk** ist Port **8098** vorgesehen. Danach im Heimnetz `http://homeassistant.local:8098/` öffnen; alternativ die IP-Adresse des Home-Assistant-Geräts mit `:8098` verwenden. Den Port nur im Heimnetz verwenden und keine Internet-Portfreigabe dafür anlegen.

Beim ersten Aufruf das Zugangskennwort eingeben. Der Browser merkt sich die Anmeldung für 90 Tage, auch nach App- oder Home-Assistant-Neustarts. Ein geändertes Kennwort macht bestehende Anmeldungen ungültig. In Fully Kiosk diese direkte Adresse als **Start URL** eintragen. Kalender, Einstellungen und Sperrstatus sind dieselben wie beim Aufruf über Home Assistant. Die eigene Display-PIN gilt weiterhin für **Deaktivieren**.

Die neue Startansicht behält beim Wechsel der Menüpunkte die bisherige Ansicht bei, bis die nächste bereit ist. Der Home-Assistant-Rahmen wird beim Direktaufruf nicht geladen.

Falls **Haussteuerung** bisher einen relativen Link wie `/lovelace/0` verwendet, in den Dashboard-Einstellungen eine vollständige Home-Assistant-Adresse einschließlich Port hinterlegen, zum Beispiel `http://homeassistant.local:8123/lovelace/0`.

## Displaysperre

Unter **Einstellungen → Allgemein → Displaysperre** die Bildschirm-Entität der Fully-Kiosk-Integration auswählen, eine eigene vierstellige Display-PIN vergeben und **Displaysperre speichern** drücken. Die Display-PIN ist unabhängig von der Einstellungs-PIN.

**Deaktivieren** sperrt alle Dashboard-Ansichten und schaltet das ausgewählte Display aus. Nach dem Aufwecken öffnet eine Berührung das PIN-Ziffernfeld. Das Gerät muss das Aufwecken durch Berührung unterstützen.

Die App stellt die Statusentität `binary_sensor.familien_dashboard_gesperrt` bereit: `on` bedeutet gesperrt, `off` bedeutet aktiv. Die Bewegungsautomation darf den Bildschirm nur bei `off` schalten. Dafür vor den Bildschirmaktionen diese Bedingung ergänzen und nach Wartezeiten erneut prüfen:

```yaml
condition: state
entity_id: binary_sensor.familien_dashboard_gesperrt
state: "off"
```

Sperrstatus und PIN bleiben bei App-Neustarts erhalten. Nach einem Home-Assistant-Neustart stellt die laufende App die Statusentität automatisch wieder her. Bei unbekanntem oder nicht verfügbarem Status ist die Bedingung nicht erfüllt.

Falls Fully Kiosk beim Aufwachen vor der Webseite noch kurz eine helle Fläche zeigt, unter **Advanced Web Settings → Default Webview Background Color** die Farbe `#10151E` einstellen.

## Android-Apps öffnen

Unter **Apps** öffnet die Cookidoo-Kachel die installierte Thermomix-Cookidoo-App. In Fully Kiosk unter **Advanced Web Settings → Open Other URL Schemes** App-Links zulassen. Wenn die JavaScript-Schnittstelle bereits aktiviert ist, wird alternativ die dokumentierte Fully-Funktion zum App-Start verwendet. Bei Bedarf `com.vorwerk.cookidoo` in der App-Freigabeliste erlauben; bei Android Lock Task Mode auch dessen Freigaben beachten.

Die Cookidoo-Kachel verwendet die Startaktivität der Android-App. Falls deine App-Version eine andere Startaktivität hat, öffne in Fully unter **Universal Launcher → Select Items to Show** den Cookidoo-Eintrag. Den dort angezeigten **Component Name** kannst du im Dashboard unter **Apps → Cookidoo & Rückweg einrichten** eintragen. Die Einstellung gilt für diesen Browser und diese Dashboard-Adresse. Ein leeres Feld verwendet den Standard.

Für den Rückweg Fully Kiosk als Android-Standard-Startapp festlegen und die Android-Home-Taste bzw. Home-Geste erreichbar lassen. **Home** führt aus Cookidoo zurück zu Fully; **Android-Zurück** führt nach dem Verlassen von Cookidoo ebenfalls zurück. Das Dashboard bleibt geöffnet und wechselt nach der Rückkehr zum Kalender. Eine aktive Displaysperre erfordert weiterhin die Display-PIN.

Ein Web-Button kann nicht über einer fremden Android-App liegen. Ein dauerhaft sichtbarer Rückkehrbutton benötigt eine gesonderte Android-Overlay-Lösung. Am Rechner ist Cookidoo über **Im Browser öffnen** erreichbar.

Herstellerhinweise: [Externe Apps in Fully Kiosk](https://www.fully-kiosk.com/docs/en/faq/otherapps), [JavaScript-Schnittstelle](https://www.fully-kiosk.com/docs/en/api/javascript).

## Fotos aus einer Home-Assistant-Automation anzeigen

Diese Funktion benötigt die aktualisierte Add-on-Version einschließlich der lesenden Medienfreigabe (`media:ro`). Unter **Einstellungen → Notizen → Foto-Hinweise aus Home Assistant** einen Zugangsschlüssel erzeugen. Die dort angezeigte **Authorization** einschließlich `Bearer ` in Home Assistant als Secret speichern. Dieser Schlüssel erlaubt ausschließlich das Senden von Foto-Hinweisen und wird nur einmal angezeigt. Ein neuer Schlüssel ersetzt den bisherigen. Der Standard für die Standzeit ist dort ebenfalls einstellbar.

In Home Assistant in `secrets.yaml` ergänzen:

```yaml
familien_dashboard_notify_authorization: "HIER_DEN_KOPIERTEN_AUTHORIZATION_WERT_EINSETZEN"
```

In `configuration.yaml` unter `rest_command` ergänzen; einen vorhandenen Abschnitt erweitern, keinen zweiten gleichnamigen Abschnitt anlegen:

```yaml
rest_command:
  familien_dashboard_foto:
    url: "http://homeassistant.local:8098/local/familie/api/notify"
    method: POST
    headers:
      Authorization: !secret familien_dashboard_notify_authorization
    content_type: "application/json"
    payload: >-
      {{ {
        "title": title | default("Foto-Hinweis"),
        "message": message | default(""),
        "image": image,
        "duration": duration | default(20) | int
      } | to_json }}
```

Bei Bedarf die Geräteadresse und den freigegebenen Add-on-Port anpassen. Für diesen Endpunkt ist kein Browser-Login und kein `direct_access_password` notwendig; er prüft ausschließlich seinen eigenen Zugangsschlüssel. Keine Schlüssel in URLs aufnehmen. Nach der Änderung die REST-Befehle neu laden oder Home Assistant neu starten.

Direkt nach dem Erstellen des Schnappschusses diese Aktion in die Automation aufnehmen. Den Bildpfad durch den bereits in `camera.snapshot` verwendeten Pfad ersetzen:

```yaml
- action: rest_command.familien_dashboard_foto
  continue_on_error: true
  data:
    title: "Kamera"
    message: "Ein neues Kamerabild ist verfügbar."
    image: "/media/snapshots/bild.jpg"
    duration: 20
```

`duration` ist die Standzeit in Sekunden (5–3600). Bei direktem API-Aufruf ohne `duration` gilt die Standard-Standzeit aus den Einstellungen. Unterstützt werden JPEG, PNG und WebP bis 8 MB. Die Aktion sollte `continue_on_error: true` behalten, damit weitere Aktionen auch bei ausgeschaltetem Add-on ausgeführt werden.

Der Server liest `/media/…` nur aus der eingebundenen Medienfreigabe. Auch `media-source://media_source/local/…`, `/local/…` aus Home Assistant sowie Base64-Bilddaten (`data:image/jpeg;base64,…`) im Feld `image` sind möglich. Für einen aktuellen Kamera-Schnappschuss kann ein direkter JSON-Aufruf alternativ `camera: camera.beispiel` anstelle von `image` senden; der Server verwendet dafür seinen vorhandenen Home-Assistant-Zugang. Freie externe Bild-URLs werden nicht geladen.

Offene Dashboards empfangen das Foto sofort über eine dauerhafte Serververbindung und zeigen es mit Countdown im Vollbild. Die Anzeige bleibt bei internen Seitenwechseln erhalten. Ein neuer Hinweis ersetzt den bisherigen. Nach Ablauf werden das Foto und der Hinweis aus dem flüchtigen Dashboard-Speicher entfernt; es entsteht keine dauerhafte Fotohistorie. Die ursprüngliche Bilddatei in Home Assistant bleibt bestehen. Ein Add-on-Neustart verwirft laufende Foto-Hinweise, behält aber Schlüssel und Standard-Standzeit bei.

Eine aktive Displaysperre wird nicht aufgehoben. Nach dem Entsperren wird nur ein noch nicht abgelaufener Hinweis angezeigt. Das Dashboard muss im Vordergrund geöffnet sein; die Funktion weckt weder Android noch eine andere Android-App auf. Ein ausgeschaltetes Display kann die Automation bei Bedarf über dessen Home-Assistant-Entität einschalten, unter Beachtung des Sperrstatus.

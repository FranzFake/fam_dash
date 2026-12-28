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

## iPhone-Ansicht

In Safari im Heimnetz `http://homeassistant.local:8098/local/familie/klar-varianten/iphone.html` öffnen und mit dem Kennwort für den Direktzugriff anmelden. Über **Teilen → Zum Home-Bildschirm** lässt sich die Ansicht wie eine App öffnen. Auf dem Home-Bildschirm kann eine erneute Anmeldung nötig sein.

Das Menü bietet **Hinweise**, **Einkauf** und **Einstellungen**. Ein neuer Hinweis erscheint in der Notizspalte des Wanddashboards. Im Formular lassen sich Farbe und Anzeige wählen: **Dezent**, **Signalleiste**, **Lichtsaum**, **Blinksignal** oder **Fokuskarte**. Die Fokuskarte öffnet einen wichtigen Hinweis automatisch groß am Wanddisplay. Unter **Einkauf** stehen die bestehenden Dashboard-Listen zur Auswahl; hinzugefügte oder abgehakte Artikel werden über den gemeinsamen App-Speicher synchronisiert.

Unter **Einstellungen → Einkaufsansicht** stehen **Alle Listen** untereinander, **Eine Liste auswählen** und der **Marktmodus** mit größeren Zeilen zur Auswahl. Erledigte Artikel lassen sich ein- oder ausblenden. Die Ansicht wird nur auf dem jeweiligen Gerät gespeichert.

In **Alle Listen** hat jede Liste ihren eigenen Knopf **+ Artikel**. Unter **Einstellungen → Listen sortieren** lässt sich die Reihenfolge mit den Pfeilen ändern. Diese Reihenfolge gilt auf dem jeweiligen Gerät.

Unter **Einstellungen → Aufbewahrung** lässt sich mit der Einstellungs-PIN festlegen, nach wie vielen Stunden abgehakte Artikel automatisch gelöscht werden. **0** bedeutet, dass sie bleiben. Die Dauer gilt für lokale Einkaufslisten und wird vom Add-on auch ohne geöffnete Ansicht angewendet. Beim Einschalten erhalten bereits erledigte Artikel ohne bekannten Abschlusszeitpunkt die volle eingestellte Dauer.

Beim **Artikel hinzufügen** lassen sich Anzahl oder Menge, Gewicht, Volumen, Typ oder Variante, Marke und weitere Eigenschaften direkt eintragen. Beim nächsten Hinzufügen desselben Artikelnamens werden die zuletzt gespeicherten Angaben vorgeschlagen. Sie bleiben auch nach dem Löschen des Artikels aus der Liste erhalten. Vorhandene Artikel lassen sich über das Stiftsymbol bearbeiten.

Wichtige Hinweise zeigen in der iPhone-Liste **Wartet auf Bestätigung**. Nach der Bestätigung am Wanddisplay zeigt dieselbe Karte **Bestätigt** mit Datum und Uhrzeit.

Zum Einkaufen außerhalb des Heimnetzes braucht das iPhone eine Verbindung ins Heimnetz, etwa über ein vorhandenes VPN. Bei VPN-Zugriff gegebenenfalls die lokale IP-Adresse statt `homeassistant.local` verwenden. Die Ansicht benötigt für Änderungen eine Verbindung zum Dashboard.

## Einkaufslisten über Home Assistant und Alexa

1. **Home Assistant Core 2026.7 oder neuer** installieren. In **Einstellungen → Geräte & Dienste** die offizielle Integration **[Alexa Devices](https://www.home-assistant.io/integrations/alexa_devices/)** einrichten und das Amazon-Konto dort anmelden. Eventuelle Anmeldebestätigungen erfolgen in Home Assistant.
2. In Alexa bei Bedarf eigene Listen anlegen, etwa „Supermarkt“ und „Drogerie“. In Home Assistant unter **To-do-Listen** prüfen, dass sie als `todo.*` erscheinen. Neu bereitgestellte Listen werden beim erneuten Öffnen der Auswahl im Familien-Dashboard gefunden. Für eigene Listen muss Alexa den Namen erkennen, zum Beispiel „Alexa, setze Brot auf die Supermarkt-Liste.“
3. Im Familien-Dashboard **Einstellungen → Einkauf → Home-Assistant-Listen verwalten** aufrufen. Auf dem iPhone steht der Knopf unter **Einstellungen → Home Assistant und Alexa**. Listen auswählen, Anzeigenamen, Farben, Symbole und Reihenfolge festlegen und die gewünschte Standardliste markieren. Die Konfiguration gilt für beide Oberflächen. Anzeigenamen im Dashboard ändern den Namen für den Sprachbefehl bei Alexa nicht.
4. Nach dem Verknüpfen erscheinen Alexa-Einträge automatisch. Wenn du im Dashboard einen Artikel hinzufügst, umbenennst oder abhakst, wird die Änderung über Home Assistant an die ursprüngliche Liste gesendet. Eigene Mengen kannst du in den Artikelnamen schreiben, etwa „2 Liter Milch“. Welche Aktionen verfügbar sind, richtet sich nach der jeweiligen To-do-Entität. Beim Verschieben wird erst die neue UID in der Zielliste bestätigt. Bei einem Fehler kann ein Eintrag in beiden Listen stehen; die App weist dann darauf hin.

Wenn zwei Listen gleich heißen, prüfe unter **Einstellungen → Geräte & Dienste → Alexa Devices → Entitäten** die `todo.*`-ID und wähle diese im Familien-Dashboard aus. Eine Zuordnung zu einem Echo ist nicht nötig. Falls ein per Sprache hinzugefügter Artikel fehlt, prüfe zuerst, ob er in Home Assistant in genau dieser Liste erscheint.

Beim Abhaken oder Wiederöffnen wechselt der Artikel sofort in den entsprechenden Abschnitt. **Wird synchronisiert …** erscheint, bis Home Assistant geantwortet hat. Bei einem Fehler zeigt die App eine Meldung und kehrt zum zuletzt von Home Assistant erhaltenen Stand zurück.

Die bisherigen lokalen Listen und Artikel bleiben erhalten. Sie werden nicht automatisch zu Alexa kopiert. Wenn du alle Verknüpfungen entfernst, erscheinen sie wieder.

Auch bei Alexa-Artikeln kannst du im Dashboard Anzahl, Gewicht, Volumen, Typ, Marke und weitere Eigenschaften eintragen. Öffne dazu den Artikel über das Stiftsymbol oder ergänze die Angaben beim Hinzufügen. Das Add-on speichert sie zur Artikel-UID und zeigt sie auf beiden Dashboard-Ansichten. Sie werden beim Verschieben mitgenommen und bleiben als Vorschlag für denselben Artikelnamen erhalten, wenn der Eintrag gelöscht wird. Alexa und Home Assistant erhalten nur die Felder, die ihre To-do-Entität unterstützt; die zusätzlichen Eigenschaften bleiben im Familien-Dashboard.

Die automatische Aufbewahrungsdauer gilt für lokale Listen. Alexa-Entitäten liefern keinen Abschlusszeitpunkt. Erledigte Alexa-Artikel lassen sich bei unterstützten Listen über **Erledigte löschen** entfernen.

Das Add-on liest To-do-Entitäten über die bestehende Supervisor-Anbindung. Es abonniert Listen über `todo/item/subscribe` und liest mit `todo/item/list` bzw. `todo.get_items`. Bei einer unterbrochenen WebSocket-Verbindung nutzt es regelmäßige REST-Abfragen und stellt die Abonnements wieder her. Beide Oberflächen empfangen den Stand über authentifizierte Abfragen am Add-on. Aktionen verwenden die offiziellen `todo.*`-Dienste und Artikel-UIDs. Amazon-Anmeldedaten und Home-Assistant-Token werden nicht ans Dashboard-Frontend weitergegeben.

### Zugriff über Cloudflare Tunnel

Wenn dein Tunnel **Home Assistant** bereitstellt, funktioniert der Zugriff über dessen Ingress und die bestehende Anmeldung. Das Add-on benötigt keine separate öffentliche WebSocket-Verbindung.

Wenn der Tunnel **direkt auf den Dashboard-Port 8098** zeigt, trage unter **Konfiguration → Optionen → Externe HTTPS-Adresse für den Direktzugriff** die öffentliche Adresse ohne Pfad ein. In YAML zum Beispiel:

```yaml
direct_access_https_origin: "https://familie.example.org"
```

Speichere die Optionen und starte das Add-on neu. Lass **HTTP Host Header** in den Origin-Einstellungen des Tunnels leer oder setze ihn auf die öffentliche Domain. Der interne HTTP-Zugriff über Port 8098 und der externe HTTPS-Zugriff bleiben beide verfügbar. Der Browser speichert pro Host eine eigene Sitzung für 90 Tage. Die HTTPS-Sitzung erhält ein Secure-Cookie. Wenn Cloudflare Access im Einsatz ist, bleibt dessen Anmeldung zusätzlich bestehen.

Wenn der Tunnel den `Host` absichtlich durch einen anderen Wert ersetzt, konfiguriere zusätzlich **Vertrauenswürdige Proxy-IP** (`direct_access_trusted_proxy_ip`) und **Interner Host des Proxys** (`direct_access_proxy_host`). Die IP muss zur **unmittelbaren Verbindung am Add-on** gehören. Verwende eine feste einzelne Proxy-IP, die nicht von anderen Clients geteilt wird. Trage den vom Proxy gesetzten `Host` genau wie übertragen ein, gegebenenfalls mit Port. Nur für diese Kombination wertet das Add-on `X-Forwarded-Proto: https` aus. Ein vorhandener `X-Forwarded-Host` muss zur konfigurierten öffentlichen Adresse passen. Der Proxy muss Forwarding-Header selbst setzen oder entfernen und darf keine ungeprüften Client-Werte weiterreichen.

### Lokale Prüfung und Abnahme

`npm run test:ha-shopping` prüft mit simuliertem Home Assistant die Entitätssuche, Listenoptionen, To-do-Aktionen, Live-Änderungen, Polling, Wiederverbindung, gleichzeitige Änderungen und HTTPS-Anmeldung hinter einem Proxy. Ein Browserlauf mit zwei getrennten Sitzungen deckt das Bearbeiten zwischen der Desktop- und iPhone-Ansicht ab.

In der eigenen Installation bleibt zu prüfen: Einen Artikel per Alexa hinzufügen und seine Anzeige ohne Neuladen beobachten. Danach denselben Artikel am Dashboard abhaken oder löschen und den Status in der Alexa-App vergleichen. Mit einer zweiten Liste wiederholen und den Zugriff über den eigenen Cloudflare-Tunnel prüfen. Die automatisierten Prüfungen verwenden keine Amazon-Anmeldung und keine produktiven Entitäten.

## Displaysperre

Unter **Einstellungen → Allgemein → Displaysperre** die Bildschirm-Entität der Fully-Kiosk-Integration auswählen, eine eigene vierstellige Display-PIN vergeben und **Displaysperre speichern** drücken. Die Display-PIN ist unabhängig von der Einstellungs-PIN.

Das Ein/Aus-Symbol **Deaktivieren** oben rechts neben den Darstellungstasten sperrt die Ansichten des Wanddashboards und schaltet das ausgewählte Display aus. Die iPhone-Ansicht mit Einkauf und Hinweisen bleibt erreichbar und verwendet weiter ihre Geräteanmeldung. Nach dem Aufwecken des Wanddisplays öffnet eine Berührung das PIN-Ziffernfeld. Das Gerät muss das Aufwecken durch Berührung unterstützen.

Die App stellt die Statusentität `binary_sensor.familien_dashboard_gesperrt` bereit: `on` bedeutet gesperrt, `off` bedeutet aktiv. Die Bewegungsautomation darf den Bildschirm nur bei `off` schalten. Dafür vor den Bildschirmaktionen diese Bedingung ergänzen und nach Wartezeiten erneut prüfen:

```yaml
condition: state
entity_id: binary_sensor.familien_dashboard_gesperrt
state: "off"
```

Sperrstatus und PIN bleiben bei App-Neustarts erhalten. Nach einem Home-Assistant-Neustart stellt die laufende App die Statusentität automatisch wieder her. Bei unbekanntem oder nicht verfügbarem Status ist die Bedingung nicht erfüllt.

Beim Einschalten des Bildschirms wechselt das Dashboard zur Kalenderansicht. Dafür in Fully Kiosk unter **Advanced Web Settings → Enable JavaScript Interface** die JavaScript-Schnittstelle (Fully PLUS) aktivieren. Die Schnittstelle nur für vertrauenswürdige Webseiten verwenden. Bei aktivierter Displaysperre erscheint der Kalender nach der PIN-Eingabe.

Falls Fully Kiosk beim Aufwachen vor der Webseite noch kurz eine helle Fläche zeigt, unter **Advanced Web Settings → Default Webview Background Color** die Farbe `#10151E` einstellen.

## Alexa und Radio Fritz am Wanddashboard

Unter **Einstellungen → Allgemein → Alexa und Radio** die Integration **Alexa Devices** und die Medienplayer-Entität (`media_player.…`) des gewünschten Echo wählen. Die Alexa-Geräte-ID wird nach Möglichkeit automatisch ergänzt. Falls das Feld leer bleibt, in Home Assistant unter **Entwicklerwerkzeuge → Aktionen → Alexa Devices: Textbefehl senden** den Echo auswählen und die `device_id` aus der YAML-Ansicht kopieren. Mit **Media Player speichern** übernehmen. Nach einem Wechsel von der vorherigen Radio-Anbindung die Medienplayer-Entität des Echo und die Geräte-ID prüfen.

Das Widget unten in der Navigation zeigt den Wiedergabestatus des Echo sowie Titel, Interpret, Album und Cover, sofern Home Assistant diese liefert. Es fragt Home Assistant regelmäßig ab und zeigt auch per Alexa-Sprachbefehl gestartete Wiedergabe an, sobald die Integration sie gemeldet hat. Cover werden über den Home-Assistant-Bildendpunkt geladen. Bei fehlendem Cover erscheint das Fritz-Logo, wenn die Metadaten den Sender erkennen lassen, oder ein Lautsprechersymbol. Das [Fritz-Senderlogo](https://www.fritz.de/) stammt vom rbb.

**Radio Fritz** setzt zuerst die Lautstärke des Echo über die Home-Assistant-Aktion `media_player.volume_set` auf 25 % und fordert danach „Spiele Radio Fritz vom RBB von ARD Sounds“ über die gewählte Integration an. Unter **Lautstärke des Echo** lässt sich bei Bedarf eine separate Entität mit Lautstärkeregelung auswählen. Kann Home Assistant die Lautstärke nicht setzen, startet das Dashboard den Sender nicht und zeigt den Fehler an. Die Einstellung für die Anzeige des Reglers hat darauf keinen Einfluss. **Aus** stoppt die Wiedergabe über `media_player.media_stop` oder den Sprachbefehl „Stopp“; der Echo bleibt eingeschaltet.

Wenn **Alexa Media Player (HACS)** bereits in Home Assistant eingerichtet ist, lässt sich diese Integration stattdessen auswählen. Dabei gehen die Sprachbefehle als `media_player.play_media` mit dem Typ `custom` an die gewählte Entität. Beide Integrationen verwenden den Alexa-Sprachbefehl ohne direkte Stream-Adresse.

## Kamera-Livebilder

Unter **Einstellungen → Kamera** bis zu zwei direkte HTTP(S)-Stream-Adressen eintragen und **Kameras speichern** wählen. Der Eintrag **Kamera** in der Navigation zeigt beide Livebilder gleich groß nebeneinander. Ist nur ein Stream eingerichtet, nutzt er die gesamte Breite. Auf schmalen Anzeigen stehen die Bilder untereinander.

Unterstützt werden MJPEG, HLS (`.m3u8`) und browserfähige Videoquellen wie MP4 oder WebM. Bei einer Adresse ohne erkennbare Dateiendung das Stream-Format von Hand auswählen. Ein RTSP-Stream muss zuerst über einen geeigneten Dienst als HTTP(S)-Stream bereitgestellt werden.

Das Anzeigegerät lädt den Stream direkt von der Quelle. Die Adresse muss vom Gerät erreichbar sein. Eine HTTPS-Dashboard-Seite benötigt HTTPS-Streams. Wenn der Browser HLS über den integrierten Player des Dashboards abspielt, muss die Stream-Quelle den Zugriff vom Dashboard erlauben (CORS).

## Android-Apps öffnen

Unter **Apps** öffnet die Cookidoo-Kachel die installierte Thermomix-Cookidoo-App. In Fully Kiosk unter **Advanced Web Settings → Open Other URL Schemes** App-Links zulassen. Wenn die JavaScript-Schnittstelle bereits aktiviert ist, wird alternativ die dokumentierte Fully-Funktion zum App-Start verwendet. Bei Bedarf `com.vorwerk.cookidoo` in der App-Freigabeliste erlauben; bei Android Lock Task Mode auch dessen Freigaben beachten.

Die Cookidoo-Kachel verwendet die Startaktivität der Android-App. Falls deine App-Version eine andere Startaktivität hat, öffne in Fully unter **Universal Launcher → Select Items to Show** den Cookidoo-Eintrag. Den dort angezeigten **Component Name** kannst du im Dashboard unter **Apps → Cookidoo & Rückweg einrichten** eintragen. Die Einstellung gilt für diesen Browser und diese Dashboard-Adresse. Ein leeres Feld verwendet den Standard.

Für den Rückweg Fully Kiosk als Android-Standard-Startapp festlegen und die Android-Home-Taste bzw. Home-Geste erreichbar lassen. **Home** führt aus Cookidoo zurück zu Fully; **Android-Zurück** führt nach dem Verlassen von Cookidoo ebenfalls zurück. Das Dashboard bleibt geöffnet und wechselt nach der Rückkehr zum Kalender. Eine aktive Displaysperre erfordert weiterhin die Display-PIN.

Ein Web-Button kann nicht über einer fremden Android-App liegen. Ein dauerhaft sichtbarer Rückkehrbutton benötigt eine gesonderte Android-Overlay-Lösung. Am Rechner ist Cookidoo über **Im Browser öffnen** erreichbar.

Herstellerhinweise: [Externe Apps in Fully Kiosk](https://www.fully-kiosk.com/docs/en/faq/otherapps), [JavaScript-Schnittstelle](https://www.fully-kiosk.com/docs/en/api/javascript).

## Fotos aus einer Home-Assistant-Automation anzeigen

Diese Funktion benötigt die aktualisierte Add-on-Version einschließlich der lesenden Medienfreigabe (`media:ro`). Unter **Einstellungen → Notizen → Fotos und Livestreams aus Home Assistant** einen Zugangsschlüssel erzeugen. Die dort angezeigte **Authorization** einschließlich `Bearer ` in Home Assistant als Secret speichern. Dieser Schlüssel erlaubt ausschließlich das Senden von Foto- und Live-Hinweisen und wird nur einmal angezeigt. Ein neuer Schlüssel ersetzt den bisherigen. Der Standard für die Standzeit ist dort ebenfalls einstellbar.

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

## Einen Kamera-Livestream per Automation als Popup anzeigen

Unter **Einstellungen → Kamera** die Stream-Adresse der gewünschten Kamera in Platz **1** oder **2** hinterlegen. Die Kamera sollte auf der Kameraseite des Wanddisplays bereits ein Livebild anzeigen. Die Automation wählt den Platz über `camera_slot` aus und verwendet denselben Benachrichtigungsschlüssel wie die Foto-Aktion.

In `configuration.yaml` den vorhandenen Abschnitt `rest_command` um diesen Befehl erweitern und die REST-Befehle neu laden:

```yaml
rest_command:
  familien_dashboard_tuerkamera:
    url: "http://homeassistant.local:8098/local/familie/api/notify"
    method: POST
    headers:
      Authorization: !secret familien_dashboard_notify_authorization
    content_type: "application/json"
    payload: >-
      {{ {"camera_slot": camera_slot | int, "duration": duration | default(30) | int} | to_json }}
```

In der Klingelautomation genügt eine Aktion. `camera_slot` entsprechend der Kamera-Einstellung anpassen:

```yaml
- action: rest_command.familien_dashboard_tuerkamera
  data:
    camera_slot: 1
    duration: 30
```

Das Popup zeigt nur den gewählten Stream stumm über der aktuellen Seite. Es schließt nach der angegebenen Dauer in Sekunden oder über das Schließen-Symbol. Das Wanddashboard muss im Vordergrund geöffnet sein. Weitere gleichzeitig geöffnete Wanddashboards empfangen denselben Hinweis. Die Geräteanmeldung und Displaysperre gelten unverändert.

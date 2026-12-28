# Änderungen

## 1.4.6

- Kompakter Einkauf am iPhone mit fester Navigation und Abhaken über den Kreis. Die Versionsnummer steht unten in den Einstellungen.
- Die iPhone-Ansicht bleibt bei gesperrtem Wanddisplay erreichbar.
- Die iPhone-App fragt Hinweise und Einkaufslisten nur in der jeweiligen Ansicht regelmäßig ab.

## 1.4.5

- Radio Fritz stellt vor dem Start über Home Assistant die Lautstärke des Echo auf 25 %.

## 1.4.4

- Alexa-Mediaplayer, Deaktivieren in der Kopfleiste und korrigierte 10-Tage-Wettervorhersage.

## 1.4.3

- iPhone-Ansicht, Einkaufslisten, Kamera-Popup und Radio Fritz.

## 1.4.2

- Kamera-Livestream als Popup.

## 1.4.1

- Der Direktzugriff unterstützt internes HTTP und externes HTTPS über einen Tunnel. Bei überschriebenem Host wertet das Add-on Weiterleitungsheader nur vom konfigurierten Proxy aus. Die Geräteanmeldung wird auf beiden Hosts gespeichert.
- Die Anmeldung zeigt bei einem Origin-Fehler einen Hinweis zur Tunnel-Konfiguration. Die Anleitung zur Auswahl von Alexa-Einkaufslisten erklärt, wie sich ähnlich benannte Listen unterscheiden lassen.

## 1.4.0

- Eigene iPhone-Ansicht für Hinweise und Einkaufslisten. Bestätigte Hinweise zeigen Datum und Uhrzeit der Bestätigung am Wanddisplay.
- Einkaufslisten aus Home Assistant und Alexa lassen sich auswählen, benennen, einfärben, sortieren, ein- und ausblenden und als Standard setzen. Änderungen werden automatisch zwischen Dashboard und Home Assistant abgeglichen.
- Mengen, Gewichte, Volumen, Typen, Marken und weitere Angaben lassen sich direkt beim Hinzufügen eines Artikels eintragen. Die App merkt sich die Angaben als Vorschlag. Für lokale Listen lässt sich einstellen, wann erledigte Artikel automatisch gelöscht werden.
- Neue Kameraansicht mit bis zu zwei gleich großen Livestreams und konfigurierbaren Adressen.
- Das Wanddashboard zeigt die Versionsnummer unten links und wechselt nach dem Einschalten des Bildschirms zur Kalenderansicht.
- Für den Zugriff über einen HTTPS-Tunnel direkt auf Port 8098 kann die externe Adresse in der Add-on-Konfiguration hinterlegt werden.

## 1.3.3

- Ganztagestermine werden mit einer Höhe von 18 Pixeln dargestellt.

## 1.3.2

- Mehrtägige Ganztagestermine aus iCloud und Kalender-Abos erscheinen in der rollierenden Ansicht, der Wochenansicht und im Monat als durchgehende Balken. In der Monatsansicht läuft der Balken bei einem Wochenwechsel in der nächsten Zeile weiter.
- Ganztagestermine sind 15 Pixel hoch. Überlappende Balken stehen in getrennten Zeilen.

## 1.3.1

- Für jedes Kalender-Abo lässt sich eine eigene Farbe für Termine und Legende einstellen. Die Abo-Einträge stehen in derselben Kalenderlegende wie die übrigen Kalender.
- Der WebUntis-Zugang lässt sich unter **Einstellungen → Stundenpläne → WebUntis-Zugang** neu anmelden oder trennen. Die Zugangsverwaltung erfordert die Einstellungs-PIN.
- Bei einer fehlgeschlagenen WebUntis-Anmeldung zeigt das Dashboard den zuletzt bekannten Fehler und gegebenenfalls die Uhrzeit des nächsten automatischen Versuchs an.

## 1.3.0

- Unter **Einstellungen → Kalender → Kalender-Abos** lassen sich die Berliner Schulferien und weitere öffentliche ICS-Kalender abonnieren. Abos werden regelmäßig aktualisiert und können einzeln ein- und ausgeblendet werden.
- Die Cookidoo-Kachel startet die konkrete Android-App-Aktivität. Für andere App-Versionen lässt sich der Component Name aus Fully Kiosk eintragen.
- Beim Öffnen des Dashboards über Home Assistant bleiben dessen Kopfzeile und Seitenleiste sichtbar.
- Stundenplanabrufe zeigen Verbindungsfehler mit dem HTTP-Status an. Bei vorübergehenden Fehlern bleibt der zuletzt geladene WebUntis-Plan sichtbar und der Abruf wird wiederholt.

## 1.2.1

- Der Kalender stoppt im dynamischen Scrollmodus, sobald das Tagesende sichtbar ist. Danach bewegt sich nur die rote Uhrzeitlinie weiter.
- Das Zugangskennwort für Port 8098 hat eine deutsche Beschriftung in der App-Konfiguration. Die Meldung beim Direktaufruf erklärt, wo das Kennwort hinterlegt wird.

## 1.2.0

- Direkter Browserzugriff über Port 8098 mit eigenem Zugangskennwort und dauerhaft gespeicherter Geräteanmeldung; Home-Assistant-Ingress bleibt verfügbar.
- Dauerhaft geladener Dashboard-Rahmen für flüssigere Seitenwechsel sowie verbesserter dunkler Start und Wiederaufnahme aus dem Ruhemodus.
- Dynamische Kalenderhöhe mit einstellbarer maximaler Stundenhöhe bis 72 Pixeln und ungefähr einer Stunde Vorlauf vor der aktuellen Zeit.
- Neue Apps-Seite zum Öffnen der installierten Cookidoo-App auf Android und Rückkehr zum Kalender unter Beachtung der Displaysperre.
- Foto-Hinweise aus Home-Assistant-Automationen mit geschütztem Sendeendpunkt, Vollbildanzeige, Countdown und einstellbarer Standzeit; lesender Zugriff auf die Medienfreigabe.
- Korrigierte Auswertung von Wiederholungsregeln für den letzten Monatstag, die zuvor mehrere zusätzliche Termine anzeigen konnten; Serienausnahmen bleiben erhalten.

## 1.1.0

- Displaysperre über „Deaktivieren“ mit eigener PIN und zentral gespeichertem Sperrstatus; Freigabe über ein Ziffernfeld auf schwarzem Hintergrund ohne Bildschirmtastatur.
- Bildschirm-Entität und Display-PIN in den geschützten Einstellungen; Ausschalten über Home Assistant und automatische Wiederherstellung der Statusentität nach Neustarts.
- Neue Statusentität `binary_sensor.familien_dashboard_gesperrt` für Bewegungsautomationen; das Add-on benötigt dafür Zugriff auf die Home-Assistant-API.
- Dunkler Hintergrund bereits vor dem Laden der Oberfläche und beim Seitenwechsel; verbesserte Wiederaufnahme aus dem Ruhemodus.
- Blinkender Hinweisrahmen mit unverändertem Kartenhintergrund zur Vermeidung heller Bildartefakte.

## 1.0.0

- Müllabfuhr mit täglichem Anbieterabruf, farbigen Tonnen im Kalenderkopf und automatisch gepflegten iCloud-Erinnerungen; Vorlauf, Uhrzeit, Dauer und Titel sind einstellbar.
- Ausschließlich zentrale Speicherung von Notizen, Aufgaben, Einkaufslisten und Haushaltseinträgen; keine erneute Übernahme alter Browserbestände und keine neuen Beispielnotizen oder Beispielaufgaben.
- Haushaltseinträge im Dashboard nur für heute; Korrekturen anderer Tage über einen eigenen geschützten Einstellungsbereich.
- Erweiterter Stundenplaneditor mit frei definierbaren Unterrichts- und Pausenzeilen, Fachauswahl, Fachfarben und Markierung des aktuellen Wochentags.
- Morgendliche Prüfung auf Stundenplanänderungen mit genauen Änderungsangaben und konfigurierbarer Darstellung und Anzeigezeit.
- Nachtmodus ohne helles Aufblitzen beim Start oder Seitenwechsel; zusätzlich einstellbare Grautöne und dezentere Wochenendmarkierungen.
- Korrigiertes Regenradar und eine Mindestskala von zwei Millimetern in den Regendiagrammen.
- Frühere und spätere ÖPNV-Verbindungen, einstellbarer Ankunftspuffer und verbesserte Ankunftsplanung für Auto- und Bahnverbindungen.
- Verbesserte Home-Assistant-Kioskansicht und PIN-Eingabe ohne Android-Bildschirmtastatur.

## 0.3.7

- Einstellungen zentral in der App speichern und zwischen Bildschirmen synchronisieren, einschließlich Kalenderlayout, Wetterort, Abfahrtsort und Stundenplänen.
- Notizen, Hinweise, Aufgaben und Haushaltseinträge dauerhaft im App-Datenbereich speichern; vorhandene Browserdaten einmalig übernehmen.
- Gleichzeitige Änderungen auf mehreren Bildschirmen vor Überschreiben schützen und Verbindungsfehler beim Speichern anzeigen.
- Eigenständige Notizenübersicht, korrigiertes Speichern von Notizen und entfernte Hinweisvorschau.
- Aufgabenwidget auf der Startseite ausblenden, wenn keine offenen Aufgaben vorhanden sind.
- Rollierende Kalenderansicht als Standard mit Pfeilen zum wochenweisen Verschieben.
- Wetterpopup mit stündlichem Tagesverlauf; Regenmengen in Millimetern im Tages- und Zehntagesverlauf.
- Regenkachel öffnet zusätzlich ein Regenradar für den Wetterort mit Messzeiten, Abspielen/Pause und automatischer Aktualisierung.

## 0.3.6

- Manuell aktivierter Nachtmodus bleibt bei Berührung, Seitenwechsel und Neuladen eingeschaltet.
- Stärke der Nachtfarben in den allgemeinen Einstellungen mit Schieberegler und direkter Vorschau einstellbar.
- Aufwecken nach automatischem Abdunkeln bei Inaktivität stellt den gewählten Tag-/Nachtmodus wieder her.

## 0.3.5

- Samstag und Sonntag in allen Kalenderansichten dezent grau hinterlegt, einschließlich Ganztagsterminen und Nachtmodus.
- Wettergrafik mit unverzerrten Beschriftungen und runden Datenpunkten bei unterschiedlichen Bildschirmbreiten.

## 0.3.4

- Echte Wetterdaten für den gespeicherten Wetterort über Open-Meteo, ohne API-Schlüssel.
- Aktuelle Temperatur, stündliche Regenvorhersage und zehn Tage Temperatur- und Regenprognose.
- Automatische Aktualisierung, sichtbarer Datenstand und gekennzeichnete veraltete Werte bei Verbindungsfehlern.

## 0.3.3

- Installation aus dem Store korrigiert: Die Bauvorlage wird nicht mehr als zweite App erkannt.
- Paketierung erzeugt die installierbare Konfiguration ausschließlich im vollständigen App-Paket.
- Automatische Prüfung auf doppelte App-Konfigurationen und fehlende Docker-Build-Dateien.

## 0.3.2

- Installation und Updates über das GitHub-Repository im Home-Assistant-App-/Add-on-Store.
- Vollständiger, reproduzierbar erzeugter App-Build im Repository.
- Anleitung für Android-Kiosk und den Wechsel von einer lokalen Installation.
- Alte Designentwürfe und Vorschauaufnahmen werden nicht mit veröffentlicht.

## 0.3.1

- Verschlüsselte Speicherung der iCloud-/WebUntis-Anmeldungen und der Kalenderzuordnung im dauerhaften App-Datenbereich.
- Automatische Anmeldung nach Neustarts und Erneuerung abgelaufener WebUntis-Sitzungen.
- Wiederverbindung bei Netzwerkausfällen mit wachsendem Abstand; Stopp bei ungültigen Zugangsdaten.
- Automatisches Neuladen der Oberfläche nach Serverneustarts und Frontend-Updates.

## 0.3.0

- Erstes lokales Home-Assistant-Add-on mit Ingress, Kalendern, Stundenplänen, Haushalt und Routen.

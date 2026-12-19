# Änderungen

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

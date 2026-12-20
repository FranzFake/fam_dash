# Installation

1. Dieses Repository im Home-Assistant-App-/Add-on-Store hinzufügen.
2. **Familien-Dashboard** installieren.
3. Benötigte Schlüssel unter **Konfiguration** hinterlegen.
4. **Beim Booten starten** aktivieren und die App starten.
5. **Weboberfläche öffnen** und Verbindungen in den Dashboard-Einstellungen einrichten.

Updates werden über den Home-Assistant-Store installiert. Die App dabei installiert lassen, damit ihr Datenbereich erhalten bleibt.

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

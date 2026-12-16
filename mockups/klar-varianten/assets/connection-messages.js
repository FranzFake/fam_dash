export function connectionHint(status) {
  return status?.persistenceAvailable
    ? 'Zugangsdaten werden verschlüsselt auf dem Home-Assistant-Server gespeichert. Nach einem Neustart wird automatisch verbunden. „Trennen“ löscht die gespeicherte Anmeldung.'
    : 'Die Anmeldung bleibt nur im Arbeitsspeicher dieses Verbindungsdienstes. Nach dessen Neustart erneut anmelden. Im Home-Assistant-Add-on wird die Anmeldung dauerhaft gespeichert.';
}
export function reconnectMessage(status) {
  return status?.saved && !status.connected ? status.loginRequired ? 'Gespeicherte Anmeldung prüfen · bitte erneut verbinden.' : 'Gespeicherte Anmeldung wird automatisch wieder verbunden …' : '';
}

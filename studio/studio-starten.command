#!/bin/bash
# Produktfoto-Studio Launcher (macOS)
# Doppelklick startet einen lokalen Server und öffnet den Browser.

cd "$(dirname "$0")"
PORT=8765

if ! command -v python3 >/dev/null 2>&1; then
  echo ""
  echo "  Python 3 ist nicht installiert."
  echo "  Im Terminal ausführen: xcode-select --install"
  echo "  Oder Python laden: https://www.python.org/downloads/"
  echo ""
  read -n 1 -s -r -p "Beliebige Taste zum Schließen drücken..."
  exit 1
fi

echo ""
echo "  Produktfoto-Studio läuft auf:"
echo "  http://localhost:$PORT/index.html"
echo ""
echo "  Dieses Fenster offen lassen, solange du das Studio nutzt."
echo "  Zum Beenden: Cmd+Q oder Ctrl+C drücken."
echo ""

( sleep 1 && open "http://localhost:$PORT/index.html" ) &

python3 -m http.server $PORT

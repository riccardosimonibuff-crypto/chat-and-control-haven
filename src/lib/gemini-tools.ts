export const geminiFunctionDeclarations = [
  { name: "get_calendar_events", description: "Scansiona tutti i calendari di tutti gli account Google collegati e restituisce gli impegni di oggi in un'unica cronologia ordinata, con l'account di provenienza." },
  { name: "get_recent_emails", description: "Controlla tutte le caselle Gmail collegate e restituisce solo le email recenti importanti o urgenti, indicando l'account di provenienza." },
  { name: "spotify_status", description: "Stato Spotify personale: brano, riproduzione e dispositivi disponibili." },
  { name: "spotify_playlists", description: "Elenca le playlist Spotify dell’utente con URI utilizzabili per la riproduzione." },
  { name: "spotify_search", description: "Cerca brani e playlist su Spotify. Usa gli URI restituiti, non inventarli.", parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] } },
  { name: "spotify_control", description: "Controlla Spotify solo su richiesta esplicita dell’utente: play, pause, next, previous, transfer, volume. Richiede Premium e dispositivo attivo. Per avviare un brano o playlist usa un URI ottenuto da ricerca o playlist. Non ripetere automaticamente un comando se l’esito è incerto.", parameters: { type: "OBJECT", properties: { action: { type: "STRING", enum: ["play", "pause", "next", "previous", "transfer", "volume"] }, uri: { type: "STRING" }, device_id: { type: "STRING" }, volume: { type: "INTEGER" } }, required: ["action"] } },
  { name: "get_weather", description: "Meteo reale attuale e previsioni dei prossimi giorni nella posizione dell'utente (Open-Meteo)." },
  { name: "get_news", description: "Ultime notizie dal feed RSS di ANSA." },
  { name: "list_notes", description: "Elenca le note del diario dell'utente (id, titolo, contenuto)." },
  { name: "save_note", description: "Crea una nuova nota nel diario, oppure modifica una nota esistente se viene passato note_id.", parameters: { type: "OBJECT", properties: { note_id: { type: "STRING", description: "ID della nota da modificare (opzionale)." }, title: { type: "STRING", description: "Titolo." }, content: { type: "STRING", description: "Contenuto completo." } }, required: ["content"] } },
  { name: "delete_note", description: "Elimina una nota del diario.", parameters: { type: "OBJECT", properties: { note_id: { type: "STRING", description: "ID della nota." } }, required: ["note_id"] } },
  { name: "create_calendar_event", description: "Crea un evento nel calendario Google principale. Date in ISO 8601 locale (es. 2026-11-09T15:00:00) o YYYY-MM-DD per tutto il giorno. Se manca la fine, usa un'ora dopo l'inizio.", parameters: { type: "OBJECT", properties: { account: { type: "STRING", description: "Email dell'account (opzionale, default il primo)." }, title: { type: "STRING", description: "Titolo." }, start: { type: "STRING", description: "Inizio." }, end: { type: "STRING", description: "Fine." }, description: { type: "STRING", description: "Descrizione." }, location: { type: "STRING", description: "Luogo." } }, required: ["title", "start", "end"] } },
  { name: "update_calendar_event", description: "Modifica un evento esistente; ottieni event_id da get_calendar_events.", parameters: { type: "OBJECT", properties: { event_id: { type: "STRING", description: "ID evento." }, title: { type: "STRING", description: "Nuovo titolo." }, start: { type: "STRING", description: "Nuovo inizio." }, end: { type: "STRING", description: "Nuova fine." }, description: { type: "STRING", description: "Descrizione." }, location: { type: "STRING", description: "Luogo." } }, required: ["event_id"] } },
  { name: "create_email_draft", description: "Salva una bozza email in Gmail (non la invia).", parameters: { type: "OBJECT", properties: { account: { type: "STRING", description: "Email account mittente (opzionale)." }, to: { type: "STRING", description: "Destinatario/i." }, subject: { type: "STRING", description: "Oggetto." }, body: { type: "STRING", description: "Testo." } }, required: ["to", "subject", "body"] } },
  {
    name: "update_system_configuration",
    description: "Salva in modo permanente una regola di comportamento o preferenza dell'utente (es. come chiamarlo, tono, lingua). Usala quando l'utente ordina di cambiare un comportamento 'da adesso'. Usa chiavi brevi in snake_case (es. 'appellativo_utente'). La chiave 'system_prompt' sostituisce l'intera personalità di base.",
    parameters: {
      type: "OBJECT",
      properties: {
        key: { type: "STRING", description: "Nome della configurazione in snake_case." },
        new_value: { type: "STRING", description: "Nuovo valore della configurazione." },
      },
      required: ["key", "new_value"],
    },
  },
] as const;

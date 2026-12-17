```json
{
  "title": "Short internal title",
  "kind": "news",
  "look": "paper | navy | mono (optional; default is look.style in your settings)",
  "hook": "The on-screen hook for the first 2 seconds: a concrete fact with a number or a known name",
  "script": "The full voice-over, as plain sentences. It starts with the hook said out loud. Numbers as digits.",
  "beats": [
    { "type": "number", "at": "18%", "value": 18, "suffix": "%", "label": "what the number means" },
    { "type": "note",   "at": "wholesale", "text": "a short handwritten-style note" },
    { "type": "stamp",  "at": "margin", "text": "ONE WORD" },
    { "type": "list",   "at": "three", "items": ["first", "second", "third"] },
    { "type": "quote",  "at": "said", "text": "a short line quoted from the source", "who": "who said it" }
  ],
  "facts": [
    { "claim": "what the reel says", "quote": "the exact sentence from the source page, copied word for word", "source": 0 }
  ],
  "sources": [
    { "publisher": "Who published it", "title": "The page's headline", "url": "https://...", "date": "YYYY-MM-DD" }
  ],
  "people": [
    { "name": "A public figure the reel names", "role": "their public role", "public": true }
  ],
  "caption": "The Instagram caption without hashtags (they are added from your settings).",
  "hashtags": ["#optional", "#override"]
}
```

- `at` is the spoken word a beat appears on (`"word#2"` for its second time). Beats show one at a time.
- `facts[].source` is the index in `sources`. A `"snapshot": "sources/name.txt"` on a source points at a saved copy
  of the page text; without one, `reelauto check` fetches the URL and saves a snapshot itself.
- `people` is `[]` when the reel names nobody.

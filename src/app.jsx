import React, { useState } from "react";
import "./index.css";

export default function App() {
  // ----------------------
  // Draft Settings
  // ----------------------
  const [singleton, setSingleton] = useState(true);
  const [noRepeats, setNoRepeats] = useState(true);
  const [deckSize, setDeckSize] = useState(40);
  const [commanderMode, setCommanderMode] = useState(true);
  const [curveFixMode, setCurveFixMode] = useState(false);
  const [respectRarity, setRespectRarity] = useState(false);
  const [draftSource, setDraftSource] = useState("scryfall");
  const [scryfallQuery, setScryfallQuery] = useState("");
  const [customList, setCustomList] = useState("");

  // ----------------------
  // Draft State
  // ----------------------
  const [deck, setDeck] = useState([]);
  const [pool, setPool] = useState([]);
  const [currentPick, setCurrentPick] = useState([]);
  const [commander, setCommander] = useState(null);
  const [draftStarted, setDraftStarted] = useState(false);
  const [loadingPool, setLoadingPool] = useState(false);
  const [fetchingNext, setFetchingNext] = useState(false);
  const [error, setError] = useState(null);
  const [loadedPool, setLoadedPool] = useState([]);
  const [poolReady, setPoolReady] = useState(false);

  // ----------------------
  // Helper: Count deck by CMC
  // ----------------------
  const getCmcTally = (deck) => {
    const counts = {};
    deck.forEach((c) => {
      let cmc = c.cmc;
      if (cmc >= 6) cmc = 6;
      counts[cmc] = (counts[cmc] || 0) + 1;
    });
    return counts;
  };

  // ----------------------
  // Helper: pick 3 random cards
  // ----------------------
  const randomPick = (cardPool, ignoreRarity = false) => {
    if (!cardPool || cardPool.length === 0) return [];

    let filteredPool = [...cardPool];

    if (curveFixMode) {
      const cmcCounts = {};
      deck.forEach((c) => {
        let cmc = c.cmc;
        if (cmc >= 6) cmc = 6;
        cmcCounts[cmc] = (cmcCounts[cmc] || 0) + 1;
      });

      const thresholds = {
        1: deckSize / 11,
        2: deckSize / 3,
        3: deckSize / 4,
        4: deckSize / 6,
        5: deckSize / 8,
        6: deckSize / 20,
      };

      filteredPool = filteredPool.filter((c) => {
        let cmc = c.cmc;
        if (cmc >= 6) cmc = 6;
        return (cmcCounts[cmc] || 0) < thresholds[cmc];
      });

      if (filteredPool.length === 0) return [];
    }

    if (respectRarity && !ignoreRarity) {
      const weightedRandom = () => {
        const r = Math.random();
        if (r < 0.73) return "common";
        if (r < 0.93) return "uncommon";
        if (r < 0.99) return "rare";
        return "mythic";
      };

      const chosen = [];
      let poolCopy = [...filteredPool];

      for (let i = 0; i < 3; i++) {
        if (poolCopy.length === 0) break;

        const rarity = weightedRandom();
        let candidates = poolCopy.filter((c) => c.rarity === rarity);

        if (candidates.length === 0) {
          candidates = poolCopy;
        }

        const card = candidates[Math.floor(Math.random() * candidates.length)];
        chosen.push(card);
        poolCopy = poolCopy.filter((c) => c.id !== card.id);
      }

      return chosen;
    }

    const shuffled = [...filteredPool].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, Math.min(3, shuffled.length));
  };

  // ----------------------
  // Fetch all pages from Scryfall
  // ----------------------
  const fetchAllCards = async (query) => {
    setLoadingPool(true);
    let allCards = [];
    let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
      query
    )}&unique=cards`;
    try {
      while (url) {
        const res = await fetch(url);
        const data = await res.json();
        if (!data.data) break;
        allCards = allCards.concat(data.data);
        url = data.has_more ? data.next_page : null;
      }
    } catch (err) {
      console.error("Error fetching cards:", err);
    }
    setLoadingPool(false);
    return allCards;
  };

  const canBeCommander = (c) => {
    const type = c.type_line || "";
    const oracle = (c.oracle_text || "").toLowerCase();

    const isLegendary = type.includes("Legendary");
    const isCreatureOrPW = /Creature|Planeswalker/.test(type);
    const explicitlyAllowed = oracle.includes("can be your commander");

    return (isLegendary && isCreatureOrPW) || explicitlyAllowed;
  };

  // ----------------------
  // Load pool (separate from starting draft)
  // ----------------------
  const loadPool = async () => {
    setError(null);
    setPoolReady(false);
    setLoadingPool(true);

    let initialPool = [];

    if (draftSource === "scryfall") {
      if (!scryfallQuery) {
        alert("Please enter a Scryfall query.");
        setLoadingPool(false);
        return;
      }
      initialPool = await fetchAllCards(scryfallQuery);
    } else if (draftSource === "custom") {
      const lines = customList
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const validCards = [];
      const invalidCards = [];

      for (const name of lines) {
        try {
          const res = await fetch(
            `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`
          );
          if (res.ok) {
            const card = await res.json();
            validCards.push(card);
          } else {
            invalidCards.push(name);
          }
        } catch (err) {
          invalidCards.push(name);
        }
      }

      initialPool = validCards;
      if (invalidCards.length > 0) {
        setError({ type: "missingCards", names: invalidCards });
      }
    }

    // 🔍 Commander mode check
    if (commanderMode) {
      const commandersOnly = initialPool.filter(canBeCommander);
      if (commandersOnly.length === 0) {
        setError({ type: "noCommanders" });
      }
    }

    setLoadedPool(initialPool);
    setPoolReady(true);
    setLoadingPool(false);
  };

  // ----------------------
  // Start draft (consume loadedPool)
  // ----------------------
  const startDraft = () => {
    setDeck([]);
    setCommander(null);
    setPool(loadedPool);

    if (commanderMode) {
      const commandersOnly = loadedPool.filter(canBeCommander);
      const firstPackPool = commandersOnly.length ? commandersOnly : loadedPool;
      setCurrentPick(randomPick(firstPackPool, true));
    } else {
      setCurrentPick(randomPick(loadedPool, false));
    }

    setDraftStarted(true);
  };

  // ----------------------
  // Pick card
  // ----------------------
  const pickCard = async (card) => {
    if (fetchingNext) return;
    if (deck.length >= deckSize) return;

    setFetchingNext(true);

    if (commanderMode && !commander) {
      setCommander(card);
      setDeck([card]);

      const commanderSet = new Set(card.color_identity || []);
      const isWithinCommanderIdentity = (c) =>
        (c.color_identity || []).every((col) => commanderSet.has(col));

      const newPool = pool.filter(isWithinCommanderIdentity);
      setPool(newPool);
      setCurrentPick(randomPick(newPool, false));

      setFetchingNext(false);
      return;
    }

    setDeck((prev) => [...prev, card]);

    let newPool = pool;
    if (singleton) {
      newPool = newPool.filter((c) => c.id !== card.id);
    }
    if (noRepeats) {
      newPool = newPool.filter((c) => !currentPick.includes(c));
    }

    setPool(newPool);
    setCurrentPick(randomPick(newPool));
    setFetchingNext(false);
  };

  const resetDraft = () => {
    setDraftStarted(false);
    setPool([]);
    setDeck([]);
    setCurrentPick([]);
    setCommander(null);
    setLoadedPool([]);
    setPoolReady(false);
    setError(null);
  };

  // ----------------------
  // START SCREEN
  // ----------------------
  if (!draftStarted) {
    return (
      <div className="app-container">
        <h1>Draft Simulator</h1>
        <p style={{ color: "red" }}>
          ⚠️ Fetching the full card pool can take several seconds for large queries.
        </p>

        <div className="controls" style={{ flexDirection: "column", gap: "10px" }}>
          <label>
            Draft Mode:
            <select
              value={draftSource}
              onChange={(e) => setDraftSource(e.target.value)}
            >
              <option value="scryfall">Scryfall Syntax</option>
              <option value="custom">Custom List</option>
            </select>
          </label>

          {draftSource === "scryfall" && (
            <label>
              Scryfall Query:
              <input
                type="text"
                value={scryfallQuery}
                onChange={(e) => setScryfallQuery(e.target.value)}
                style={{ marginLeft: "10px", width: "300px" }}
              />
            </label>
          )}

          {draftSource === "custom" && (
            <label>
              Custom List (one card per line):
              <textarea
                value={customList}
                onChange={(e) => setCustomList(e.target.value)}
                rows={5}
                style={{ width: "300px" }}
              />
            </label>
          )}

          <label>
            Singleton:
            <input
              type="checkbox"
              checked={singleton}
              onChange={() => setSingleton(!singleton)}
            />
          </label>

          <label>
            No Repeats:
            <input
              type="checkbox"
              checked={noRepeats}
              onChange={() => setNoRepeats(!noRepeats)}
            />
          </label>

          <label>
            Commander Mode:
            <input
              type="checkbox"
              checked={commanderMode}
              onChange={() => setCommanderMode(!commanderMode)}
            />
          </label>

          <label>
            Curve Fix Mode:
            <input
              type="checkbox"
              checked={curveFixMode}
              onChange={() => setCurveFixMode(!curveFixMode)}
            />
          </label>

          <label>
            Respect Rarity:
            <input
              type="checkbox"
              checked={respectRarity}
              onChange={() => setRespectRarity(!respectRarity)}
            />
          </label>

          <label>
            Deck Size:
            <input
              type="number"
              value={deckSize}
              min={1}
              onChange={(e) => setDeckSize(Number(e.target.value))}
              style={{ width: "60px", marginLeft: "10px" }}
            />
          </label>

          {!poolReady && !error && (
            <button onClick={loadPool} disabled={loadingPool}>
              {loadingPool ? "Loading pool..." : "Load Pool"}
            </button>
          )}

          {poolReady && !error && (
            <button onClick={startDraft}>Start Draft</button>
          )}

          {error?.type === "missingCards" && (
            <div className="p-4 bg-red-100 border border-red-400 rounded my-4">
              <p className="font-bold">Some cards couldn’t be found:</p>
              <ul className="list-disc list-inside">
                {error.names.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <div className="flex gap-2 mt-2">
                <button
                  className="px-4 py-2 bg-blue-500 text-white rounded"
                  onClick={startDraft}
                >
                  Proceed Anyway
                </button>
                <button
                  className="px-4 py-2 bg-gray-500 text-white rounded"
                  onClick={() => {
                    setLoadedPool([]);
                    setPool([]);
                    setPoolReady(false);
                    setError(null);
                    loadPool();
                  }}
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {error?.type === "noCommanders" && (
            <div className="p-4 bg-red-100 border border-red-400 rounded my-4">
              <p className="font-bold">No commanders found in pool.</p>
              <div className="flex gap-2 mt-2">
                <button
                  className="px-4 py-2 bg-blue-500 text-white rounded"
                  onClick={startDraft}
                >
                  Proceed Anyway
                </button>
                <button
                  className="px-4 py-2 bg-gray-500 text-white rounded"
                  onClick={() => {
                    setLoadedPool([]);
                    setPool([]);
                    setPoolReady(false);
                    setError(null);
                    loadPool();
                  }}
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {poolReady && (
            <p style={{ marginTop: "8px", color: error ? "darkred" : "green" }}>
              Loaded {loadedPool.length} cards
              {error?.type === "missingCards" ? ` (plus ${error.names.length} not found)` : ""}
            </p>
          )}
        </div>
      </div>
    );
  }

  // ----------------------
  // DRAFT SCREEN
  // ----------------------
  return (
    <div className="app-container">
      <h1>Draft Simulator</h1>
      <button onClick={resetDraft}>Back to Start Screen</button>

      <h2>
        Pick a Card ({deck.length}/{deckSize})
      </h2>

      {deck.length >= deckSize && <p>Draft finished!</p>}

      <div className="card-grid">
        {currentPick.map((card) => (
          <div
            key={card.id}
            className="card"
            onClick={() => pickCard(card)}
            style={{
              pointerEvents: fetchingNext ? "none" : "auto",
              opacity: fetchingNext ? 0.5 : 1,
            }}
          >
            <img
              src={card.image_uris?.normal || card.card_faces?.[0]?.image_uris?.normal}
              alt={card.name}
              style={{ width: "100%", borderRadius: "4px", marginBottom: "5px" }}
            />
            <div>{card.name}</div>
            <div style={{ fontSize: "0.8em" }}>{card.mana_cost}</div>
          </div>
        ))}
      </div>

      <h2>Deck</h2>
      <div className="deck-list">
        <ul>
          {deck.map((card) => (
            <li key={card.id}>{card.name}</li>
          ))}
        </ul>
      </div>
      <h2>CMC Tally</h2>
      <div className="cmc-tally">
        <ul>
          {Object.entries(getCmcTally(deck)).map(([cmc, count]) => (
            <li key={cmc}>
              {cmc === "6" ? "6+" : cmc}-drops: {count}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
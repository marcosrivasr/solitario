"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Suit = "hearts" | "diamonds" | "clubs" | "spades";
type Card = { id: string; suit: Suit; rank: number; faceUp: boolean };
type Source =
  | { type: "waste" }
  | { type: "tableau"; column: number; index: number }
  | { type: "foundation"; suit: Suit };

type GameState = {
  stock: Card[];
  waste: Card[];
  foundations: Record<Suit, Card[]>;
  tableau: Card[][];
  moves: number;
  drawCount: 1 | 3;
};

const suits: Suit[] = ["hearts", "diamonds", "clubs", "spades"];
const suitSymbol: Record<Suit, string> = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};
const suitLabel: Record<Suit, string> = {
  hearts: "corazones",
  diamonds: "diamantes",
  clubs: "tréboles",
  spades: "picas",
};
const rankLabel = (rank: number) =>
  rank === 1 ? "A" : rank === 11 ? "J" : rank === 12 ? "Q" : rank === 13 ? "K" : String(rank);
const isRed = (card: Card) => card.suit === "hearts" || card.suit === "diamonds";

function shuffle<T>(items: T[], seed: number) {
  const next = [...items];
  let state = seed >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function newGame(drawCount: 1 | 3 = 1, seed = 20260803): GameState {
  const deck = shuffle(
    suits.flatMap((suit) =>
      Array.from({ length: 13 }, (_, index) => ({
        id: `${suit}-${index + 1}`,
        suit,
        rank: index + 1,
        faceUp: false,
      })),
    ),
    seed,
  );
  const tableau: Card[][] = Array.from({ length: 7 }, () => []);
  let cursor = 0;
  for (let column = 0; column < 7; column++) {
    for (let row = 0; row <= column; row++) {
      tableau[column].push({ ...deck[cursor++], faceUp: row === column });
    }
  }
  return {
    stock: deck.slice(cursor),
    waste: [],
    foundations: { hearts: [], diamonds: [], clubs: [], spades: [] },
    tableau,
    moves: 0,
    drawCount,
  };
}

function canPlaceOnTableau(card: Card, target?: Card) {
  if (!target) return card.rank === 13;
  return target.faceUp && isRed(card) !== isRed(target) && card.rank === target.rank - 1;
}

function canPlaceOnFoundation(card: Card, pile: Card[]) {
  const top = pile[pile.length - 1];
  return !top ? card.rank === 1 : top.suit === card.suit && card.rank === top.rank + 1;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

function CardFace({ card, selected = false }: { card: Card; selected?: boolean }) {
  if (!card.faceUp) {
    return <div className="playing-card card-back" aria-hidden="true"><div className="back-pattern" /></div>;
  }
  return (
    <div className={`playing-card card-face ${isRed(card) ? "red" : "black"} ${selected ? "selected" : ""}`}>
      <span className="card-corner top"><b>{rankLabel(card.rank)}</b><span>{suitSymbol[card.suit]}</span></span>
      <span className="card-suit" aria-hidden="true">{suitSymbol[card.suit]}</span>
      <span className="card-corner bottom"><b>{rankLabel(card.rank)}</b><span>{suitSymbol[card.suit]}</span></span>
    </div>
  );
}

export default function Home() {
  const [game, setGame] = useState<GameState>(() => newGame());
  const [selected, setSelected] = useState<Source | null>(null);
  const [history, setHistory] = useState<GameState[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState("Ordena las cartas por palo, del as al rey.");
  const [showHelp, setShowHelp] = useState(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameRef = useRef(game);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const won = useMemo(
    () => suits.reduce((total, suit) => total + game.foundations[suit].length, 0) === 52,
    [game.foundations],
  );

  useEffect(() => {
    if (won) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [won]);

  const say = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice("Ordena las cartas por palo, del as al rey."), 3200);
  }, []);

  const commit = useCallback((updater: (current: GameState) => GameState) => {
    const current = gameRef.current;
    const next = updater(current);
    if (next === current) return;
    setHistory((items) => [...items.slice(-39), current]);
    gameRef.current = next;
    setGame(next);
    setSelected(null);
  }, []);

  const reset = useCallback((drawCount: 1 | 3 = game.drawCount) => {
    const freshGame = newGame(drawCount, Math.floor(Math.random() * 0xffffffff));
    gameRef.current = freshGame;
    setGame(freshGame);
    setHistory([]);
    setSelected(null);
    setSeconds(0);
    say("Nueva partida. ¡Buena suerte!");
  }, [game.drawCount, say]);

  const undo = () => {
    const previous = history[history.length - 1];
    if (!previous) return say("Todavía no hay movimientos que deshacer.");
    gameRef.current = previous;
    setGame(previous);
    setHistory((items) => items.slice(0, -1));
    setSelected(null);
    say("Movimiento deshecho.");
  };

  const drawFromStock = () => {
    commit((current) => {
      if (!current.stock.length) {
        if (!current.waste.length) return current;
        return {
          ...current,
          stock: [...current.waste].reverse().map((card) => ({ ...card, faceUp: false })),
          waste: [],
          moves: current.moves + 1,
        };
      }
      const stock = [...current.stock];
      const waste = [...current.waste];
      for (let i = 0; i < current.drawCount && stock.length; i++) {
        waste.push({ ...stock.pop()!, faceUp: true });
      }
      return { ...current, stock, waste, moves: current.moves + 1 };
    });
  };

  const cardsFromSource = useCallback((current: GameState, source: Source): Card[] => {
    if (source.type === "waste") return current.waste.length ? [current.waste[current.waste.length - 1]] : [];
    if (source.type === "foundation") {
      const pile = current.foundations[source.suit];
      return pile.length ? [pile[pile.length - 1]] : [];
    }
    return current.tableau[source.column].slice(source.index);
  }, []);

  const removeFromSource = (current: GameState, source: Source): GameState => {
    if (source.type === "waste") return { ...current, waste: current.waste.slice(0, -1) };
    if (source.type === "foundation") {
      return {
        ...current,
        foundations: { ...current.foundations, [source.suit]: current.foundations[source.suit].slice(0, -1) },
      };
    }
    const tableau = current.tableau.map((pile) => [...pile]);
    tableau[source.column] = tableau[source.column].slice(0, source.index);
    const newTop = tableau[source.column][tableau[source.column].length - 1];
    if (newTop && !newTop.faceUp) tableau[source.column][tableau[source.column].length - 1] = { ...newTop, faceUp: true };
    return { ...current, tableau };
  };

  const moveToTableau = useCallback((source: Source, column: number) => {
    commit((current) => {
      if (source.type === "tableau" && source.column === column) return current;
      const moving = cardsFromSource(current, source);
      if (!moving.length || !canPlaceOnTableau(moving[0], current.tableau[column].at(-1))) {
        say("Ese movimiento no está permitido.");
        return current;
      }
      const removed = removeFromSource(current, source);
      const tableau = removed.tableau.map((pile) => [...pile]);
      tableau[column] = [...tableau[column], ...moving];
      return { ...removed, tableau, moves: current.moves + 1 };
    });
  }, [cardsFromSource, commit, say]);

  const moveToFoundation = useCallback((source: Source, suit: Suit) => {
    commit((current) => {
      const moving = cardsFromSource(current, source);
      if (moving.length !== 1 || moving[0].suit !== suit || !canPlaceOnFoundation(moving[0], current.foundations[suit])) {
        say("La base debe crecer por palo, del as al rey.");
        return current;
      }
      const removed = removeFromSource(current, source);
      return {
        ...removed,
        foundations: { ...removed.foundations, [suit]: [...removed.foundations[suit], moving[0]] },
        moves: current.moves + 1,
      };
    });
  }, [cardsFromSource, commit, say]);

  const autoFoundation = useCallback((source: Source) => {
    const moving = cardsFromSource(game, source);
    if (moving.length === 1 && canPlaceOnFoundation(moving[0], game.foundations[moving[0].suit])) {
      moveToFoundation(source, moving[0].suit);
      return true;
    }
    say("Esa carta todavía no puede subir a la base.");
    return false;
  }, [cardsFromSource, game, moveToFoundation, say]);

  const selectOrMove = (source: Source) => {
    if (selected?.type === "tableau" && source.type === "tableau") {
      moveToTableau(selected, source.column);
      return;
    }
    setSelected(source);
  };

  const onDropTableau = (event: React.DragEvent, column: number) => {
    event.preventDefault();
    try { moveToTableau(JSON.parse(event.dataTransfer.getData("text/plain")) as Source, column); } catch { /* ignored */ }
  };

  const onDropFoundation = (event: React.DragEvent, suit: Suit) => {
    event.preventDefault();
    try { moveToFoundation(JSON.parse(event.dataTransfer.getData("text/plain")) as Source, suit); } catch { /* ignored */ }
  };

  const dragSource = (event: React.DragEvent, source: Source) => {
    event.dataTransfer.setData("text/plain", JSON.stringify(source));
    event.dataTransfer.effectAllowed = "move";
  };

  const hint = () => {
    const waste = game.waste.at(-1);
    if (waste && canPlaceOnFoundation(waste, game.foundations[waste.suit])) return say(`${rankLabel(waste.rank)} de ${suitLabel[waste.suit]} puede subir a la base.`);
    for (let column = 0; column < 7; column++) {
      const top = game.tableau[column].at(-1);
      if (top && top.faceUp && canPlaceOnFoundation(top, game.foundations[top.suit])) return say(`${rankLabel(top.rank)} de ${suitLabel[top.suit]} puede subir a la base.`);
    }
    if (waste) {
      for (let column = 0; column < 7; column++) if (canPlaceOnTableau(waste, game.tableau[column].at(-1))) return say(`Mueve ${rankLabel(waste.rank)} de ${suitLabel[waste.suit]} a la columna ${column + 1}.`);
    }
    for (let from = 0; from < 7; from++) {
      const firstUp = game.tableau[from].findIndex((card) => card.faceUp);
      if (firstUp < 0) continue;
      for (let to = 0; to < 7; to++) if (from !== to && canPlaceOnTableau(game.tableau[from][firstUp], game.tableau[to].at(-1))) return say(`Hay un movimiento disponible entre las columnas ${from + 1} y ${to + 1}.`);
    }
    say(game.stock.length || game.waste.length ? "Prueba a robar una carta del mazo." : "No encuentro movimientos disponibles.");
  };

  return (
    <main className="game-shell">
      <header className="topbar">
        <a className="brand" href="#game" aria-label="Solitaire, ir al juego"><span className="brand-mark">♠</span><span>Solitaire</span></a>
        <div className="header-actions">
          <button className="text-button" onClick={() => setShowHelp(true)}>Cómo jugar</button>
          <button className="primary-button" onClick={() => reset()}>Nueva partida</button>
        </div>
      </header>

      <section id="game" className="game-area" aria-label="Mesa de solitario Klondike">
        <div className="game-heading">
          <div><p className="eyebrow">PARTIDA ACTUAL</p><h1>Solitario clásico</h1></div>
          <div className="stats" aria-label="Estadísticas de la partida">
            <div><span>Tiempo</span><strong>{formatTime(seconds)}</strong></div>
            <div><span>Movimientos</span><strong>{game.moves}</strong></div>
          </div>
        </div>

        <div className="toolbar">
          <div className="tool-group">
            <button className="icon-button" onClick={undo} disabled={!history.length} aria-label="Deshacer movimiento"><span>↶</span> Deshacer</button>
            <button className="icon-button" onClick={hint}><span>◇</span> Pista</button>
          </div>
          <div className="draw-setting" aria-label="Cantidad de cartas por robo">
            <span>Robar</span>
            <button className={game.drawCount === 1 ? "active" : ""} onClick={() => reset(1)} aria-pressed={game.drawCount === 1}>1</button>
            <button className={game.drawCount === 3 ? "active" : ""} onClick={() => reset(3)} aria-pressed={game.drawCount === 3}>3</button>
          </div>
        </div>

        <p className="notice" aria-live="polite">{notice}</p>

        <div className="board">
          <div className="top-row">
            <div className="draw-piles">
              <button className={`card-slot stock ${game.stock.length ? "has-cards" : "recycle"}`} onClick={drawFromStock} aria-label={game.stock.length ? `Mazo, ${game.stock.length} cartas. Robar` : "Reciclar descarte"}>
                {game.stock.length ? <CardFace card={game.stock.at(-1)!} /> : <span className="slot-icon">↻</span>}
                {game.stock.length > 0 && <span className="count-badge">{game.stock.length}</span>}
              </button>
              <button
                className="card-slot waste"
                disabled={!game.waste.length}
                draggable={!!game.waste.length}
                onDragStart={(event) => dragSource(event, { type: "waste" })}
                onClick={() => game.waste.length && selectOrMove({ type: "waste" })}
                onDoubleClick={() => game.waste.length && autoFoundation({ type: "waste" })}
                aria-label={game.waste.length ? `${rankLabel(game.waste.at(-1)!.rank)} de ${suitLabel[game.waste.at(-1)!.suit]}, descarte` : "Descarte vacío"}
              >
                {game.waste.length ? <CardFace card={game.waste.at(-1)!} selected={selected?.type === "waste"} /> : null}
              </button>
            </div>

            <div className="foundation-piles" aria-label="Bases">
              {suits.map((suit) => {
                const top = game.foundations[suit].at(-1);
                return (
                  <button
                    key={suit}
                    className="card-slot foundation"
                    draggable={!!top}
                    onDragStart={(event) => dragSource(event, { type: "foundation", suit })}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => onDropFoundation(event, suit)}
                    onClick={() => selected ? moveToFoundation(selected, suit) : top && setSelected({ type: "foundation", suit })}
                    aria-label={`Base de ${suitLabel[suit]}${top ? `, termina en ${rankLabel(top.rank)}` : ", vacía"}`}
                  >
                    {top ? <CardFace card={top} selected={selected?.type === "foundation" && selected.suit === suit} /> : <span className={`foundation-symbol ${suit === "hearts" || suit === "diamonds" ? "red" : ""}`}>{suitSymbol[suit]}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tableau" aria-label="Columnas del tablero">
            {game.tableau.map((pile, column) => (
              <div
                key={column}
                className="tableau-column"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => onDropTableau(event, column)}
                onClick={() => selected && !pile.length && moveToTableau(selected, column)}
                aria-label={`Columna ${column + 1}`}
              >
                {!pile.length && <div className="empty-column"><span>K</span></div>}
                {pile.map((card, index) => {
                  const source: Source = { type: "tableau", column, index };
                  const offset = pile.slice(0, index).reduce((total, item) => total + (item.faceUp ? 31 : 18), 0);
                  const isSelected = selected?.type === "tableau" && selected.column === column && selected.index === index;
                  return (
                    <button
                      key={card.id}
                      className="tableau-card"
                      style={{ top: `${offset}px`, zIndex: index + 1 }}
                      draggable={card.faceUp}
                      onDragStart={(event) => dragSource(event, source)}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!card.faceUp) {
                          if (index !== pile.length - 1) return;
                          commit((current) => {
                            const tableau = current.tableau.map((cards) => [...cards]);
                            tableau[column][index] = { ...tableau[column][index], faceUp: true };
                            return { ...current, tableau, moves: current.moves + 1 };
                          });
                          return;
                        }
                        if (selected && !(selected.type === "tableau" && selected.column === column)) moveToTableau(selected, column);
                        else selectOrMove(source);
                      }}
                      onDoubleClick={(event) => { event.stopPropagation(); if (card.faceUp && index === pile.length - 1) autoFoundation(source); }}
                      aria-label={`${card.faceUp ? `${rankLabel(card.rank)} de ${suitLabel[card.suit]}` : "Carta boca abajo"}, columna ${column + 1}`}
                    >
                      <CardFace card={card} selected={isSelected} />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {won && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="win-title">
          <div className="modal win-modal"><div className="win-suits">♠ <span>♥</span> ♣ <span>♦</span></div><p className="eyebrow">PARTIDA COMPLETADA</p><h2 id="win-title">¡Magnífico!</h2><p>Has ganado en {formatTime(seconds)} y {game.moves} movimientos.</p><button className="primary-button" onClick={() => reset()}>Jugar de nuevo</button></div>
        </div>
      )}

      {showHelp && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-title" onMouseDown={() => setShowHelp(false)}>
          <div className="modal help-modal" onMouseDown={(event) => event.stopPropagation()}>
            <button className="close-button" onClick={() => setShowHelp(false)} aria-label="Cerrar">×</button>
            <p className="eyebrow">REGLAS DE KLODIKE</p><h2 id="help-title">Cómo jugar</h2>
            <ol><li>Alterna colores y ordena las columnas de rey a as.</li><li>Mueve grupos completos arrastrándolos o seleccionándolos.</li><li>Completa las cuatro bases por palo, desde el as hasta el rey.</li><li>Haz doble clic en una carta libre para enviarla automáticamente a su base.</li></ol>
            <button className="primary-button" onClick={() => setShowHelp(false)}>Entendido</button>
          </div>
        </div>
      )}
    </main>
  );
}

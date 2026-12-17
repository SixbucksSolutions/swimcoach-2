// Throwaway spike for localswim #0118. The markup is the smallest that exercises the three proofs.

export interface Card {
  id: string;
  title: string;
  blurb?: string;
  /** GO TO KEYBOARD: drawn first, and breathes. */
  kbd?: boolean;
}

export interface State {
  cards: Card[];
}

/** A card that has left the state and is playing its exit. `top` is where it was, in px from the top of `.cards`. */
export interface Ghost {
  card: Card;
  top: number;
  /** Its place among the cards as they were drawn, so that it stays there and Preact never has to move it. */
  index: number;
}

export function App({ state, ghosts }: { state: State | null; ghosts: readonly Ghost[] }) {
  return (
    <>
      <header>
        <h1>swimcoach</h1>
        <div id="health">
          <i />
          <b>LIVE</b>
        </div>
      </header>
      <main>
        {state && (
          <div class="cards">
            {withGhosts(state.cards, ghosts)}
          </div>
        )}
      </main>
    </>
  );
}

/**
 * The cards, with each ghost at the place it had. A ghost keeps its key, so Preact keeps the same element for its
 * exit. It MUST be in the same array as the cards: Preact matches keys only among the children of one array, and two
 * arrays side by side are two lists to it. It stays at its old place in that array because WebKit starts a CSS
 * animation again when its element is moved, and a leaving GO TO KEYBOARD is still breathing.
 */
function withGhosts(cards: readonly Card[], ghosts: readonly Ghost[]) {
  const out = cards.map((card) => <CardView key={card.id} card={card} />);
  for (const ghost of [...ghosts].sort((a, b) => a.index - b.index)) {
    out.splice(Math.min(ghost.index, out.length), 0, <CardView key={ghost.card.id} card={ghost.card} ghostTop={ghost.top} />);
  }
  return out;
}

function CardView({ card, ghostTop }: { card: Card; ghostTop?: number }) {
  const ghost = ghostTop !== undefined;
  const cls = `pc${card.kbd ? " kbd" : ""}${ghost ? " ghost" : ""}`;
  return (
    <div class={cls} data-id={card.id} style={ghost ? { top: `${ghostTop}px` } : undefined}>
      <div class="nm">
        <b>{card.kbd ? "GO TO KEYBOARD" : card.title}</b>
        {card.blurb ? <span>{card.blurb}</span> : null}
      </div>
    </div>
  );
}

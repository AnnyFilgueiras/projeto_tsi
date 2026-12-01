import type { AllergenState } from '@panelada/allergen-rules/rules';
import type { components } from '../../../core/network/openapi.generated';
import { pickCuriosityHint, type CuriosityHint, type HintContext } from './pick-curiosity-hint';

export type SuggestionItem = components['schemas']['SuggestionItem'];
export type Difficulty = components['schemas']['Difficulty'];

/** How a remote call ended, already stripped of transport details by the data layer. */
export type RemoteResult<T> =
  | { readonly status: 'ok'; readonly value: T }
  | { readonly status: 'offline' }
  | { readonly status: 'failed' };

/** Suggestion endpoints (implemented by `data/suggestions-gateway`). */
export interface SuggestionsGateway {
  fetchRound(limit: number): Promise<RemoteResult<readonly SuggestionItem[]>>;
  approve(suggestionId: string, idempotencyKey: string): Promise<RemoteResult<SuggestionItem>>;
  discard(suggestionId: string, idempotencyKey: string): Promise<RemoteResult<void>>;
}

/** Local copy reads/writes (implemented by `data/suggestions-local-store`). */
export interface SuggestionsLocalStore {
  saveCandidate(item: SuggestionItem): Promise<void>;
  readHintContext(): Promise<HintContext>;
  hasRestrictions(): Promise<boolean>;
}

/** Resolves a dish photo to a local file, downloading it when possible; null → placeholder. */
export interface DishPhotos {
  localUri(photoHash: string): Promise<string | null>;
}

export interface SuggestionCardData {
  readonly suggestionId: string;
  readonly dishId: string;
  readonly name: string;
  /** Picks the flag (`cuisineOrigin`); a cuisine outside the map gets the generic one. */
  readonly cuisineId: string;
  /** Null until the catalog index has been synced. */
  readonly cuisineName: string | null;
  readonly prepTimeMinutes: number;
  readonly difficulty: Difficulty;
  readonly allergenState: AllergenState;
  readonly photoHash: string | null;
  readonly hint: CuriosityHint | null;
}

export interface RoundSnapshot {
  readonly cards: readonly SuggestionCardData[];
  /** 1-based position of the first card within the round ("2 de 5"). */
  readonly position: number;
  readonly total: number;
  readonly hasRestrictions: boolean;
}

export type LoadOutcome =
  | ({ readonly status: 'ready' } & RoundSnapshot)
  | { readonly status: 'offline' }
  | { readonly status: 'failed' };

export type ActionOutcome = 'done' | 'offline' | 'failed';

export interface SuggestionRound {
  /** LoadSuggestions: fetches the round once per app session, then serves it from memory. */
  loadSuggestions(): Promise<LoadOutcome>;
  /**
   * ApproveSuggestion: commits a pending discard first; on 2xx stores the candidate locally and
   * advances; otherwise keeps it.
   */
  approveSuggestion(suggestionId: string): Promise<ActionOutcome>;
  /**
   * DiscardSuggestion, first half: the card leaves the round at once but the request waits, so
   * "Desfazer" can still bring it back (H3). The server rejects approving a discarded suggestion
   * (422), so sending right away would break "Desfazer" followed by "Quero cozinhar". An earlier
   * pending discard is committed first; if that fails, its outcome is returned and nothing else
   * changes.
   */
  discardSuggestion(suggestionId: string): Promise<ActionOutcome>;
  /** "Desfazer": puts the pending card back where it was; false once nothing is pending. */
  undoDiscard(): boolean;
  /** True while the last discard can still be undone (the screen shows "Desfazer" only then). */
  hasPendingDiscard(): boolean;
  /**
   * DiscardSuggestion, second half: sends the pending discard once the undo window closes. On 2xx
   * the dish does not return this session (RN11); offline or failed puts the card back on top,
   * since nothing was saved (ADR-008 stage 1). Without a pending discard it resolves `done`.
   */
  commitDiscard(): Promise<ActionOutcome>;
  snapshot(): RoundSnapshot;
  photoUri(photoHash: string): Promise<string | null>;
  /**
   * Drops the round kept in memory so the next load asks the server again: a restriction or
   * preference change makes the current cards stale (RN08, RN10).
   */
  invalidate(): void;
  /** Bumps on every `invalidate`, so a screen can tell its cards came from an older round. */
  version(): number;
}

export interface SuggestionRoundDeps {
  readonly gateway: SuggestionsGateway;
  readonly store: SuggestionsLocalStore;
  readonly photos: DishPhotos;
  /** UUID v7 generator for the contract's Idempotency-Key header. */
  readonly newIdempotencyKey: () => string;
}

// Decided in #79: a short round keeps the choice light (one card at a time, A03).
export const ROUND_SIZE = 5;

export function createSuggestionRound(deps: SuggestionRoundDeps): SuggestionRound {
  let loaded = false;
  let cards: SuggestionCardData[] = [];
  let total = 0;
  let hasRestrictions = false;
  let generation = 0;
  // One key per (action, suggestion): a retry after a lost response must not apply twice (P05).
  const keys = new Map<string, string>();
  // The discarded card while "Desfazer" can still bring it back, with the index it left from.
  let pending: { readonly card: SuggestionCardData; readonly index: number } | null = null;
  // The timer and the next decision may both commit; they must share one request.
  let committing: Promise<ActionOutcome> | null = null;
  // Set when a send just failed: the app has no connectivity signal, so this is how it knows it
  // is offline. Discards then go straight to the server and fail in place (ADR-008 stage 1)
  // instead of leaving now and coming back 3.5 s later, which looked like a lost card. Any
  // request that gets through clears it.
  let sendFailed = false;

  const snapshot = (): RoundSnapshot => ({
    cards,
    position: total - cards.length + 1,
    total,
    hasRestrictions,
  });

  const keyFor = (action: 'approve' | 'discard', suggestionId: string) => {
    const id = `${action}:${suggestionId}`;
    let key = keys.get(id);
    if (!key) {
      key = deps.newIdempotencyKey();
      keys.set(id, key);
    }
    return key;
  };

  const advancePast = (suggestionId: string) => {
    cards = cards.filter((card) => card.suggestionId !== suggestionId);
  };

  const loadSuggestions = async (): Promise<LoadOutcome> => {
    hasRestrictions = await deps.store.hasRestrictions();
    if (!loaded) {
      // A discard sent by `invalidate` must land before the server builds the next round, or
      // the dish could come back in it (RN11).
      if (committing) await committing;
      const startedAt = generation;
      const result = await deps.gateway.fetchRound(ROUND_SIZE);
      if (result.status !== 'ok') return { status: result.status };
      const context = await deps.store.readHintContext();
      // Invalidated while the request was in flight: these cards predate the Profile change.
      if (startedAt !== generation) return loadSuggestions();
      // RN08: the server already filtered by restrictions; keep its list and order untouched.
      cards = result.value.map((item) => toCard(item, context));
      total = cards.length;
      loaded = true;
    }
    return { status: 'ready', ...snapshot() };
  };

  const sendDiscard = async (suggestionId: string): Promise<ActionOutcome> => {
    try {
      const result = await deps.gateway.discard(suggestionId, keyFor('discard', suggestionId));
      return result.status === 'ok' ? 'done' : result.status;
    } catch {
      return 'failed';
    }
  };

  const commitDiscard = (): Promise<ActionOutcome> => {
    if (committing) return committing;
    const staged = pending;
    if (!staged) return Promise.resolve('done');
    pending = null;
    const startedAt = generation;
    committing = sendDiscard(staged.card.suggestionId).then((outcome) => {
      committing = null;
      sendFailed = outcome !== 'done';
      // Nothing was saved: the card returns on top, unless the round was replaced meanwhile.
      if (outcome !== 'done' && startedAt === generation) cards = [staged.card, ...cards];
      return outcome;
    });
    return committing;
  };

  return {
    loadSuggestions,

    async approveSuggestion(suggestionId) {
      const previous = await commitDiscard();
      if (previous !== 'done') return previous;
      const result = await deps.gateway.approve(suggestionId, keyFor('approve', suggestionId));
      sendFailed = result.status !== 'ok';
      if (result.status !== 'ok') return result.status;
      try {
        await deps.store.saveCandidate({ ...result.value, status: 'candidate' });
      } catch {
        // The server already holds the candidate; the next download-set sync rewrites the copy.
      }
      advancePast(suggestionId);
      return 'done';
    },

    async discardSuggestion(suggestionId) {
      const previous = await commitDiscard();
      if (previous !== 'done') return previous;
      const index = cards.findIndex((card) => card.suggestionId === suggestionId);
      const card = cards[index];
      // Not in this round (e.g. a card left on screen from before an invalidate): nothing to
      // undo or send, so the screen must not show "Descartada".
      if (!card) return 'failed';
      if (sendFailed) {
        const outcome = await sendDiscard(suggestionId);
        if (outcome !== 'done') return outcome;
        sendFailed = false;
        advancePast(suggestionId);
        return 'done';
      }
      pending = { card, index };
      advancePast(suggestionId);
      return 'done';
    },

    undoDiscard() {
      if (!pending) return false;
      const { card, index } = pending;
      pending = null;
      cards = [...cards.slice(0, index), card, ...cards.slice(index)];
      return true;
    },

    hasPendingDiscard: () => pending !== null,

    commitDiscard,

    snapshot,

    photoUri: (photoHash) => deps.photos.localUri(photoHash),

    invalidate() {
      // The person already chose to discard; a Profile change does not take that back.
      if (pending) {
        const { suggestionId } = pending.card;
        pending = null;
        // On `committing`, so the next load and decisions wait for it. It always settles `done`:
        // the old round is gone, so a failure has no card to restore and must not block the
        // first decision of the new round (the server just keeps the suggestion presented).
        committing = sendDiscard(suggestionId).then(() => {
          committing = null;
          return 'done' as const;
        });
      }
      loaded = false;
      cards = [];
      total = 0;
      generation += 1;
    },

    version: () => generation,
  };
}

function toCard(item: SuggestionItem, context: HintContext): SuggestionCardData {
  const { dish } = item;
  return {
    suggestionId: item.id,
    dishId: dish.dishId,
    name: dish.name,
    cuisineId: dish.cuisineId,
    cuisineName: context.catalog.cuisines.find((c) => c.id === dish.cuisineId)?.name ?? null,
    prepTimeMinutes: dish.prepTimeMinutes,
    difficulty: dish.difficulty,
    allergenState: dish.allergenState,
    photoHash: dish.photoHash ?? null,
    hint: pickCuriosityHint(dish, context),
  };
}

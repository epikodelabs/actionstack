import { addMessage } from './../messages/messages.slice';
import { action, createModule, createThunk, selector } from '@epikodelabs/actionstack';

import type { Hero } from '../hero';
import { heroService } from '../hero.service';

// --- Slice name
export const slice = "heroes";

// --- Typed state
export interface HeroesState {
  heroes: Hero[];
  error: Error | null;
}

// --- Initial state
export const initialState: HeroesState = {
  heroes: [],
  error: null,
};

export const getHeroesRequest = action(
  "GET_HEROES_REQUEST",
  (state: HeroesState, { heroes }: { heroes: Hero[] }) => ({
    ...state,
    heroes,
    error: null
  })
);

export const getHeroesSuccess = action(
  "GET_HEROES_SUCCESS",
  (state: HeroesState, { heroes }: { heroes: Hero[] }) => ({
    ...state,
    heroes,
    error: null
  }),
  (heroes: Hero[]) => ({ heroes })
);

export const getHeroesFailure = action(
  "GET_HEROES_FAILURE",
  (state: HeroesState, { error }: { error: Error }) => ({
    ...state,
    error
  })
);

// --- Selectors
export const selectHeroes = selector((state) => state.heroes);
export const selectError = selector((state: HeroesState) => state.error);

// --- Epic (side-effect logic)
export const loadHeroes = createThunk(
  "LOAD_HEROES",
  () => async (dispatch, _getState, { heroService }) => {
    try {
      const heroes: Hero[] = await heroService.getHeroes();

      await dispatch(getHeroesSuccess(heroes));
      await dispatch(addMessage('HeroService: fetched heroes'));
    } catch (error: any) {
      await dispatch(getHeroesFailure({ error }));
      await dispatch(addMessage('HeroService: failed to fetch heroes'));
    }
  },
  [
    getHeroesRequest.type
  ]
);

// --- Module export
export const heroesModule = createModule({
  slice,
  initialState,
  actions: {
    getHeroesRequest,
    getHeroesSuccess,
    getHeroesFailure,
    loadHeroes
  },
  selectors: {
    selectHeroes,
    selectError,
  },
  dependencies: {
    heroService,
  }
});



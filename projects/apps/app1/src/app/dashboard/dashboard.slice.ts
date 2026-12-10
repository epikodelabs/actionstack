import { addMessage, messagesModule } from './../messages/messages.slice';
import { action,  selector, createModule, thunk } from '@epikodelabs/actionstack';
import type { Hero } from '../hero';
import { heroService } from '../hero.service';

export const slice = "dashboard";

// Typed state interface
export interface DashboardState {
  heroes: Hero[];
  loading: boolean;
  error: Error | null;
}

export const initialState: DashboardState = {
  heroes: [],
  // The dashboard loads its heroes on mount; start in the loading state so the
  // skeleton shows instead of a one-frame empty state.
  loading: true,
  error: null
};

// Action creators with integrated handlers
export const loadHeroesRequest = action(
  'LOAD_HEROES_REQUEST',
  (state: DashboardState) => ({
    ...state,
    loading: true
  })
);

export const loadHeroesSuccess = action(
  'LOAD_HEROES_SUCCESS',
  (state: DashboardState, { heroes }: { heroes: Hero[] }) => ({
    ...state,
    loading: false,
    heroes
  })
);

export const loadHeroesFailure = action(
  'LOAD_HEROES_FAILURE',
  (state: DashboardState, { error }: { error: Error }) => ({
    ...state,
    loading: false,
    error
  })
);

// Thunk remains similar but with better typing
export const loadHeroes = thunk(
  "LOAD_HEROES", () => async (dispatch: any, _getState: any, { heroService }: any) => {
    // Thunks receive the starter's nested dispatch, so build the action with
    // the module's namespaced type; the raw creator is namespaced only when the
    // module's bound actions are called.
    await dispatch({ ...loadHeroesRequest(), type: dashboardModule.actions.loadHeroesRequest.type });
    try {
      const heroes = await heroService.getHeroes() as Hero[];
      await dispatch({ ...loadHeroesSuccess({ heroes }), type: dashboardModule.actions.loadHeroesSuccess.type });
      await dispatch({ ...addMessage('HeroService: fetched heroes'), type: messagesModule.actions.addMessage.type });
    } catch (error: any) {
      await dispatch({ ...loadHeroesFailure({ error }), type: dashboardModule.actions.loadHeroesFailure.type });
      throw error;
    }
  }
);

// Selectors remain the same
export const selectTopHeroes = selector(state => state.heroes.slice(1, 5));
export const selectLoading = selector((state: DashboardState) => state.loading);

// Export for registration
export const dashboardModule = createModule({
  slice,
  initialState,
  actions: {
    loadHeroesRequest,
    loadHeroesSuccess,
    loadHeroesFailure,
    loadHeroes
  },
  selectors: {
    selectTopHeroes,
    selectLoading
  },
  dependencies: {
    heroService,
  }
});


import { createContext, useContext } from 'react';

/** What the rows of the hierarchy can do, provided once by the page instead of through every level. */
const GoalActionsContext = createContext(null);

export const GoalActionsProvider = GoalActionsContext.Provider;
export const useGoalActions = () => useContext(GoalActionsContext);
